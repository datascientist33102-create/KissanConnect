"""Find Sentinel-1 radar scenes and read the few dots of each field.

The images need a short-lived token. It is a secret: it stays in memory and in the settings of
the image library, never in an address, a log line, an error or the database.
"""

import logging
import math
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from threading import Lock

import httpx
import numpy as np
import rasterio
from numpy.typing import NDArray
from pystac import Item
from pystac_client import Client
from pystac_client.exceptions import APIError
from rasterio.errors import RasterioError
from requests import RequestException
from shapely.geometry import shape
from shapely.geometry.base import BaseGeometry

from app.satellite.catalog import CatalogUnavailable
from app.satellite.radar import MIN_DOTS, MIN_KNOWN_SHARE
from app.satellite.reader import GDAL_OPTIONS, field_mask, read_view, view_of

logger = logging.getLogger("app.satellite")
API = "https://planetarycomputer.microsoft.com/api"
COLLECTION = "sentinel-1-rtc"
HEADERS = {"User-Agent": "farm-tools/1.0"}
ACCOUNT = "sentinel1euwestrtc"
# Image addresses outside this prefix are refused: the catalogue is outside our control.
ASSET_PREFIX = f"https://{ACCOUNT}.blob.core.windows.net/"
SAFE_PATH = re.compile(r"[\w-]+(/[\w-][\w.-]*)+")
BANDS = ("vv", "vh")
RENEW_BEFORE = timedelta(minutes=10)
OPTIONS = {
    **GDAL_OPTIONS,
    "AZURE_STORAGE_ACCOUNT": ACCOUNT,
    # Otherwise a refusal is remembered, and a renewed token would not help.
    "CPL_VSIL_CURL_NON_CACHED": "/vsiaz/",
}


class HideSignature(logging.Filter):
    """The image store repeats parts of a refused token, and the image library logs them."""

    def filter(self, record: logging.LogRecord) -> bool:
        if re.search(r"\bsig\b|signature", record.getMessage(), re.IGNORECASE):
            record.msg, record.args = "The image store refused the token", ()
        return True


for _name in ("rasterio._env", "rasterio._err"):
    logging.getLogger(_name).addFilter(HideSignature())


class SceneUnreadable(Exception):
    pass


@dataclass(frozen=True)
class RadarScene:
    id: str
    acquired_at: datetime
    orbit: str
    relative_orbit: int
    footprint: BaseGeometry
    bands: dict[str, str]  # paths for the image library, without the token

    @property
    def day(self) -> date:
        return self.acquired_at.date()


@dataclass(frozen=True)
class Echo:
    """The mean echo of a field in dB, over `dots` dots of 10 m."""

    vv: float
    vh: float
    dots: int


class Token:
    """One token for all reading threads, renewed before it runs out."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._value = ""
        self._expires = datetime.min.replace(tzinfo=UTC)

    def get(self) -> str:
        with self._lock:
            if datetime.now(UTC) + RENEW_BEFORE >= self._expires:
                self._value, self._expires = self._fetch()
            return self._value

    @staticmethod
    def _fetch() -> tuple[str, datetime]:
        try:
            answer = httpx.get(f"{API}/sas/v1/token/{COLLECTION}", headers=HEADERS, timeout=30)
            answer.raise_for_status()
            content = answer.json()
            expires = datetime.fromisoformat(content["msft:expiry"])
            return str(content["token"]), expires if expires.tzinfo else expires.replace(tzinfo=UTC)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            # Only the kind of error: its text can hold the answer.
            kind = type(exc).__name__
        raise CatalogUnavailable(f"radar token: {kind}")


token = Token()


def find_radar_scenes(
    bbox: tuple[float, float, float, float], start: date, end: date
) -> list[RadarScene]:
    try:
        found = (
            Client.open(f"{API}/stac/v1", headers=HEADERS, timeout=30)
            .search(
                collections=[COLLECTION],
                bbox=bbox,
                datetime=f"{start}T00:00:00Z/{end}T23:59:59Z",
                limit=100,
            )
            .items()
        )
        return parse(found)
    except (APIError, RequestException, ValueError, KeyError) as exc:
        raise CatalogUnavailable(f"radar catalogue: {type(exc).__name__}") from exc


def parse(items: Iterable[Item]) -> list[RadarScene]:
    scenes = []
    for item in items:
        try:
            scenes.append(_scene(item))
        except (KeyError, ValueError, TypeError) as exc:
            logger.warning("scene skipped", extra={"scene": item.id, "reason": repr(exc)})
    return scenes


def _scene(item: Item) -> RadarScene:
    if item.datetime is None or item.geometry is None:
        raise ValueError("no date or footprint")
    orbit = item.properties["sat:orbit_state"]
    if orbit not in ("ascending", "descending"):
        raise ValueError("unknown orbit")
    return RadarScene(
        id=item.id,
        acquired_at=item.datetime,
        orbit=orbit,
        relative_orbit=int(item.properties["sat:relative_orbit"]),
        footprint=shape(item.geometry),
        bands={band: _path(item.assets[band].href) for band in BANDS},
    )


def _path(address: str) -> str:
    path = address.removeprefix(ASSET_PREFIX)
    if path == address or not SAFE_PATH.fullmatch(path):
        raise ValueError("unexpected image address")
    return f"/vsiaz/{path}"


def best_per_pass(scenes: Iterable[RadarScene], shape_: BaseGeometry) -> list[RadarScene]:
    """One pass is cut into scenes: keep the one that covers most of the field."""
    best: dict[tuple[date, int], tuple[float, RadarScene]] = {}
    for scene in sorted(scenes, key=lambda scene: scene.id):
        covered = scene.footprint.intersection(shape_).area / shape_.area
        key = (scene.day, scene.relative_orbit)
        if covered > 0 and covered > best.get(key, (0.0,))[0]:
            best[key] = (covered, scene)
    return [best[key][1] for key in sorted(best)]


def read_echoes(scene: RadarScene, polygons: Sequence[BaseGeometry]) -> list[Echo | None]:
    """Open the scene once and read every field in it. None: too few dots of it were seen."""
    try:
        with rasterio.Env(**OPTIONS, AZURE_STORAGE_SAS_TOKEN=token.get()):
            with rasterio.open(scene.bands["vv"]) as dataset:
                views = [view_of(polygon, dataset.crs) for polygon in polygons]
                vv = [read_view(dataset, view)[0] for view in views]
            with rasterio.open(scene.bands["vh"]) as dataset:
                vh = [read_view(dataset, view)[0] for view in views]
    except (RasterioError, CatalogUnavailable, OSError, ValueError) as exc:
        kind = type(exc).__name__
    else:
        masks = [field_mask(view) for view in views]
        return [_echo(*layers) for layers in zip(masks, vv, vh, strict=True)]
    # Raised out here, so that the first error and its text are not carried along.
    raise SceneUnreadable(kind)


def _echo(inside: NDArray[np.bool_], vv: NDArray, vh: NDArray) -> Echo | None:
    # Zero and below, the "no data" number too, is no echo.
    seen = inside & np.isfinite(vv) & np.isfinite(vh) & (vv > 0) & (vh > 0)
    dots = int(seen.sum())
    if dots < MIN_DOTS or dots < MIN_KNOWN_SHARE * inside.sum():
        return None
    # The mean of the power first, then dB: a mean of dB values would be too low.
    vv_db, vh_db = (round(10 * math.log10(layer[seen].mean(dtype=float)), 2) for layer in (vv, vh))
    return Echo(vv_db, vh_db, dots)
