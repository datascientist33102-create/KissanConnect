"""Read the few pixels around a field out of a scene, and summarise them."""

import math
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, replace

import numpy as np
import rasterio
from numpy.typing import NDArray
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import transform_geom
from rasterio.windows import Window
from shapely.geometry import mapping, shape
from shapely.geometry.base import BaseGeometry

from app.satellite.catalog import Band, Scene
from app.satellite.weak_areas import Grid

GDAL_OPTIONS = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    # Give up on a stalled transfer, not on a slow one: one block is over a megabyte.
    "GDAL_HTTP_LOW_SPEED_LIMIT": "1000",
    "GDAL_HTTP_LOW_SPEED_TIME": "30",
    "GDAL_HTTP_CONNECTTIMEOUT": "10",
    "GDAL_HTTP_MAX_RETRY": "3",
    "GDAL_HTTP_RETRY_DELAY": "1",
    # In megabytes. The default is a share of the whole machine, far too much on a small host.
    "GDAL_CACHEMAX": 64,
}
# The two layers behind each index.
INDEX_BANDS = {
    "ndvi": ("nir", "red"),
    "ndre": ("nir08", "rededge1"),
    "ndmi": ("nir", "swir16"),
}
PIXEL_M = 10
MARGIN_M = 80
MIN_VIEW_M = 400
# Scene classification: 4 vegetation, 5 bare soil. Everything else is cloud, shadow, haze,
# snow, water or unknown.
CLEAR_CLASSES = (4, 5)
MIN_PIXELS = 5
# The cloud map sometimes calls thick white cloud "bare soil". Soil and plants reflect far less
# red light than this.
MAX_CLEAR_RED = 0.5
# With less of the field in view, an average would describe the gaps between clouds.
MIN_VALID_FRACTION = 0.6
LAYERS_AT_ONCE = 3
MAX_GRID_CELLS = 1000  # a few kilobytes for each image, also for the biggest field
Array = NDArray[np.float64]


@dataclass(frozen=True)
class View:
    """A square of 10 m pixels around one field, in the scene's own map projection."""

    left: float
    top: float
    size: int
    outline: BaseGeometry

    @property
    def transform(self) -> rasterio.Affine:
        return from_origin(self.left, self.top, PIXEL_M, PIXEL_M)


@dataclass(frozen=True)
class FieldPixels:
    """`indices` is empty when too little of the field was clear, `visual` when not asked for."""

    view: View
    inside: NDArray[np.bool_]
    clear: NDArray[np.bool_]
    indices: dict[str, Array]
    visual: NDArray[np.uint8] | None = None

    @property
    def valid_fraction(self) -> float:
        return float((self.inside & self.clear).sum() / self.inside.sum())

    def statistics(self) -> dict[str, dict[str, float]] | None:
        """Mean, spread and percentiles of each index over the field's clear pixels."""
        result = {}
        for name, image in self.indices.items():
            values = image[self.inside & self.clear]
            values = values[np.isfinite(values)]
            if values.size < MIN_PIXELS:
                return None
            p10, p90 = np.percentile(values, (10, 90))
            numbers = {"mean": values.mean(), "std": values.std(), "p10": p10, "p90": p90}
            result[name] = {key: round(float(value), 4) for key, value in numbers.items()}
        return result or None

    def grid(self) -> Grid | None:
        """Greenness inside the field, north on top. Big fields get cells of several dots.

        Dots that the field's edge runs through also show the track or crop beside it, so they
        are left empty.
        """
        if "ndvi" not in self.indices:
            return None
        rows, columns = np.nonzero(self.inside)
        box = slice(rows.min(), rows.max() + 1), slice(columns.min(), columns.max() + 1)
        edge = rasterize(
            [(self.view.outline.boundary, 1)],
            out_shape=self.inside.shape,
            transform=self.view.transform,
            all_touched=True,
        ).astype(bool)
        shown = self.inside & self.clear & ~edge
        dots = np.where(shown, self.indices["ndvi"], np.nan)[box]
        step = 1
        while math.ceil(dots.shape[0] / step) * math.ceil(dots.shape[1] / step) > MAX_GRID_CELLS:
            step += 1
        cells = [
            [
                _cell(dots[row : row + step, column : column + step], step)
                for column in range(0, dots.shape[1], step)
            ]
            for row in range(0, dots.shape[0], step)
        ]
        return {"metres": step * PIXEL_M, "values": cells}


def _cell(dots: Array, step: int) -> float | None:
    """The mean, or None when less than half of the cell is known."""
    known = dots[np.isfinite(dots)]
    return round(float(known.mean()), 2) if known.size and known.size * 2 >= step**2 else None


def view_of(polygon: BaseGeometry, crs: rasterio.crs.CRS, coarse: int = 1) -> View:
    outline = shape(transform_geom("EPSG:4326", crs, mapping(polygon)))
    left, bottom, right, top = outline.bounds
    side = max(right - left, top - bottom) + 2 * MARGIN_M
    # Whole 20 m steps, so that 10 m and 20 m bands line up exactly.
    size = 2 * coarse * math.ceil(max(side, MIN_VIEW_M) / 20 / coarse)
    half = size * PIXEL_M / 2
    return View(
        left=math.floor(((left + right) / 2 - half) / 20) * 20,
        top=math.ceil(((top + bottom) / 2 + half) / 20) * 20,
        size=size,
        outline=outline,
    )


def read_view(dataset: rasterio.DatasetReader, view: View, coarse: int = 1) -> NDArray:
    """Read a view as 10 m pixels. Parts beyond the edge of the tile are 0, meaning no data.

    With `coarse` 8 the smaller copy inside the file with 80 m pixels is read, and each of its
    pixels is repeated. That is a fraction of the data and enough for the average of a large area.
    """
    step = round(dataset.res[0] / PIXEL_M)
    count = view.size // step
    column = round((view.left - dataset.bounds.left) / dataset.res[0])
    row = round((dataset.bounds.top - view.top) / dataset.res[1])
    result = np.zeros((dataset.count, count, count), dtype=dataset.dtypes[0])
    first_row, last_row = max(row, 0), min(row + count, dataset.height)
    first_column, last_column = max(column, 0), min(column + count, dataset.width)
    whole = (last_row - first_row, last_column - first_column) == (count, count)
    small = coarse * PIXEL_M / dataset.res[0]
    if whole and small > 1:
        side = round(count / small)
        window = Window(first_column, first_row, count, count)
        image = dataset.read(window=window, out_shape=(dataset.count, side, side))
        return image.repeat(coarse, axis=1).repeat(coarse, axis=2)
    if first_row < last_row and first_column < last_column:
        window = Window(first_column, first_row, last_column - first_column, last_row - first_row)
        result[
            :, first_row - row : last_row - row, first_column - column : last_column - column
        ] = dataset.read(window=window)
    return result.repeat(step, axis=1).repeat(step, axis=2)


def _ratio(a: Array, b: Array) -> Array:
    """(a - b) / (a + b), or NaN where there is no light to compare."""
    total = a + b
    with np.errstate(divide="ignore", invalid="ignore"):
        return np.where(total > 0, (a - b) / total, np.nan)


def field_mask(view: View) -> NDArray[np.bool_]:
    area = [(view.outline, 1)]
    grid = {"out_shape": (view.size, view.size), "transform": view.transform}
    inside = rasterize(area, **grid).astype(bool)
    if inside.sum() < MIN_PIXELS:  # a narrow strip may contain few pixel centres
        inside = rasterize(area, all_touched=True, **grid).astype(bool)
    return inside


def _read_layer(scene: Scene, name: str, views: Sequence[View], coarse: int = 1) -> list[NDArray]:
    if not views:
        return []
    with (
        rasterio.Env(**GDAL_OPTIONS, **scene.gdal_options),
        rasterio.open(scene.bands[name].href) as dataset,
    ):
        return [read_view(dataset, view, coarse) for view in views]


def _reflectance(band: Band, layer: Sequence[NDArray]) -> list[Array]:
    return [
        np.where(pixels[0] == 0, np.nan, (pixels[0] * band.scale + band.offset).clip(min=0))
        for pixels in layer
    ]


def read_fields(
    scene: Scene,
    polygons: Sequence[BaseGeometry],
    pictures: bool | Sequence[bool] = True,
    indices: Sequence[str] = tuple(INDEX_BANDS),
    coarse: int = 1,
) -> list[FieldPixels]:
    """Open the scene once and read every field in it.

    The cloud map is tiny and the other layers are not, so it is read first and the rest is
    only fetched for fields that are in clear view. `pictures` is one answer for all fields or
    one for each; a picture always has the full detail.
    """
    wanted = [pictures] * len(polygons) if isinstance(pictures, bool) else pictures
    with rasterio.Env(**GDAL_OPTIONS, **scene.gdal_options):
        with rasterio.open(scene.bands["scl"].href) as dataset:
            views = [view_of(polygon, dataset.crs, coarse) for polygon in polygons]
            classes = [read_view(dataset, view, coarse)[0] for view in views]
        results = [
            FieldPixels(view, field_mask(view), np.isin(image, CLEAR_CLASSES), {})
            for view, image in zip(views, classes, strict=True)
        ]
    in_view = [i for i, item in enumerate(results) if item.valid_fraction >= MIN_VALID_FRACTION]
    if not in_view:
        return results
    views = [views[i] for i in in_view]
    needed = sorted({"red"} | {band for index in indices for band in INDEX_BANDS[index]})
    # Most of the time is spent waiting for the image store, so a few layers are read at once.
    with ThreadPoolExecutor(LAYERS_AT_ONCE) as pool:
        shown = [i for i in in_view if wanted[i]]
        colours = pool.submit(_read_layer, scene, "visual", [results[i].view for i in shown])
        raw = pool.map(lambda name: _read_layer(scene, name, views, coarse), needed)
        layers = {
            name: _reflectance(scene.bands[name], layer)
            for name, layer in zip(needed, raw, strict=True)
        }
        visual = dict(zip(shown, colours.result(), strict=True))
    for position, i in enumerate(in_view):
        dark_enough = np.nan_to_num(layers["red"][position], nan=0.0) <= MAX_CLEAR_RED
        results[i] = replace(results[i], clear=results[i].clear & dark_enough)
        if results[i].valid_fraction < MIN_VALID_FRACTION:
            continue
        results[i] = replace(
            results[i],
            indices={
                index: _ratio(*(layers[band][position] for band in INDEX_BANDS[index]))
                for index in indices
            },
            visual=visual.get(i),
        )
    return results
