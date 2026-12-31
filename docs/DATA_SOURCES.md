# Data sources and licences

The pages show the source and date of outside data. "Open question" marks a point that must be
settled before a public or commercial launch.

## Data

| Data | Source | Licence or terms | How it is used |
| --- | --- | --- | --- |
| Weather forecast | [Open-Meteo](https://open-meteo.com/) | Data CC BY 4.0, credit required. The free service is for **non-commercial use only**. **Open question:** a commercial launch needs their paid plan or another provider (`WeatherProvider` in `services/weather.py`). | One 0.1° square per place, kept in PostgreSQL. The 163 districts share 162 squares, fetched every 3 hours in 4 requests of up to 50 places: about 1,300 counted calls a day of the 10,000 allowed. Data older than 3 hours is refreshed; if that fails, the old forecast is shown and marked as out of date. |
| Past weather | [Open-Meteo archive](https://open-meteo.com/en/docs/historical-weather-api) | As above | The backtest, and every day the high and low of places where cotton grows |
| Mandi rates | [AMIS Punjab](http://www.amis.pk/) | **Open question:** no permission to reuse the data yet | One page per crop, 46 crops, four times a day, over http (its https does not work). The fair price (FQP) of each market is stored with its date. Read from the development PC on 2026-12-31. |
| Satellite images | Copernicus Sentinel-2 L2A, from [Earth Search](https://earth-search.aws.element84.com/v1) on AWS. Fallback: [Copernicus Data Space](https://dataspace.copernicus.eu/) | Free and open, also for commercial use. Credit: "Contains modified Copernicus Sentinel data" | Greenness and leaf water per field, and small pictures with date and cloud share. The fallback needs free keys; its image reads are not verified. |
| Farmland map | [ESA WorldCover](https://esa-worldcover.org/en) 10 m 2021 v200, read once by `scripts/build_watch_areas.py` | CC BY 4.0. Credit on the page: "ESA WorldCover 2021" | Where to place the farmland squares of the live district watch, in `app/data/watch-areas.json`. |
| Radar images | Copernicus Sentinel-1, terrain corrected (`sentinel-1-rtc`), from the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/dataset/sentinel-1-rtc) | Data: the catalogue states CC BY 4.0 for this collection. The [Copernicus licence](https://ads.atmosphere.copernicus.eu/licences/ec-sentinel) allows copying, sharing and changing with the credit "Contains modified Copernicus Sentinel data"; it does not name commercial use. **Open question, service:** the [terms](https://planetarycomputer.microsoft.com/terms) (January 2023) call it a preview "solely for evaluation and testing", "not meant for production use (though such use is not prohibited)", without any guarantee. The collection page also says that an **account is required** for the access token, yet on 2026-12-28 the service gave tokens without one. Ask Microsoft, or move to another source, before launch. | The direction of change of a whole field under clouds. Never a greenness, a pest sign or part of a risk. See [api-radar.md](api-radar.md). |
| Satellite background | [EOxCloudless 2016](https://cloudless.eox.at) by EOX | CC BY 4.0, credit on the map. Later years are non-commercial and must not be used. | Finding a field on the map. From 2016, so not for judging a crop; the page says so. |
| Street map | [OpenFreeMap](https://openfreemap.org/) with OpenStreetMap data | ODbL, credit on the map | The other background |
| District borders | [UN OCHA Common Operational Dataset, Pakistan](https://data.humdata.org/dataset/cod-ab-pak), version 01, valid from 2024-09-11 | CC BY 3.0 IGO, credit required | 163 districts, simplified to about 300 m for fields and 2 km for maps by `scripts/build_districts.py`. The file codes Azad Kashmir and Gilgit-Baltistan as "Jammu and Kashmir" (XJK), not "Pakistan". It also has "Jammu and Kashmir" and "Siachen Glacier"; these are kept in the data file but are not districts in the app. **Open question:** how the public map draws Kashmir. |
| Main town of each district | [GeoNames](https://www.geonames.org/) | CC BY 4.0, credit required | The place whose weather stands for the district. Six districts use a point inside their border instead. |
| Urdu district names | Own spelling | Own work | 127 new names are marked `urdu_needs_check` in `data/pakistan-districts.json` until a native speaker has read them. |
| Older Punjab borders | [geoBoundaries](https://www.geoboundaries.org) gbOpen, Pakistan ADM2, 2019 | Public domain, as stated in the file | Only for undoing the change to all of Pakistan |
| Crop calendars | [FAO Crop Calendar](https://cropcalendar.apps.fao.org/) (Pakistan, 2021), read from its [data service](https://api-cropcalendar.apps.fao.org/api/v1/countries/PK/cropCalendar?language=en) | FAO allows non-commercial reuse with credit. **Open question:** ask FAO before a commercial launch. | Most rows of `data/crop-calendars.json`. All rows are **unchecked** until a crop expert has looked at them. |
| Crop calendars, Sindh | [Agriculture Department, Sindh](https://agri.sindh.gov.pk/showing-period) | Official public page, no licence stated | Wheat, cotton, rice and sugarcane, by district. Its wheat harvest dates differ from FAO by about a month. |
| Crop calendars, cotton in Punjab | [Agriculture Department, Punjab](https://agripunjab.punjab.gov.pk/node/9619) | Official public page, no licence stated | Sowing time of the registered varieties |
| Crop calendars, maize in Khyber Pakhtunkhwa | [Field study in FAO AGRIS](https://agris.fao.org/search/en/records/65df0a077c7033e84beca47e) | Dates quoted from the summary | Recommended sowing time only |
| Weekly pest reports | [Pest Warning wing, Punjab](https://agripunjab.punjab.gov.pk/) | **Open question:** published openly without a licence; ask for permission | Figures are read from the PDFs and used only after a person has approved them. Three reports from January and February 2026 are test files. |
| Schemes | [Agriculture Department, Punjab](https://agripunjab.punjab.gov.pk/) | Official public notices, summarised with a link | `data/schemes.json`; each entry has its page and the day it was checked. |
| Pest rules | The project's design document | Own work, **preview** | `data/pest-rules.json`. See the [backtest](BACKTEST.md). |

## Pictures in `frontend/public/photos`

| Picture | Source | Licence | What is recorded |
| --- | --- | --- | --- |
| Crops and fields: `hero`, `ears`, `green`, `sunrise`, `cotton`, `rice` | Shubham Patil on WordPress Photos, Michał Bielejewski on StockSnap, and rawpixel | CC0, no credit needed | **Open question:** which picture came from whom, and the address of each original. The photos show real crops, not a customer's farm. |
| Satellite: `sat-oct`, `sat-dec` | Copernicus Sentinel-2 | Credit: "Contains modified Copernicus Sentinel data 2026" | Farmland near Sahiwal on 31 October 2026 and 15 December 2026. The Earth Search catalogue gives under 0.1% cloud for every scene over this land on the first day, and at most 1.5% on the second. |

The About page names the sites that the photos come from. The photographers are named here only.

## Services that receive data

| Service | What it receives | What it never receives |
| --- | --- | --- |
| Firebase Authentication | Email address and password for sign-in | Fields, chats, alerts |
| OpenRouter, or Anthropic as backup (advisor) | The question and recent messages. With a chosen field also its crop, size, district and crop age, and for cotton its heat, generation and last trap count | Field name, notes, position, account details |
| The maker of the browser, such as Google, Microsoft or Apple (spoken questions) | The sound of the question, sent by the browser itself; some reading voices also get the answer | Nothing passes through our server |
| The model that words alerts | Alert facts such as crop, pest, level, weather figures and image date | Field name, notes, position, district, farmers' reports |
| Open-Meteo | The centre of a 0.1° square (about 10 km) | The field's outline |
| Earth Search and the image store | A search area around one or several nearby fields, rounded outwards to a tenth of a degree (about 10 km). Reading an image also shows the store which part of it is read | Who asked |
| Microsoft Planetary Computer and its image store | A search area around one or several nearby fields, rounded outwards to a tenth of a degree (about 10 km). Reading an image also shows the store which part of it is read | Who asked, and the outline |
| Push services of Google, Mozilla, Apple and Microsoft | An encrypted message they cannot read | Readable text |
| Cloudflare Turnstile (only if set up) | A guest's CAPTCHA answer and network address | Questions |
| Map servers of EOX and OpenFreeMap | The map area being looked at, from the farmer's browser | The saved outline |

## Fonts and libraries shown on the pages

| Part | Licence |
| --- | --- |
| Anek Latin, Noto Nastaliq Urdu (OFL 1.1, hosted with the site, last-resort fallback). Jameel Noori Nastaleeq: from the reader's own device when installed, otherwise the complete font (about 7.5 MB compressed) sent with the site | OFL 1.1 for Anek Latin and Noto Nastaliq Urdu. Jameel Noori: "Free Of Charge For Urdu Lovers"; hosting at Osama's decision (see DECISIONS 89) |
| Lucide icons | ISC |
| MapLibre GL | BSD 3-Clause |

Nothing on the site is a made-up price, testimonial, expert or statistic.
