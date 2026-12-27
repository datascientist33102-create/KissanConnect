"""Find Sentinel-2 L2A scenes in a STAC catalogue. Nothing is downloaded here."""

import logging
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import date, datetime

from pystac import Item
from pystac_client import Client
from pystac_client.exceptions import APIError
from requests import RequestException
from shapely.geometry import shape
from shapely.geometry.base import BaseGeometry

from app.settings import Settings, settings

logger = logging.getLogger("app.satellite")
# The whole-scene cloud figure is only a hint: a field can be clear inside a cloudy scene.
MAX_SCENE_CLOUD = 80
BANDS = ("red", "nir", "rededge1", "nir08", "swir16", "scl", "visual")


class CatalogUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Band:
    href: str
    scale: float = 1.0
    offset: float = 0.0


@dataclass(frozen=True)
class Scene:
    id: str
    provider: str
    tile: str
    acquired_at: datetime
    cloud_pct: float
    footprint: BaseGeometry
    bands: Mapping[str, Band]
    gdal_options: Mapping[str, str] = field(default_factory=dict)

    @property
    def day(self) -> date:
        return self.acquired_at.date()


@dataclass(frozen=True)
class Catalog:
    name: str
    url: str
    collection: str
    # Image addresses outside this prefix are refused: the catalogue is outside our control.
    asset_prefix: str
    asset_names: Mapping[str, str]
    gdal_options: Mapping[str, str] = field(default_factory=dict)

    def search(
        self, bbox: tuple[float, float, float, float], start: date, end: date
    ) -> list[Scene]:
        try:
            found = (
                Client.open(self.url, timeout=30)
                .search(
                    collections=[self.collection],
                    bbox=bbox,
                    datetime=f"{start}T00:00:00Z/{end}T23:59:59Z",
                    query={"eo:cloud_cover": {"lt": MAX_SCENE_CLOUD}},
                    limit=100,
                )
                .items()
            )
            return self.parse(found)
        except (APIError, RequestException, ValueError, KeyError) as exc:
            raise CatalogUnavailable(f"{self.name}: {type(exc).__name__}") from exc

    def parse(self, items: Iterable[Item]) -> list[Scene]:
        scenes = []
        for item in items:
            try:
                scenes.append(self._scene(item))
            except (KeyError, ValueError, TypeError) as exc:
                logger.warning("scene skipped", extra={"scene": item.id, "reason": repr(exc)})
        return scenes

    def _scene(self, item: Item) -> Scene:
        if item.datetime is None or item.geometry is None:
            raise ValueError("no date or footprint")
        return Scene(
            id=item.id,
            provider=self.name,
            tile=str(item.properties["grid:code"]).removeprefix("MGRS-"),
            acquired_at=item.datetime,
            cloud_pct=float(item.properties["eo:cloud_cover"]),
            footprint=shape(item.geometry),
            bands={band: self._band(item, band) for band in BANDS},
            gdal_options=self.gdal_options,
        )

    def _band(self, item: Item, band: str) -> Band:
        asset = item.assets[self.asset_names[band]]
        if not asset.href.startswith(self.asset_prefix):
            raise ValueError(f"unexpected image address for {band}")
        if band in ("scl", "visual"):
            return Band(asset.href)
        # ESA changed the offset between processing versions, so it must come from the scene.
        # Older catalogues list it under raster:bands, newer ones on the asset itself.
        listed = asset.extra_fields.get("raster:bands")
        if listed:
            return Band(asset.href, float(listed[0]["scale"]), float(listed[0]["offset"]))
        fields = asset.extra_fields
        return Band(asset.href, float(fields["raster:scale"]), float(fields["raster:offset"]))


EARTH_SEARCH = Catalog(
    name="earth-search",
    url="https://earth-search.aws.element84.com/v1",
    collection="sentinel-2-c1-l2a",
    asset_prefix="https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/",
    asset_names={band: band for band in BANDS},
)


def copernicus(config: Settings) -> Catalog | None:
    """The Copernicus Data Space, used when Earth Search is down. It needs free S3 keys."""
    if not (config.cdse_s3_access_key and config.cdse_s3_secret_key):
        return None
    return Catalog(
        name="copernicus-data-space",
        url="https://stac.dataspace.copernicus.eu/v1/",
        collection="sentinel-2-l2a",
        asset_prefix="s3://eodata/",
        asset_names={
            "red": "B04_10m",
            "nir": "B08_10m",
            "rededge1": "B05_20m",
            "nir08": "B8A_20m",
            "swir16": "B11_20m",
            "scl": "SCL_20m",
            "visual": "TCI_10m",
        },
        gdal_options={
            "AWS_S3_ENDPOINT": "eodata.dataspace.copernicus.eu",
            "AWS_ACCESS_KEY_ID": config.cdse_s3_access_key,
            "AWS_SECRET_ACCESS_KEY": config.cdse_s3_secret_key,
            "AWS_VIRTUAL_HOSTING": "FALSE",
            "AWS_REGION": "default",
        },
    )


def find_scenes(bbox: tuple[float, float, float, float], start: date, end: date) -> list[Scene]:
    """Ask the main catalogue, then the fallback if one is configured."""
    try:
        return EARTH_SEARCH.search(bbox, start, end)
    except CatalogUnavailable:
        fallback = copernicus(settings)
        if fallback is None:
            raise
        logger.warning("using the fallback satellite catalogue")
        return fallback.search(bbox, start, end)


def best_per_day(scenes: Iterable[Scene], shape_: BaseGeometry) -> list[Scene]:
    """Neighbouring tiles overlap, so keep the one that covers most of the field each day."""
    best: dict[date, tuple[float, Scene]] = {}
    for scene in sorted(scenes, key=lambda scene: scene.id):
        covered = scene.footprint.intersection(shape_).area / shape_.area
        if covered > 0 and covered > best.get(scene.day, (0.0,))[0]:
            best[scene.day] = (covered, scene)
    return [best[day][1] for day in sorted(best)]
