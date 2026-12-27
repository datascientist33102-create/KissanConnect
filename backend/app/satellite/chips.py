"""Small pictures of a field: the proof behind a health badge."""

import io
from datetime import date
from typing import Literal

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from app.satellite import CREDIT
from app.satellite.reader import PIXEL_M, FieldPixels

Kind = Literal["rgb", "ndvi"]
KINDS: tuple[Kind, ...] = ("rgb", "ndvi")
SIZE = 512
FOOTER = 44
MAX_BYTES = 80_000
# Lifts dark crops without washing out bright soil. The same for every date, so that two
# pictures can be compared by eye.
GAMMA = 0.7
# Fixed colours for fixed values, again so that dates can be compared.
NDVI_STOPS = (0.0, 0.2, 0.4, 0.6, 0.8)
NDVI_COLOURS = ((165, 0, 38), (244, 109, 67), (254, 224, 139), (102, 189, 99), (0, 104, 55))
NO_DATA = (150, 150, 150)


def _ndvi_picture(pixels: FieldPixels) -> np.ndarray:
    values = np.nan_to_num(pixels.indices["ndvi"], nan=0.0)
    channels = [
        np.interp(values, NDVI_STOPS, [colour[channel] for colour in NDVI_COLOURS])
        for channel in range(3)
    ]
    picture = np.stack(channels, axis=-1).astype(np.uint8)
    picture[~pixels.clear] = NO_DATA
    return picture


def _rgb_picture(visual: np.ndarray) -> np.ndarray:
    return np.moveaxis(255 * (visual / 255) ** GAMMA, 0, -1).astype(np.uint8)


def _encode(image: Image.Image) -> bytes:
    """Fewer colours until the picture is small enough for a slow connection."""
    for colours in (128, 64, 32, 16, 8):
        output = io.BytesIO()
        image.quantize(colours, dither=Image.Dither.NONE).save(output, "PNG", optimize=True)
        if output.tell() <= MAX_BYTES:
            break
    return output.getvalue()


def draw_chip(pixels: FieldPixels, kind: Kind, day: date, cloud_pct: float) -> bytes:
    """A 512 by 512 PNG with the field's outline and a line saying what the picture is."""
    if kind == "ndvi":
        picture = _ndvi_picture(pixels)
    elif pixels.visual is not None:
        picture = _rgb_picture(pixels.visual)
    else:
        raise ValueError("the true-colour layer was not read")
    smoothing = Image.Resampling.BICUBIC if kind == "rgb" else Image.Resampling.NEAREST
    image = Image.fromarray(picture).resize((SIZE, SIZE), smoothing)
    draw = ImageDraw.Draw(image)
    view = pixels.view
    zoom = SIZE / (view.size * PIXEL_M)
    outline = [
        ((x - view.left) * zoom, (view.top - y) * zoom) for x, y in view.outline.exterior.coords
    ]
    draw.line(outline, fill=(0, 0, 0), width=6, joint="curve")
    draw.line(outline, fill=(255, 255, 255), width=3, joint="curve")
    draw.rectangle((0, SIZE - FOOTER, SIZE, SIZE), fill=(20, 28, 22))
    name = "True colour" if kind == "rgb" else "NDVI (greenness)"
    lines = (f"{day.isoformat()}   {name}   Scene cloud {cloud_pct:.0f}%   Sentinel-2", CREDIT)
    for line, top in zip(lines, (4, 24), strict=True):
        draw.text((10, SIZE - FOOTER + top), line, fill=(255, 255, 255), font=_font())
    return _encode(image)


def _font() -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    return ImageFont.load_default(size=14)
