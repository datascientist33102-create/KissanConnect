"""Crop condition from Sentinel-2 images.

The worker finds scenes (`catalog`), reads only the pixels around each field (`reader`), and
stores statistics and pictures (`ingest`, `chips`). `health` turns stored numbers into a badge
and needs none of the image libraries, so the API can use it.
"""

CREDIT = "Contains modified Copernicus Sentinel data"
