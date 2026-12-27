"""Make the district files in backend/app/data from two downloads. Needed only for a new edition.

python -I scripts/build_districts.py pak_admin_boundaries.geojson.zip PK.zip

1. https://data.humdata.org/dataset/cod-ab-pak (CC BY-IGO): the outlines
2. https://download.geonames.org/export/dump/PK.zip (CC BY 4.0): the main town of each district

district_names.csv next to this file maps every name in the download to our own id, so ids that
fields and reports already use never change. Its "new" Urdu names need a native speaker's check.
"""

import csv
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import MultiPolygon, Point, mapping, shape

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "backend" / "app" / "data"
PROVINCES = {
    "Punjab": "punjab",
    "Sindh": "sindh",
    "Khyber Pakhtunkhwa": "khyber-pakhtunkhwa",
    "Balochistan": "balochistan",
    "Islamabad": "islamabad",
    "Gilgit Baltistan": "gilgit-baltistan",
    "Azad Kashmir": "azad-kashmir",
}
# In the download, but not districts that Pakistan administers.
NOT_DISTRICTS = {"Jammu and Kashmir", "Siachen Glacier"}
STORED_DETAIL = 0.003  # degrees, about 300 metres
MAP_DETAIL = 0.02  # about 2 kilometres: enough for a map of the whole country


def rounded(shapes, detail: float, digits: int) -> list[MultiPolygon]:
    """Neighbours are simplified together, so their shared border stays one line."""
    simple = shapely.coverage_simplify(shapes, detail)
    simple = shapely.coverage_clean(shapely.transform(simple, lambda c: np.round(c, digits)))
    simple = shapely.transform(simple, lambda c: np.round(c, digits))
    if not shapely.coverage_is_valid(simple) or not shapely.is_valid(simple).all():
        sys.exit("The outlines have gaps or overlaps. Try another detail.")
    return [item if item.geom_type == "MultiPolygon" else MultiPolygon([item]) for item in simple]


def main(boundaries: str, places: str) -> None:
    with zipfile.ZipFile(boundaries) as archive:
        found = json.loads(archive.read("pak_admin3.geojson"))["features"]
    with zipfile.ZipFile(places) as archive:
        lines = archive.read("PK.txt").decode("utf-8").splitlines()
    towns = {row[0]: row for row in (line.split("\t") for line in lines)}
    with (HERE / "district_names.csv").open(encoding="utf-8", newline="") as file:
        names = {row["source_name"]: row for row in csv.DictReader(file)}

    originals = shapely.coverage_clean(np.array([shape(item["geometry"]) for item in found]))
    stored = rounded(originals, STORED_DETAIL, 4)
    drawn = rounded(originals, MAP_DETAIL, 3)
    districts, outlines, others = [], [], []
    for item, original, outline, small in zip(found, originals, stored, drawn, strict=True):
        source = item["properties"]
        if source["adm1_name"] in NOT_DISTRICTS:
            others.append({"name": source["adm3_name"], "boundary": mapping(small)})
            continue
        row = names.pop(source["adm3_name"])
        town = None
        if row["point"] == "centre":
            point = original.representative_point()
        elif " " in row["point"]:
            latitude, longitude = row["point"].split()
            point = Point(float(longitude), float(latitude))
        else:
            place = towns[row["point"]]
            town, point = place[1], Point(float(place[5]), float(place[4]))
        point = Point(round(point.x, 2), round(point.y, 2))
        if outline.distance(point) > 0.01:
            sys.exit(f"The town of {row['name_en']} is outside its district.")
        districts.append(
            {
                "id": row["id"],
                "name_en": row["name_en"],
                "name_ur": row["name_ur"],
                "urdu_needs_check": row["urdu"] == "new",
                "province": PROVINCES[source["adm1_name"]],
                "latitude": point.y,
                "longitude": point.x,
                "town": town,
                "source_code": source["adm3_pcode"],
                "source_name": source["adm3_name"],
                "source_country_code": source["adm0_pcode"],
                "boundary": mapping(outline),
            }
        )
        outlines.append(
            {
                "type": "Feature",
                "id": row["id"],
                "properties": {"province": PROVINCES[source["adm1_name"]]},
                "geometry": mapping(small),
            }
        )
    if names:
        sys.exit(f"Not in the download: {', '.join(names)}")

    about = {
        "source": "UN OCHA Common Operational Dataset, Pakistan administrative boundaries",
        "url": "https://data.humdata.org/dataset/cod-ab-pak",
        "version": "v01, valid from 2024-09-11, download of 2026-12-18",
        "licence": "CC BY 3.0 IGO",
        "changes": "Outlines simplified; names and ids added",
    }
    write(
        "pakistan-districts.json",
        {
            **about,
            "towns": "GeoNames, https://www.geonames.org (CC BY 4.0)",
            "districts": sorted(districts, key=lambda item: item["id"]),
            "not_districts": others,
        },
    )
    outlines.sort(key=lambda item: item["id"])
    collection = {"type": "FeatureCollection", "features": outlines}
    source = {"name": about["source"], "url": about["url"], "licence": about["licence"]}
    write("pakistan-outlines.json", {**collection, "source": source})
    print(f"{len(districts)} districts, {len(others)} other areas")


def write(name: str, content: dict) -> None:
    text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
    (DATA / name).write_text(text + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main(*sys.argv[1:])
