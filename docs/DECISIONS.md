# Decisions

Newest milestone last. The first specification was four PDFs; [BUILD_DOCUMENT.md](BUILD_DOCUMENT.md) replaced them.

## M0 (2026-12-27)

| # | Decision | Why |
| --- | --- | --- |
| 1 | The first specification was kept as four PDFs. Replaced by decision 63. | They remain in the Git history. |
| 2 | Guest quotas and history use a small SQLite file until M5. | Caps must survive restarts now, and PostgreSQL arrives in M1. SQLite needs no installation. |
| 3 | Quota is reserved before the model call and returned if no answer is delivered. | Same result as "charge after success", but parallel requests cannot pass the cap. |
| 4 | Guests: 10 questions per client and 300 in total per day, both configurable. | The total cap limits spending when someone rotates addresses. Mobile users can share one address, so the message suggests signing in. |
| 5 | Without Turnstile keys, guests may chat in development but must sign in in production. | Local work needs no Cloudflare account, and production cannot be left open by accident. |
| 6 | `openrouter/free` works only with `APP_ENV=development`. | The plan bans it from production. It is currently the only provider that works locally without credit. |
| 7 | The model allow-list is in code (`settings.py`); `.env` picks from it. | Adding a model should be a reviewed change. |
| 8 | A request containing `history` is rejected with 422. | Silently ignoring it would hide outdated or hostile clients. |
| 9 | The guardrail blocks any pesticide name or dose, and fertilizer doses, even in harmless sentences. | A false alarm costs one retry; a miss could hurt someone. Seed, yield and water figures are allowed. |
| 10 | Token revocation is checked only on sensitive actions (none exist until M1). | It is a network call on every request; tokens expire within an hour. |
| 11 | Node stays at `>=24.12`. | R-15 suggested relaxing it, but the installed Firebase packages declare this minimum. |
| 12 | Logs use the standard library with a JSON formatter, not structlog. | Same output, one dependency fewer. |

Defaults taken from the implementation prompt, section 6, until the owner says otherwise: the
product may become commercial; the advisor keeps the allow-listed OpenRouter chain; guests keep
access with a CAPTCHA and a low cap.

Decision 2 ended with M5: chats and quotas are in PostgreSQL now, and Firestore is no longer used.

## M1–M2 Foundation and website

| # | Decision | Why |
| --- | --- | --- |
| 13 | PostgreSQL 17 with PostGIS is unpacked into `%LOCALAPPDATA%\KissanConnect` by `scripts/db.ps1`. | No admin rights and no Docker. OneDrive would damage a running database inside the project folder. |
| 14 | Database code is synchronous and runs in FastAPI's thread pool. | Simpler to read and test, and fast enough at this size. |
| 15 | An account is deleted in this order: old Firestore chats, our data, the sign-in, then files. The database keeps its data until the sign-in is gone. | If a step fails, the farmer can simply try again. |
| 16 | Export and deletion need a sign-in from the last five minutes. | A forgotten open session must not be enough. |
| 17 | `/sign-in` is public and `/account` is protected. | One clear place to send people who are signed out. |
| 18 | Fonts are hosted with the site. | No visitor data goes to a font service, and Urdu looks the same everywhere. |
| 19 | The guard against repeated requests is kept in memory. | One API process is enough for now. More processes need a shared store. |
| 20 | Browser tests use a separate build with a stand-in for Firebase. | Tests need no real accounts, and a normal build never contains the stand-in. |

## M3–M5 Prices, weather and advisor

| # | Decision | Why |
| --- | --- | --- |
| 21 | Only mandi rows with a price, a unit and a report date are stored. | A price without them cannot be compared and could mislead. |
| 22 | Weather is fetched per 0.1° square and shared. | Neighbours have the same forecast, and the provider sees no exact place. |
| 23 | The district list has the 36 classic districts of Punjab. | They match the official reports and the border data. |
| 24 | Old Firestore chats are not moved, but they are erased when their owner deletes the account. | They hold little of value, and the promise to delete still holds. |
| 25 | Schemes come only from official pages, with link and date of the last check. | A wrong scheme could cost a farmer money. |

## M6–M7 Fields and satellite images

| # | Decision | Why |
| --- | --- | --- |
| 26 | The advisor gets crop, size, district and crop age, never the name, notes or place of a field. | It needs no more, and typed text could contain instructions. |
| 27 | 34 of 36 district borders are from geoBoundaries. The other two use the position of their main town. | No border under a free licence was found. The app does not invent one. |
| 28 | MapLibre loads only on pages with a map and is not part of the 150 KB budget per page. | It is large, and most pages do not need it. |
| 29 | The satellite background is the EOX mosaic of 2016. | Newer ones forbid commercial use. The page says that it is old. |
| 30 | Only pixels classed as plants or bare soil count (SCL classes 4 and 5). | Thin cloud and shadow look like a sick crop. |
| 31 | A field is compared with its own past seasons and with similar fields nearby. Without either, the badge says that no comparison is possible. | "Good" without a comparison would be made up. A farmer can add a past season to get one. |
| 32 | Falling greenness does not count before day 25 or once the crop ripens. | Both are normal. |
| 33 | The cloud map of a scene is read first, and pictures are kept only for scenes of the last 120 days. | Saves most of the download on slow connections. |

## M8 Pests and alerts

| # | Decision | Why |
| --- | --- | --- |
| 34 | The rules are a "preview" on every page, and weather alone reaches at most "watch". | No expert has checked them, and the [backtest](BACKTEST.md) found them no better than the average rate. |
| 35 | The rules were not tuned to the three weeks of reports. | That would only make the figures look better. |
| 36 | The rules are a versioned JSON file, not a table. | A change is reviewed like code, and every score names its version. |
| 37 | The public map shows risk per district, for wheat sown on 15 November, with the weather at the district's main town. | It reveals no field, and needs 36 forecasts instead of about 3,800. |
| 38 | Official reports come from configured addresses, and a person approves each one. | The layout changes, and a misread figure would warn the wrong people. |
| 39 | Farmers' photos are drawn again before they are stored. | This removes the hidden position and anything else inside the file. |
| 40 | Neighbours learn only that there were reports within 10 km. | Nobody should be able to find out who reported. |
| 41 | The map colours get steadily darker, districts have a dark outline, and a list and a table hold the same facts. | Colour must not be the only signal. |

## M9 Wording and notifications

| # | Decision | Why |
| --- | --- | --- |
| 42 | Every alert has a fixed text in both languages. The model is an extra. | Warnings must not depend on a provider or on credit. |
| 43 | The model writes only the title and the text, and picks next steps by identifier from a fixed list. Code adds the words of the steps, the confidence and the disclaimer. | What the model does not write it cannot get wrong. |
| 44 | Text typed by people never goes to this model, not even the field name. | Hidden instructions cannot work if they never arrive. |
| 45 | A draft is refused for chemicals, numbers that are not in the facts, certainty, links, a wrong language or a missing image date. After two refusals the fixed text stays. | A false alarm costs one request; a wrong warning costs trust. |
| 46 | The wording is stored by a hash of the facts, the prompt and the model. | The same facts are paid for once. |
| 47 | No `temperature` is sent, although the design asks for a low one. | Current Claude models refuse the setting. Low effort and the checks take its place. |
| 48 | Push is only for "warning" and "high risk", one message per farmer and run, never from 21:00 to 06:00. | Too many messages are ignored. |
| 49 | The server sends push messages only to Google, Mozilla, Apple and Microsoft, and does not follow redirects. | The browser supplies the address. Without this check it could aim the server at any machine. |
| 50 | A phone belongs to the last person who switched notifications on. | Families share phones. |
| 51 | Free OpenRouter models are used in development, for the advisor and for everything else that needs a model. Decided by the owner on 2026-12-27. | There is no paid credit yet. Production refuses every free model. |
| 52 | Free chain: Intellect-4, GLM 5.3, then `openrouter/free` as a last resort on the owner's PC. Intellect-4 alone words the alerts. | Of the free models tried on 2026-12-27 only Intellect-4 gave good Urdu; Nemotron mixed in other languages, and the others were busy. |
| 53 | A provider's error text is never logged, only the status. | It can hold account details. |

## Voice in the advisor

| # | Decision | Why |
| --- | --- | --- |
| 54 | Speech uses the browser, not a service of ours. | It costs nothing and we never receive the sound. Browser makers may; the page says so. |
| 55 | A spoken question is sent by itself after three seconds, with one large button to cancel, and its answer is read aloud. | People who cannot read cannot check the text or find a second button. |
| 56 | Urdu is never read by an English voice. The page says that the device has no Urdu voice. | It would be noise. |

## M10 Offline use and hardening

| # | Decision | Why |
| --- | --- | --- |
| 57 | Offline, the app shows only saved public information, with its time. Fields, alerts and chats are never stored on the phone. | Phones are shared. |
| 58 | A new version waits until the person agrees. | A reload would lose what they are typing. |
| 59 | The website's security headers are in one file, and the browser tests run with them. | A rule that breaks the map or the sign-in is found before release. |
| 60 | 1,200 API requests per network in five minutes, besides the lower limits of costly routes. | Many phones share one address at a mobile provider. |
| 61 | Visitors who never signed in get the sign-in code after the page. | It is 30 KB that most of them do not need. |
| 62 | Pillow CVE-2026-137940 is accepted until there is a fixed version. | It needs TIFF files and `ImageMath`; we accept only JPEG, PNG and WebP and never use it. |

## Second version (2026-12-28)

| # | Decision | Why |
| --- | --- | --- |
| 63 | [BUILD_DOCUMENT.md](BUILD_DOCUMENT.md) is the only plan. Its approved design is in [design/](design). | One document from start to finish, so nothing contradicts it. |
| 64 | The tested server, accounts and satellite reading stay; the website is rebuilt page by page. | Starting again would cost hundreds of tests and bring farmers nothing. |
| 65 | 163 districts with borders from UN OCHA replace the 36 classic ones (changes 23, 27 and 37). A district without a wheat calendar is "Basic": weather and crop health, no pest risk. | The site is for all of Pakistan, and an unknown risk must never look like a low one. |
| 66 | Sowing dates come from crop calendars by province, each with a source and marked "unchecked" until an expert confirms it. | One date for the whole country would be wrong in most provinces. |
| 67 | Without a finding in the area no score passes 49, "Watch". The rule is in one place, `assess_risk`. | Good weather and a weak field name no pest. |
| 68 | A part of a field is weak from 0.10 NDVI below the field's middle, with at least 5 joined dots and 5% of the visible field; at least 15 dots must be visible. | Our own assumptions, all in `satellite/weak_areas.py`. If half the field is weak, the middle drops too and it can be missed. |
| 69 | An administrator cannot change their own role, and the last one can neither leave nor be paused. The activity log refuses every change, also in the database. | Nobody can lock the project out or hide what they did. |
| 70 | Cotton alerts stay off until an expert has confirmed all eight bollworm values of the present version. Changing one value closes the gate again. | The guide names no sources. |
| 71 | The cotton preview uses 546 degree days for each later generation, outside the guide's 450 to 500. | Only 546 reaches the guide's own end point of 3,556. The page shows this open point. |
| 72 | Generation limits stay in a data file and heat is worked out on request. The planned tables `generation_rules` and `field_heat` were not needed. | A corrected sowing date shows at once, and no copy can go stale. |
| 73 | A large page or panel loads its own words. | The start page would otherwise carry the text of every panel. |
| 74 | Radar gives only a direction of change for a whole field. It never feeds a risk, an alert, a greenness value or the weak areas, and a test fails if another part of the server starts to read it. | For small areas it follows greenness only weakly, and water and ploughing change it too. |
| 75 | Each radar orbit is compared with itself only. Different directions give "unclear". | The same bare ground differs by about 1.5 dB between two orbits. |
| 76 | Limits for radar: 1.5 dB, two new passes against those of the 36 days before the newest, at least 50 dots and 80% of the field. | Our own assumptions, all in `satellite/radar.py`. In a first check they gave almost no false change but missed 5 of 7 fields that turned green, so the page says that a crop can still have grown. |
| 77 | Radar has its own two jobs and lock. | A fault of its source must not stop the ordinary images. |
| 78 | The radar access token is given to the image library as a setting, not in the address, and what that library logs about signatures is replaced. | Addresses end up in error texts, and the image store repeats parts of a refused token. |
| 79 | Image catalogues are searched with an area rounded outwards to a tenth of a degree. | The place of a field is personal data, and the search does not need it. |
| 80 | The free trial version runs website, API and light jobs in one process on Render, with a database on Neon and sign-in off. | It costs nothing, and no personal data of farmers goes online before the Firebase key is replaced. |
| 81 | The trial version runs every job in turn, by age. Pictures have a copy in the database. | Osama wants all features online, and a free host sleeps and loses its files. This replaces the "light jobs" of 80. |
| 82 | Urdu text uses Vazirmatn, larger than the English text, instead of Noto Nastaliq Urdu. | Osama found the old font hard to read and unprofessional. The file is 44 KB instead of 230 KB. |
| 83 | The live district watch measures up to three fixed 1 km squares of farmland in each of 122 districts, chosen from ESA WorldCover 2021. | Reading whole districts is too much for free hosting, and a fixed square can be compared with its own past. |
| 84 | A district is "greener" or "less green" only when it leaves the range of at least two earlier years by more than 0.05, measured on the same squares. It never changes a pest risk. | Small differences are measurement noise, and greenness names no pest. The limits are our own assumptions, in `satellite/watch.py`. |
| 85 | No Google Earth Engine. | Its free level is not for commercial use, and the same images are free elsewhere without an account. |
| 86 | Urdu text uses Jameel Noori Nastaleeq when the reader's device has it, otherwise Noto Nastaliq Urdu. Replaces 82. | Osama asked for Jameel Noori. Its licence does not clearly allow sending it with a website, and the file is 13.8 MB. Noto Nastaliq Urdu (OFL, about 155 KB for each weight) has the same Nastaleeq style. |
| 87 | A trimmed Jameel Noori Nastaleeq was sent with the site for some minutes on 2026-12-29. Taken back by 88. | Osama chose the smaller file, knowing that the licence does not clearly allow it. |
| 88 | Back to 86: Jameel Noori only from the reader's device, otherwise Noto Nastaliq Urdu. | The font draws whole joins, about 24,600 of them. A trimmed copy loses letters in words it was not built with, such as چک and بیگم. The first copy even showed most words of the site unjoined. The complete font is about 7.5 MB compressed. |
| 89 | The complete Jameel Noori Nastaleeq (about 7.5 MB compressed) is sent with the site for every reader whose device does not already have it. Replaces 88. | Osama chose this after being told the size and the download cost for farmers on weak mobile data, and confirmed it in writing after a contradictory voice instruction. Noto Nastaliq Urdu stays as a last-resort fallback. |
| 90 | Free OpenRouter models are allowed in production for the advisor and the photo check (chains of up to three, falling back if one is busy or down), unlike pest-alert wording which stays paid-only. Chat chain: Intellect-4, GLM 5.3, `openrouter/free` as a last resort. Photo chain: Gemma 4 31B, Nemotron 3.5 Super VL, Particle 1 (added after live testing found the first two both briefly down at once). | Osama confirmed in writing after being told the tradeoffs: free hosts may keep what is sent (farmer questions and field photos), can withdraw a model at any time, and `openrouter/free` answers with a different, unannounced model every call. Alert wording goes out to many farmers unprompted, so it was kept off free models. |
| 91 | Mandi rates are read from the price page of each of 46 crops on AMIS. Rows are left out if the highest price is over 3 times the lowest, or if the price is over 3 times away from the middle of all markets. Fruit sold by the hundred pieces is not shown. | The old reader looked for prices on the home page, over https, which AMIS does not serve. Some rows of the source are typing errors, such as wheat from 850 to 9,500, and markets mix units for kinnow (Rs 250 to 27,000). |
