# Data sources and licences

The pages show the source and date of outside data. "Open question" marks a point that must be
settled before a public or commercial launch.

## Data

| Data | Source | Licence or terms | How it is used |
| --- | --- | --- | --- |
| Weather forecast | [Open-Meteo](https://open-meteo.com/) | Data CC BY 4.0, credit required. The free service is for **non-commercial use only**. **Open question:** a commercial launch needs their paid plan or another provider (`WeatherProvider` in `services/weather.py`). | One 0.1° square per call, kept in PostgreSQL. Data older than 3 hours is refreshed; if that fails, the old forecast is shown and marked as out of date. |
| Past weather | [Open-Meteo archive](https://open-meteo.com/en/docs/historical-weather-api) | As above | Only for the backtest |
| Mandi rates | [AMIS Punjab](https://amis.pk/) | **Open question:** no permission to reuse the data yet | Only rows with price, unit and report date are stored. **Never read from the live site:** it could not be reached from the development PC on 2026-12-27. |
| Satellite images | Copernicus Sentinel-2 L2A, from [Earth Search](https://earth-search.aws.element84.com/v1) on AWS. Fallback: [Copernicus Data Space](https://dataspace.copernicus.eu/) | Free and open, also for commercial use. Credit: "Contains modified Copernicus Sentinel data" | Greenness and leaf water per field, and small pictures with date and cloud share. The fallback needs free keys; its image reads are not verified. |
| Satellite background | [EOxCloudless 2016](https://cloudless.eox.at) by EOX | CC BY 4.0, credit on the map. Later years are non-commercial and must not be used. | Finding a field on the map. From 2016, so not for judging a crop; the page says so. |
| Street map | [OpenFreeMap](https://openfreemap.org/) with OpenStreetMap data | ODbL, credit on the map | The other background |
| District borders | [geoBoundaries](https://www.geoboundaries.org) gbOpen, Pakistan ADM2, 2019 | Public domain, as stated in the file | 34 of 36 districts. Chiniot and Nankana Sahib have no border there and use the position of their main town. |
| Weekly pest reports | [Pest Warning wing, Punjab](https://agripunjab.punjab.gov.pk/) | **Open question:** published openly without a licence; ask for permission | Figures are read from the PDFs and used only after a person has approved them. Three reports from January and February 2026 are test files. |
| Schemes | [Agriculture Department, Punjab](https://agripunjab.punjab.gov.pk/) | Official public notices, summarised with a link | `data/schemes.json`; each entry has its page and the day it was checked. |
| Pest rules | The project's design document | Own work, **preview** | `data/pest-rules.json`. See the [backtest](BACKTEST.md). |

## Services that receive data

| Service | What it receives | What it never receives |
| --- | --- | --- |
| Firebase Authentication | Email address and password for sign-in | Fields, chats, alerts |
| OpenRouter, or Anthropic as backup (advisor) | The question and recent messages. With a chosen field also its crop, size, district and crop age | Field name, notes, position, account details |
| The maker of the browser, such as Google, Microsoft or Apple (spoken questions) | The sound of the question, sent by the browser itself; some reading voices also get the answer | Nothing passes through our server |
| The model that words alerts | Alert facts such as crop, pest, level, weather figures and image date | Field name, notes, position, district, farmers' reports |
| Open-Meteo | The centre of a 0.1° square (about 10 km) | The field's outline |
| Earth Search and the image store | A search box around the field or around several nearby fields | Who asked |
| Push services of Google, Mozilla, Apple and Microsoft | An encrypted message they cannot read | Readable text |
| Cloudflare Turnstile (only if set up) | A guest's CAPTCHA answer and network address | Questions |
| Map servers of EOX and OpenFreeMap | The map area being looked at, from the farmer's browser | The saved outline |

## Fonts and libraries shown on the pages

| Part | Licence |
| --- | --- |
| DM Sans, Manrope, Noto Nastaliq Urdu (hosted with the site) | SIL Open Font License 1.1 |
| Lucide icons | ISC |
| MapLibre GL | BSD 3-Clause |

Nothing on the site is a made-up price, testimonial, expert or statistic.
