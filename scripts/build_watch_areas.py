"""Choose the farmland squares that the live district watch looks at.

Reads the ESA WorldCover 2021 map (10 m, CC BY 4.0, no account needed) and writes
backend/app/data/watch-areas.json. Run it again only if the squares should change:

    .venv/Scripts/python.exe scripts/build_watch_areas.py
"""

import json
import math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.windows import from_bounds
from shapely.geometry import shape

DATA = Path(__file__).resolve().parents[1] / "backend" / "app" / "data"
MAP = (
    "/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_N{lat:02d}E{lon:03d}_Map.tif"
)
CROPLAND = 40
TILE = 3  # degrees covered by one file
SQUARE = 0.01  # degrees, about 1 km
SAMPLES = 15  # map dots read along one side of a square
GOOD_SHARES = (0.9, 0.75, 0.6)  # take the purest farmland that the district has enough of
ENOUGH = 60  # squares
MIN_SQUARES = 10  # fewer than this is a village garden, not a farming district
AREAS = 3
OPTIONS = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "GDAL_HTTP_MAX_RETRY": "3"}


def cropland(border) -> tuple[np.ndarray, float, float]:
    """The share of cropland in every square around a district, with its left and top edge."""
    west, south, east, north = border.bounds
    left, top = math.floor(west / SQUARE), math.ceil(north / SQUARE)
    columns, rows = math.ceil(east / SQUARE) - left, top - math.floor(south / SQUARE)
    share = np.zeros((rows, columns))
    per_tile = round(TILE / SQUARE)
    for lat in range(math.floor(south / TILE) * TILE, math.ceil(north), TILE):
        for lon in range(math.floor(west / TILE) * TILE, math.ceil(east), TILE):
            first_column = max(left, round(lon / SQUARE))
            last_column = min(left + columns, round(lon / SQUARE) + per_tile)
            first_row = max(top - rows, round(lat / SQUARE))  # counted from the equator
            last_row = min(top, round(lat / SQUARE) + per_tile)
            if first_column >= last_column or first_row >= last_row:
                continue
            count = (last_row - first_row, last_column - first_column)
            box = (first_column, first_row, last_column, last_row)
            try:
                with rasterio.open(MAP.format(lat=lat, lon=lon)) as source:
                    classes = source.read(
                        1,
                        window=from_bounds(*(edge * SQUARE for edge in box), source.transform),
                        out_shape=(count[0] * SAMPLES, count[1] * SAMPLES),
                    )
            except rasterio.errors.RasterioIOError as error:
                if "404" not in str(error):  # only a tile of open sea has no file
                    raise
                continue
            part = (classes == CROPLAND).reshape(count[0], SAMPLES, count[1], SAMPLES)
            share[top - last_row : top - first_row, first_column - left : last_column - left] = (
                part.mean(axis=(1, 3))
            )
    return share, left * SQUARE, top * SQUARE


def choose(district: dict) -> dict:
    border = shape(district["boundary"])
    with rasterio.Env(**OPTIONS):
        share, left, top = cropland(border)
    grid = from_origin(left, top, SQUARE, SQUARE)
    outside = rasterize([(border.boundary, 1)], share.shape, transform=grid, all_touched=True) | (
        rasterize([(border, 1)], share.shape, transform=grid) == 0
    )
    share[outside.astype(bool)] = 0
    for good in GOOD_SHARES:
        cells = np.argwhere(share >= good)
        if len(cells) >= ENOUGH:
            break
    if len(cells) < MIN_SQUARES:
        return {"district": district["id"], "areas": []}
    return {
        "district": district["id"],
        "areas": [
            {
                "west": round(left + column * SQUARE, 2),
                "north": round(top - row * SQUARE, 2),
                "cropland": round(float(share[row, column]), 2),
            }
            for row, column in spread(cells, AREAS if len(cells) >= ENOUGH else 1)
        ],
    }


def spread(cells: np.ndarray, count: int) -> list[tuple[int, int]]:
    """Split the farmland into parts of similar size and take the square in the middle of each."""
    axis = np.linalg.svd(cells - cells.mean(axis=0), full_matrices=False)[2][0]
    order = np.argsort(cells @ axis, kind="stable")
    centres = np.array([part.mean(axis=0) for part in np.array_split(cells[order], count)])
    for _ in range(50):
        nearest = np.linalg.norm(cells[:, None] - centres, axis=2).argmin(axis=1)
        moved = np.array(
            [
                cells[nearest == i].mean(axis=0) if (nearest == i).any() else centre
                for i, centre in enumerate(centres)
            ]
        )
        if np.allclose(moved, centres):
            break
        centres = moved
    picked = {
        tuple(map(int, cells[np.linalg.norm(cells - centre, axis=1).argmin()]))
        for centre in centres
    }
    return sorted(picked)


def main() -> None:
    districts = json.loads((DATA / "pakistan-districts.json").read_text("utf-8"))["districts"]
    with ThreadPoolExecutor(4) as pool:
        rows = list(pool.map(choose, districts))
    result = {
        "source": "ESA WorldCover 10 m 2021 v200",
        "url": "https://esa-worldcover.org/en",
        "licence": "CC BY 4.0",
        "squareDegrees": SQUARE,
        "districts": sorted(rows, key=lambda row: row["district"]),
    }
    (DATA / "watch-areas.json").write_text(
        json.dumps(result, indent=1) + "\n", encoding="utf-8", newline="\n"
    )
    found = [row for row in rows if row["areas"]]
    squares = sum(len(row["areas"]) for row in found)
    print(f"{len(found)} of {len(rows)} districts have farmland, {squares} squares")
    print("without:", ", ".join(row["district"] for row in rows if not row["areas"]))


if __name__ == "__main__":
    main()
