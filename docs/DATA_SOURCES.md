# Data sources

| Data | Source | Display and verification limits |
| --- | --- | --- |
| Mandi rates | [Punjab Agriculture Marketing Information Service](https://amis.pk/) | The Python API requests the configured AMIS page and parses market rows. The UI only renders a price when the source also provides a unit and report date. Live HTML and permission to reuse the data still need verification. No example prices are displayed. |
| Weather | [Open-Meteo](https://open-meteo.com/) | The API proxies forecasts for the locations in `backend/app/data/weather-locations.json` and caches successful responses for 15 minutes. A previously cached forecast is marked stale if a refresh fails. The free endpoint is for non-commercial use and attribution is required under CC BY 4.0; confirm intended product use before launch. |
| AI responses | Anthropic Messages API | Responses can be wrong and are not a diagnosis or substitute for local extension advice. The API key is server-only. The advisor requires Firebase token verification and Firestore storage. |

No subsidy, loan, pesticide dose, testimonial, expert profile, or yield statistic is presented as verified product data. Add a named official source and a `lastVerifiedAt` date before curating scheme claims.
