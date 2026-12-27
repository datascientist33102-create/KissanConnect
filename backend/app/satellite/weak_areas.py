"""Find the weak parts of a field in its grid of growth values. It names places, never a cause."""

from collections.abc import Sequence
from typing import Any, TypedDict

import numpy as np
from numpy.typing import NDArray

DOT_M = 10
# Project assumptions, not measured limits. All of them are here, so that they are easy to review.
CLEAR_DIFFERENCE = 0.10  # NDVI below the field's middle: twice the ordinary noise, MIN_SPREAD
MIN_KNOWN_DOTS = 15  # with fewer, a middle value means little
MIN_PART_DOTS = 5  # fewer dots can be a tree, a track or a wet spot
MIN_PART_SHARE = 0.05  # of the visible field, so that a big field is not a list of small spots
MAX_PARTS = 3


class Grid(TypedDict):
    """Rows run from north to south, values from west to east. None: cloud, edge or outside."""

    metres: int  # width of one cell
    values: list[list[float | None]]


def find_weak_areas(grid: Grid | None) -> dict[str, Any]:
    """`areas` is empty when no part of the field is clearly weaker than its middle."""
    if grid is None:
        return {"available": False, "reason": "no_pixel_map"}
    values = np.array(grid["values"], dtype=float)
    known = int(np.isfinite(values).sum())
    dots = (grid["metres"] / DOT_M) ** 2  # in one cell
    if known * dots < MIN_KNOWN_DOTS:
        return {"available": False, "reason": "too_few_dots"}
    middle = float(np.nanmedian(values))
    # The tiny number keeps a difference of exactly the limit from being lost in rounding.
    parts = [
        part
        for part in _connected(middle - values >= CLEAR_DIFFERENCE - 1e-9)
        if len(part) * dots >= MIN_PART_DOTS and len(part) / known >= MIN_PART_SHARE
    ]
    parts.sort(key=len, reverse=True)
    areas = []
    for part in parts[:MAX_PARTS]:
        mean = float(np.mean([values[cell] for cell in part]))
        areas.append(
            {
                "direction": _direction(part, values.shape),
                "sharePercent": round(100 * len(part) / known),
                "ndvi": round(mean, 2),
                "belowMiddle": round(middle - mean, 2),
            }
        )
    return {"available": True, "reason": None, "middle": round(middle, 2), "areas": areas}


def _connected(weak: NDArray[np.bool_]) -> list[list[tuple[int, int]]]:
    """Groups of weak cells that share a side."""
    left = {(int(row), int(column)) for row, column in np.argwhere(weak)}
    groups = []
    while left:
        group = [left.pop()]
        for row, column in group:  # grows while it is read
            for cell in (
                (row - 1, column),
                (row + 1, column),
                (row, column - 1),
                (row, column + 1),
            ):
                if cell in left:
                    left.remove(cell)
                    group.append(cell)
        groups.append(group)
    return groups


def _direction(part: Sequence[tuple[int, int]], shape: tuple[int, ...]) -> str:
    """The middle of the part, on the field's box divided into three by three."""
    row, column = (float(value) for value in np.mean(part, axis=0))
    vertical = _third(row, shape[0], "north", "south")
    horizontal = _third(column, shape[1], "west", "east")
    if vertical or horizontal:
        return "_".join(filter(None, (vertical, horizontal)))
    # A weak rim has its middle in the centre although the centre itself is fine.
    return "centre" if (round(row), round(column)) in part else "several_sides"


def _third(position: float, size: int, first: str, last: str) -> str:
    place = (position + 0.5) / size
    if place < 1 / 3:
        return first
    return last if place > 2 / 3 else ""
