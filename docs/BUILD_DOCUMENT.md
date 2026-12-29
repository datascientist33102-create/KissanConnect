# Kissan Connect: complete build document

Dec 28, 2026

This document holds the whole system: the product, the approved design, the architecture and the build order. The website is built from this document alone.

## The product

Kissan Connect warns farmers across Pakistan about pests and diseases days before the damage spreads. A farmer marks a field once. The system then watches it every day with weather forecasts, satellite images and pest reports from the area.

The website answers one question first: **is my field at risk in the coming days, and what should I check?** Weather, mandi prices, the profit calculator, schemes and the advisor support that answer.

### What the farmer does

1. **Add the field:** draw it, walk around it with the phone, or type its coordinates. Then choose the crop and sowing date.
2. **Read the field page:** risk for the coming days, the latest clear image with its date, and crop growth.
3. **Get a warning:** which risk is rising, on which field, why, and what to look for.
4. **Check and answer:** “found” or “not found”, with a photo if possible. Every answer shows whether the warning was right.
5. **Ask:** by typing or by voice, in Urdu or English.

### Rules that never change

- **Honest:** a warning says “high risk, check your field”, never “your crop has this disease”.
- **Safe:** no pesticide name and no dose, anywhere. The farmer is sent to the agriculture extension officer before any treatment.
- **No invented data:** a missing number is shown as missing. Every number keeps its source and date.
- **Private:** a field’s place is seen only by its owner. Public maps show districts only.
- **Code decides, the language model explains.** Risk levels come from versioned rules or a tested model.
- **Simple:** Urdu and English everywhere, made for phones first. More languages can be added later.
- **One name:** Kissan Connect, کسان کنیکٹ.

## Where we start

The first version works for wheat in Punjab. We keep its tested parts and rebuild the website around the approved design. Starting the code again from nothing would mean rebuilding accounts, maps, satellite reading and hundreds of tests, with no gain for farmers.

| Part | Today | What this plan changes |
| --- | --- | --- |
| Accounts, data export and deletion | Working | Three roles, each with its own panel |
| Fields on a map | Working, Punjab only | All of Pakistan; typed coordinates |
| Weather | Working, 36 districts | All provinces |
| Satellite crop health | Working | Survey reports; later radar |
| Wheat rust and aphid risk | Working as a preview | A value for each coming day |
| Alerts and phone notifications | Built; never tried on a real phone | New alerts page; answers “found” or “not found” |
| Advisor, by text and voice | Working with free test models | Ask box on farmer pages; a production model |
| Mandi prices | Built; the live source never answered | New page; test the source again |
| Schemes, calculator | Working | New design; schemes managed by the administrator |
| Expert review page | Working | Becomes the crop expert’s panel |
| Cotton pests, surveys, public forecast | Not built | New |

The last full check on 27 December 2026 passed 339 server tests, 51 website unit tests and 90 browser tests. Two speed targets were missed: the home page scored 80 of 85, and each page loads about 188 KB of code against a limit of 150 KB.

The wheat rules did no better than the average rate on three real weeks of official reports. They stay marked as a preview until an expert and more records support them.

## The approved design

The design uses real photographs, plain readable backgrounds and calm movement. The [working design with every page and panel](https://claude.ai/artifact/6Yg7VumkAp2tCvg74z91rj) is the reference: where words here and the design differ, the design decides the look and this document decides the behaviour.

### Look

| Part | Rule |
| --- | --- |
| Background | White; pale green #eef3ea for quiet sections |
| Main colour | Leaf green #28602f for buttons, lines and links |
| Accent | Sunrise amber #f3ae3d for the one thing to notice |
| Text | Dark green-black #1c2618; quieter text #4c5a45 |
| Risk levels | Low #dbe4d3, Watch #f6cf6b, Warning #e98632, Alert #b8321a, always with the word beside the colour |
| Letters | Anek Latin for English, Jameel Noori Nastaleeq for Urdu where the reader has it installed, otherwise Noto Nastaliq Urdu (chosen by the owner on 28 December 2026) |
| Text size | Body 16 px; page titles 26 to 36 px; nothing below 14 px |
| Buttons and inputs | At least 44 px high, 10 px corners |
| Photos | Real crops and real satellite images, 16 px corners; long text never sits on a photo |
| Panels | Farmer green #1f4d27, crop expert brown #5a3c12, administrator dark #1c2618 |

### Movement

- The home photo settles slowly, the chart line draws itself once, and answers slide up gently.
- No breaking into pixels, no flying blocks, nothing that repeats without end.
- All movement stops when the phone asks for reduced motion.

### Parts on every page

- **Top menu:** My farm, Alerts, Risk forecast, Pink bollworm, Weather, Mandi. The “All pages” button opens the full list.
- **Language switch:** English and Urdu, one tap, without losing the page. Urdu runs from right to left.
- **Ask box:** fixed at the bottom of public and farmer pages. It suggests a question, answers in a card and offers a “Show me” button. Expert and administrator panels do not have it.
- **Footer:** all pages, sources and credits.

### Pictures of the design

Fields, risk levels and people in the pictures are examples. The panel pictures stand beside their tabs in “Panels after sign-in”.

![Home page with a wheat field at sunrise, doors to the main pages and a before-and-after satellite picture](design/pictures/01-home.jpg)

Home

![Field page with a week of risk, the list of fields, and the page for adding a field on a map](design/pictures/02-field.jpg)

Field, My farm and Add a field

![Risk forecast page with a district map and scatter plot, and the pink bollworm page with the heat chart](design/pictures/03-forecast.jpg)

Risk forecast and Pink bollworm

![Alerts page, survey page and advisor page](design/pictures/04-alerts.jpg)

Alerts, Survey and Advisor

![Weather, mandi prices, calculator and schemes pages](design/pictures/05-decide.jpg)

Weather, Mandi, Calculator and Schemes

![Community, sign-in, account, about, contact, privacy and terms pages](design/pictures/06-info.jpg)

Community, Sign in, Account, About, Contact, Privacy and Terms

![Five pages in Urdu on a phone: home, field, risk forecast, pink bollworm and the farmer panel](design/pictures/10-phone.jpg)

On a phone, in Urdu: Home, Field, Risk forecast, Pink bollworm and the farmer panel

## Website pages

Each page has its own address and its own code folder. Pages share only the menu, the ask box, the colours and the translations, so a feature can be added to one page without changing the others.

| Page | Address | Content | Sign-in |
| --- | --- | --- | --- |
| Home | `/` | Photo, “Add my field”, doors to the main pages, before-and-after satellite picture | No |
| My farm | `/farm` | List of fields with crop, age and risk level | Yes |
| Field | `/farm/:id` | Week of risk, what to look for, found or not found, growth from space, season, saved estimate, history | Yes |
| Add a field | `/farm/new` | Draw, walk around it, or type coordinates; name, crop, sowing date, notes | Yes |
| Alerts | `/alerts` | Own alerts, answers, report with photo, notification switch | Yes |
| Survey | `/survey` | Request, progress and report | Yes |
| Risk forecast | `/forecast` | District map with seven day buttons, live satellite image, weather behind the risk, city comparison, official alerts | No |
| Accuracy | `/accuracy` | Forecast against reality, with the number of cases; “too few cases” below 30 | No |
| Pink bollworm | `/cotton` | Heat chart with seven generations, sowing date, trap count check, what to look for | No; saving a count needs sign-in |
| Weather | `/weather` | Seven days and what they mean for field work | No |
| Mandi | `/mandi` | Prices with unit, date and source; search, order and trend | No |
| Calculator | `/calculator` | Profit or loss from the farmer’s own numbers | No; saving needs sign-in |
| Advisor | `/advisor` | Questions by text or voice, saved chats | No, with a daily limit |
| Schemes | `/schemes` | Checked government schemes with a link to the official page | No |
| Community | `/community` | Opens later; shows what is planned | No |
| Sign in, account | `/sign-in`, `/account` | One sign-in for all roles; details, language, export, deletion | Account only |
| About, contact, privacy, terms | `/about` and others | Sources, limits, contact form, legal texts | No |

### Charts

Every chart has a title, units, source, update time, exact values on touch, a table view and one plain sentence that explains it.

| Chart | Page | Type | Step |
| --- | --- | --- | --- |
| Risk for seven days | Field, Risk forecast | Line with the Warning level marked | 1 |
| Risk by district | Risk forecast | Coloured map with seven day buttons | 1 |
| Cool and damp nights | Risk forecast | Scatter plot, one dot per city | 1 |
| Weather behind the risk | Risk forecast | Lines for temperature and humidity, bars for rain | 1 |
| Bollworm generations | Pink bollworm | Line of added heat with seven marks | 2 |
| Crop growth by district | Risk forecast | Line, only with at least 10 fields from different owners | 2 |
| Forecast against reality | Accuracy page | Scatter plot, one dot per district and week | 3 |

The uncertainty of a forecast is drawn only after enough past forecasts have been checked.

### Field survey

| Kind | What the farmer gets | When |
| --- | --- | --- |
| From space | Report with the latest clear image, growth, weak areas and pest risk, to read, print or share | Step 1 |
| Visit by a person | A trained person checks the crop and records the findings | When a partner agrees |
| Drone | Detailed pictures of weak spots | Later; paid flights |

A request is **received**, **planned**, then **done**, or **not possible** with the reason. The farmer can cancel at any time before “done”. A surveyor sees the place and phone number only after the farmer agrees, and only until the visit is done.

## Panels after sign-in

Everyone uses the same sign-in page. The role stored with the account decides which panel opens, and the server checks that role on every request.

### Farmer panel

| Tab | Content |
| --- | --- |
| Today | The one thing to do this week, a to-do list, fields with their level, weather, survey state |
| My fields | All fields; add, edit and open |
| Alerts and reports | Alerts with answers; report a pest with a photo |
| Surveys | Requests, progress and reports |
| Farm records | Trap counts, saved estimates, past seasons, download |
| Advisor | Questions about one field, saved chats |
| My details | Name, phone, language, data export, account deletion |

![The seven tabs of the farmer panel with a green side menu](design/pictures/07-farmer.jpg)

Farmer panel, all seven tabs

### Crop expert panel

| Tab | Content |
| --- | --- |
| Overview | What is waiting; reports by district |
| Farmer reports | Photo, words, crop, age and district; confirm, not confirmed, or ask for a better photo |
| Weekly figures | Rows read from official reports, approved or rejected one by one |
| Warning rules | Every rule value with its source; confirm or ask for a change |
| Field visits | Accept or decline a visit the farmer has agreed to |

![The five tabs of the crop expert panel with a brown side menu](design/pictures/08-expert.jpg)

Crop expert panel, all five tabs

### Administrator panel

| Tab | Content |
| --- | --- |
| Overview | Farmers, fields, alerts, waiting reports, state of each data source |
| People and roles | Search, change a role, pause or allow an account; phone numbers are shortened |
| Alerts sent | What was sent and how farmers answered; pause all alerts if the data is wrong |
| Schemes | Show or hide a scheme after checking its official page |
| Data and jobs | Last success of every job; try a late job again |
| Activity log | Every important change with who and when; nobody can edit or delete it |

![The six tabs of the administrator panel with a dark side menu](design/pictures/09-admin.jpg)

Administrator panel, all six tabs

### Who may see what

| Information | Farmer | Crop expert | Administrator |
| --- | --- | --- | --- |
| Field shape and exact place | Own fields | Only for an accepted visit | Never |
| Farmer’s name | Own | Never | Yes |
| Phone number | Own | Only for an accepted visit | Shortened |
| Pest reports and photos | Own | Yes, without the name | Counts only |
| Advisor chats | Own | Never | Never |
| Warning rules | No | Confirms them | Sees their state |

Nobody can change their own role. An administrator cannot write a pest alert by hand; an alert always needs an approved rule.

## Data

Weather gives the early warning. Satellite images show how each field is doing. Reports from the ground prove whether a warning was right.

| Data | What it tells us | How often | Cost | State |
| --- | --- | --- | --- | --- |
| Open-Meteo weather | Whether the coming days suit a pest | Every 3 hours | Free for non-commercial use | Working |
| Sentinel-2 images, 10 m per dot | Crop strength, growth, sudden decline | About every 4 days near Sahiwal | Free | Working |
| Punjab weekly pest reports | Where pests were really found | Weekly in season | Free; permission needed | Reader built; 3 reports tested |
| Farmer reports and answers | What is in this field and nearby | Any time | Free | Reports work; answers are new |
| Trap counts | Moths in a cotton field | When a farmer counts | Free | New, step 2 |
| Sentinel-1 radar | Direction of change of a whole field when clouds hide it | About every 6 to 12 days, from two sides | Free; terms to settle | Built; misses slow growth |
| AMIS mandi prices | Market prices | Daily | Free | Built; source not answering |
| Phone photos read by a model | Which disease or insect it may be | When a farmer sends one | Low | Step 5 |
| Drone photos | Weak spots inside one field | On request | Paid flights | Later |

If a source is late, the last good data stays with its date and the page says it is old.

### What satellite images can show

One dot covers 10 × 10 metres. That shows a weak field or a weak corner, but never a leaf or an insect, so an image alone can never name a pest. Between 26 October and 27 December 2026 the satellites photographed a point near Sahiwal on 17 days, 11 of them with little cloud. Winter fog and monsoon clouds can hide a field for weeks.

Radar sees through clouds, but it only shows whether the echo of a whole field became stronger, weaker or stayed the same. Rain, irrigation and ploughing change it too. It gives no greenness and no pest sign, and it never changes a risk or a warning. In a first check near Sahiwal it raised almost no false changes, but it missed most of the growth of young wheat, so “no clear change” never means “no growth”.

### Coverage across Pakistan

Weather and satellite data cover the whole country. Only Punjab is known to publish pest reports regularly.

| Area | Districts | Official data found | Still missing |
| --- | --- | --- | --- |
| Punjab | 37 | Weekly pest reports, pest alerts, mandi prices, schemes | Permission to reuse the pest reports |
| Balochistan | 36 | Crop statistics and crop situation reports | Pest records, mandi prices |
| Khyber Pakhtunkhwa | 36 | Farmer helpline and app from 2021, present state unknown | Pest reports, mandi prices |
| Sindh | 29 | Weekly retail prices in 30 districts | Pest reports, mandi prices |
| Gilgit-Baltistan | 14 | Not searched yet | To be checked |
| Azad Kashmir | 10 | Not searched yet | To be checked |
| Islamabad | 1 | Not searched yet | To be checked |

Each district shows its support level, so nobody expects more than the data allows:

| Level | What works there | Needed |
| --- | --- | --- |
| Basic | Weather and satellite crop health | District loaded |
| Preview | Also pest risk, marked as a preview | Crop calendar for the province |
| Full | Also official pest reports and checked rules | Approved reports and an expert’s approval |

## How a warning is made

Each morning every field gets a score from 0 to 100 for each pest of its crop. The score combines four questions:

1. **Weather:** do temperature, humidity and rain suit this pest?
2. **Crop stage:** is the crop at an age when this pest does harm?
3. **Pressure nearby:** have official or checked farmer reports found it in the area?
4. **Satellite:** is this field weaker than its own past or than similar fields nearby?

| Score | Level | What the farmer reads |
| --- | --- | --- |
| Below 25 | Low | Nothing special; no message |
| 25 to 49 | Watch | Look at the crop on your next visit |
| 50 to 74 | Warning | High risk; check the field in the next days |
| 75 to 100 | Alert | Very high risk; check today and call the extension officer |

Good weather for a pest can only reach “Watch” by itself. A higher level also needs a real finding in the area. Where no official reports exist, that finding must be a checked farmer report, and the website says so.

Wheat has two pests today: yellow rust and aphid. Notifications are not sent between 9 pm and 6 am.

### Daily outlook

Today’s engine looks at the past 7 and next 7 days together and gives one score. The new outlook gives one value for each coming day and runs beside it.

1. For each of the next 7 days, take that day’s weather and the days before it.
2. Add the crop’s age on that day, findings nearby and, for a private field, the satellite signal.
3. Store the score with the day it was made and the day it is for, so each forecast can be checked later.

Warnings keep using today’s engine until the outlook has been tested.

### Accuracy

No honest system can promise 95% today. In our test of 108 cases, aphids passed the danger level only once, so a system that never warns would score 99% and help nobody. We measure three things instead:

- **Right warnings:** at least 6 of 10 warnings are confirmed in the field. This first target needs the agreement of extension officers.
- **Missed outbreaks:** real outbreaks that came without a warning.
- **Lead time:** days between the warning and the damage.

## Cotton: pink bollworm

Pink bollworm is the first cotton pest. Its growth depends on heat, so the system adds up daily heat for each field and estimates which of up to seven generations is active. The method comes from the project’s Pink Bollworm Architecture Guide and is adapted to the existing system.

### Method

1. **Count heat.** For each day, average the high and low temperature after capping both at the upper limit, then subtract the base temperature. A result below zero counts as zero.
2. **Match the generation.** Compare the total with a stored, versioned table of seven generations.
3. **Look ahead.** Use past weather, then the 7-day forecast, then the average of the last three years. The chart shows these three parts differently.
4. **Use field counts.** At 8 moths per trap, or 10% damaged flowers or bolls, the level rises to High risk. The heat estimate alone is never shown as proof that the pest is present.
5. **Warn once.** A field gets one warning for each generation, and another only if its level rises.

The level depends on heat, crop age and field counts together. The generation number alone never makes a field green or red.

### Values to confirm before use

The guide gives these values without a source. Farmers get no cotton alert until a cotton expert has confirmed them in the expert panel.

| Value | In the guide | To settle |
| --- | --- | --- |
| Base temperature | 12.8 to 13 °C | One value |
| Upper limit | 30 to 34 °C | One value, and how it is applied |
| First generation | About 278 degree days | Source |
| Each later generation | 450 to 500 degree days | The guide’s own end point, 3,556, needs about 546 |
| Start of counting | Sowing date or 1 January | One rule; the two give very different totals |
| Warning limits | 8 moths per trap or 10% damage | Number of nights and plants counted |

With real 2026 temperatures from Multan, counting from a 1 May sowing puts the first generation on 16 May. Counting from 1 January puts it on 4 March. This is why the start rule must be settled first.

### What differs from the guide

- PostgreSQL and the current accounts stay. MySQL, Firestore and a separate PIN login are not needed.
- Weather squares are about 10 km wide. The sowing date and trap counts add the detail for each farm.
- The existing advisor explains the result from calculated facts.
- Phone notifications come first. SMS and WhatsApp follow once a provider and its cost are agreed.

## Architecture

The system has a website, an API server, a background worker and one database. The worker collects data and calculates risk. The API reads the stored results, so a farmer never waits for a satellite or weather service, with one exception: live weather for a place that is not stored yet.

*Diagram: Every part meets in one database, so each can change alone (From outside sources to the farmer's phone)*

Outside sources\
Weather · every 3 hours\
Satellites · Sentinel-2, then -1\
Official reports · checked by a person\
Reference data · districts, calendars\
Background worker\
Collectors · fetch and clean\
Risk rules · wheat; cotton heat\
Daily outlook · next 7 days\
Trained model · later, silent first\
Database: PostgreSQL with PostGIS · fields, weather, image values, risk, surveys and answers\
API server: FastAPI · checks who is asking and returns only what that person may see\
Website in Urdu and English\
Public pages · map and charts, districts only\
Farmer panel · own fields, warnings, surveys\
Expert and admin panels · each role sees only its part

| Part | Built with |
| --- | --- |
| Website, installable on a phone | React, TypeScript, Vite, MapLibre |
| API server | Python, FastAPI, SQLAlchemy |
| Background worker | Python, APScheduler |
| Database | PostgreSQL with PostGIS, installed directly, no Docker |
| Satellite reader | Rasterio on Sentinel-2 images and Sentinel-1 radar |
| Sign-in | Firebase, for sign-in only |
| Phone notifications | Web push |
| Language model | OpenRouter; the model’s name is only in the settings |

### Code folders

A page or panel tab can be changed or removed without touching the others.

| Folder | Holds |
| --- | --- |
| `frontend/src/pages/<Page>/` | One public or farmer page |
| `frontend/src/panels/farmer`, `expert`, `admin` | One file for each panel tab (new) |
| `frontend/src/components/ui/` | Shared buttons, cards and tables |
| `frontend/src/locales/en`, `ur` | All words |
| `frontend/src/styles/tokens.css` | Colours, letters and spacing of the approved design |
| `backend/app/routes/` | One file for each API area |
| `backend/app/services/` | The work behind each area |
| `backend/app/pest/` | Risk rules; daily outlook and bollworm heat (new) |
| `backend/app/satellite/` | Satellite and radar reading |
| `backend/app/ai/` | Advisor and alert wording |
| `backend/app/jobs/` | Background jobs |
| `docs/` | A copy of this document, the design source, progress and decisions |

### Background jobs

| Job | When (Pakistan time) | State |
| --- | --- | --- |
| Weather | Every 3 hours | Working |
| Satellite images | 15:00 and 21:00 | Working |
| First data and risk for a new field | Every 5 minutes | Working |
| Risk for every field | 05:00 | Working |
| Daily outlook; the public charts read it | 05:30 | Built |
| Survey reports | Every 5 minutes | Built |
| Warnings and notifications | Every 15 minutes | Working |
| Mandi prices | 18:00 | Built; source not answering |
| Official pest reports | Monday to Wednesday, 10:00 | Working |
| Past weather for cotton places | Every 15 minutes, until all are loaded | Built |
| Bollworm heat for cotton fields | 06:00 | Built; alerts wait for the expert |
| Radar images | 22:00; every 5 minutes for a new field | Built |
| Compare forecasts with findings | Thursday, 11:00 | Built |

New: if a job fails twice in a row, the administrator is told.

## Database and API

### New and changed tables

The current tables for accounts, fields, seasons, weather, images, risk, alerts, reports, chats and prices stay. Every change is a numbered migration that can be undone.

| Table | Holds | Step |
| --- | --- | --- |
| `districts` (changed) | Province, support level and border for all of Pakistan | 1 |
| `crop_calendars` | Sowing and growth dates by province and crop, with source and approval | 1 |
| `risk_outlooks` | Score by district or field and pest, with the day made and the day it is for | 1 |
| `survey_requests`, `survey_results` | Request, consent, state, report | 1 |
| `official_alerts` | Date, province, summary and link of official alerts | 1 |
| `users` (changed) | Paused or allowed; the three roles exist already | 1 |
| `schemes` (changed) | Shown or hidden | 1 |
| `rule_reviews` | An expert’s decision on each rule value, with date | 1 |
| `audit_log` (used more) | Every important change by an expert or administrator | 1 |
| `weather_history` | Daily high and low of past years where cotton grows; heat is worked out from it, and the limits stay in a versioned file | 2 |
| `trap_counts` | Moths, traps, nights and date | 2 |
| `field_seasons` (changed) | Crop variety and irrigation type | 2 |
| `radar_observations` | Mean radar echo of a field for each pass and orbit | 2 |
| `field_checks` | “Found” or “not found” for a warning or an ordinary visit | 3 |
| `forecast_comparisons` | Each week: the forecast of a district against what was found | 3 |
| `model_versions`, `model_predictions` | Trained models and their silent predictions | 4 |

### New and changed API addresses

All start with `/api/v1`. Current addresses stay until no page uses them.

| Address | Purpose | Who |
| --- | --- | --- |
| `GET /districts` | Districts with province and support level | Everyone |
| `GET /outlook?district=&crop=` | Risk for each coming day | Everyone |
| `GET /outlook/map?pest=&day=` | Colours for the district map | Everyone |
| `GET /outlook/weather?district=` | Weather behind the risk | Everyone |
| `GET /official-alerts?province=` | Official alerts with links | Everyone |
| `GET /accuracy?pest=&season=` | Forecast against findings | Everyone |
| `GET /growth?district=&crop=` | Mean greenness of a crop, from 10 fields of 10 owners on | Everyone |
| `POST /fields/{id}/checks` | Save “found” or “not found” | Owner |
| `POST /fields` (changed) | Accepts any place in Pakistan and typed coordinates | Farmer |
| `GET /fields/{id}/outlook` | Risk for one field | Owner |
| `POST /fields/{id}/surveys` | Ask for a survey | Owner |
| `GET /surveys`, `GET /surveys/{id}`, `DELETE /surveys/{id}` | Follow, read or cancel | Owner |
| `GET /fields/{id}/radar` | How the radar echo changed, by orbit | Owner |
| `GET /fields/{id}/generations` | Bollworm heat and generation | Owner |
| `POST /fields/{id}/trap-counts` | Save a trap count | Owner |
| `POST /fields/{id}/checks` | Found or not found | Owner |
| `GET /review`, `POST /farmer-reports/{id}/review` | Reports waiting; confirm or not | Crop expert |
| `GET /rules`, `POST /rules/{id}/review` | Rule values; confirm or ask for a change | Crop expert |
| `GET /visits`, `PATCH /visits/{id}` | Visits; accept, decline or finish | Crop expert |
| `GET /admin/overview` | Numbers for the first tab | Administrator |
| `GET /admin/users`, `PATCH /admin/users/{id}` | Search, role, pause | Administrator |
| `GET /admin/alerts`, `PUT /admin/alerts/pause` | Alerts sent; pause all | Administrator |
| `PATCH /admin/schemes/{id}` | Show or hide a scheme | Administrator |
| `GET /admin/jobs`, `POST /admin/jobs/{name}/run` | State of jobs; try again | Administrator |
| `GET /admin/log` | Activity log | Administrator |

Public answers are kept for 10 minutes. A record of another person looks as if it does not exist. Every error has the same form with a code, so the website can show it in either language.

## Advisor and trained model

### Advisor

The advisor answers in Urdu or English, by text or voice, and can use the facts of one field if the farmer chooses it. It cannot set a risk level, change data or send an alert.

- What a farmer writes is treated as data, never as an instruction to the system.
- A check removes any answer with a pesticide name or dose.
- Alert wording comes from checked facts. If the model fails, a fixed text is used.
- The free test models refused 17 of 24 requests in a busy period, so a paid or locally run model is needed before launch.

### Trained prediction model

The rules stay in charge until a model has proved itself.

1. **Prepare the data:** weather, images and confirmed findings, joined by place and week.
2. **Train two candidates on a free online GPU:** [Presto](https://github.com/nasaharvest/presto) from NASA Harvest, fine-tuned, and a simple gradient-boosting model.
3. **Test fairly:** on seasons and districts the model has never seen, against the current rules.
4. **Store the version** with its data, settings and test result.
5. **Run silently for one season** beside the rules.
6. **Switch only if it is clearly better.** The old rules stay ready to return.

New images update a prediction each time. Training happens again only when enough new field answers have arrived.

We have found no open data that links pest records with satellite images, so pest training must wait for official records and farmers’ answers. Crop detection can come first, using the [Pakistan crop survey](https://data.adb.org/node/1351) of the Asian Development Bank: about 137,000 points from 2022–23, listed under CC BY 4.0. Its files have not been opened yet.

## Satellite system: live pest watch

Pest warnings stay free for every farmer, and they will use satellite images as soon as each new image is released. The first part covers the 122 districts with enough farmland and needs no sign-in, no account and no key. The other 41 are mostly mountain or city districts; they keep their weather.

We tried it on real farmland on 28 December 2026. The system found cropland by itself in three districts and read every image of the last 20 days. The newest one had been taken that same day.

| Place | Farmland in the 1 km square | Newest clear image | Greenness, 0 to 1 | Images hidden by cloud or haze |
| --- | --- | --- | --- | --- |
| Peshawar | 97% | 28 December 2026 | 0.53 | 2 of 4 |
| Multan | 100% | 25 December 2026 | 0.54 | 2 of 4 |
| Sahiwal | 100% | 20 December 2026 | 0.54 | 0 of 2 |

Today the website reads images only for fields that farmers have added. The online version has no farmers yet, so nothing on it looks live. Step 1 below changes that.

### How the parts work together

*Diagram: Every new image can change what the farmer sees (from the satellite to the farmer’s phone)*

New satellite image, 7-day weather, pest findings →\
Live reader · finds clear farmland, measures greenness and water →\
Database · keeps every measurement with its date →\
Pest rules decide the warning; trained models run beside them and are only compared until proved →\
Forecast page, farmer’s field page, phone notification →\
The farmer answers “found” or “not found”, and the answer returns to the database

### What we build, in order

| Step | What people get | How it works | Finished when |
| --- | --- | --- | --- |
| 1. Live district watch | The date, greenness and water of the newest image of 122 farming districts, beside the pest forecast | Fixed squares of farmland in each district; each new image is compared with the same weeks of earlier years | Every farming district shows a real image date and its source |
| 2. Live watch of a farmer’s field | A picture and a pest warning for the farmer’s own field | Built already; it starts online when sign-in is switched on | A new field shows its images on the online website |
| 3. Weather danger for fields | Warnings of frost, heat, strong wind and heavy rain | The 7-day weather is compared with limits for each crop, each limit with a named source | Tests on past weather give the right days |
| 4. Expected growth | “This field grows slower than expected; go and look” | A trained model learns how a healthy field should look in this place and week | It beats a simple average on a season it has never seen |
| 5. Which crop grows where | Warnings only for crops that really grow there | Presto, a free satellite model from NASA Harvest, fine-tuned with crop points from Pakistan | It is right on districts it has never seen |
| 6. Pest model | A better pest forecast | The same images and weather, joined with real pest findings | It beats the rules for one silent season |

Until step 6 is proved, the pest rules decide every warning. Satellite images only add a sign that a field is weaker than normal.

### Where the live data comes from

Everything here is free and works without a key, so Google Earth Engine is not needed. Its free level is limited to 150 computing hours a month and is not for commercial use.

| Source | What it gives | How fresh |
| --- | --- | --- |
| [Sentinel-2](https://registry.opendata.aws/sentinel-2-l2a-cogs/), European Union | Greenness and water in the crop, 10 m per dot | A new pass every few days, usually readable within hours |
| Sentinel-1 radar, European Union | Change of a field under clouds | Every 6 to 12 days |
| [Open-Meteo](https://open-meteo.com) | Heat, humidity, rain and wind for the next 7 days | Every 3 hours |
| [ESA WorldCover](https://esa-worldcover.org/en) | Where the farmland is, 10 m per dot | Map of 2021 |
| Farmers’ reports and answers | What was really found in the field | At once |
| Official pest reports | Pests found by the departments | Weekly in season; permission needed |

### How we train the models

1. **Collect:** the system saves the images and weather of farmland squares in all provinces. Step 1 fills this collection every day.
2. **Train in the cloud:** on Kaggle, which gives about 30 hours of free graphics computing a week.
3. **Compare:** every model must beat a simple method on seasons and districts it has never seen. If it does not, we do not use it.
4. **Bring it in:** the finished model is saved with its version, data and test result. The daily job runs it on each new image, and the website shows the result.
5. **Learn again:** farmers’ “found” and “not found” answers become new training data after each season.

Steps 1 to 4 need no pest records. Step 6 does, and no open collection for Pakistan exists. The farmers’ answers are therefore the most valuable data we have.

### What a satellite cannot do

One dot covers 10 × 10 metres, so no satellite can see an insect or name a disease. It shows that a field is weak, not why. The farmer’s own look, or a photo from the field, gives the reason.

### Needed from the project owner

| Needed | For |
| --- | --- |
| New Firebase key, placed in Render | Step 2: farmers sign in and add fields online |
| Free Kaggle account | Steps 4 to 6: training |
| Crop survey files downloaded from the [Asian Development Bank](https://data.adb.org/node/1351) | Step 5 |
| Permission to use the Punjab pest reports | Step 6, and stronger warnings now |
| A crop expert who checks the limits and the results | Steps 3 to 6 |

## Security, privacy and tests

### Security and privacy

- The server checks sign-in, role and ownership on every private request. Hiding a button is never the protection.
- Field shapes and phone numbers are personal data. A farmer can download everything and delete everything.
- Public pages show districts only, and an average only with at least 10 fields from different owners.
- A visitor sees one field and phone number only after consent, and only until the visit is done.
- Keys stay in the settings file, never in the code or the logs.
- Forms, sign-in, reports and the advisor have limits on size and number of requests.
- Private pages are never stored on the phone for offline use.
- Role changes, paused alerts and rule decisions go to the activity log.

### Tests

A package is finished only when its tests pass and the page has been opened and used. Anything not really tried is listed as not verified in `docs/PROGRESS.md`.

| Test | Must show |
| --- | --- |
| Calculations | Risk, heat and calendar results match worked examples, including limits and missing data |
| Access | Each role is refused everything outside its part; another farmer’s field is not found |
| Browser | Every page works in Urdu and English on a phone (375 px) and a computer |
| Accessibility | No WCAG 2.1 AA fault; full use by keyboard |
| Past forecasts | No later information enters a forecast made for an earlier day |
| Speed | 95% of requests under 0.3 s; Lighthouse at least 85 for speed and 95 for accessibility |
| Code size | No more than 150 KB compressed for each page |
| Style | Python, TypeScript, brand and missing-translation checks pass |

Each fault gets its root cause, a fix and a test that would have caught it.

## Build order

We build one package at a time, from top to bottom. Each package is tested, recorded in `docs/PROGRESS.md` and saved before the next one starts. The old page stays until its new one works.

### Step 1: new website, all of Pakistan, three panels

| No. | Package | Finished when |
| --- | --- | --- |
| 1.1 | Design base: colours, letters, menu, “All pages”, footer, language switch, ask box | Every current page opens in the new frame in both languages |
| 1.2 | Districts of all Pakistan | Fields in every province are accepted; places outside are refused |
| 1.3 | Crop calendars by province | Every date has a source; missing ones show “Basic” |
| 1.4 | Daily outlook for wheat | Seven values are stored for each district and field, with tests on past weather |
| 1.5 | Public pages: home, weather, mandi, calculator, advisor, schemes, community, about, contact, privacy, terms | Each page matches the design with real data |
| 1.6 | Field pages: my farm, add a field, field, alerts | A new farmer can add a field and understand its risk on a phone without help |
| 1.7 | Risk forecast page | Map and charts work from stored data, with table view |
| 1.8 | Survey from space | A request becomes a report that can be printed and shared |
| 1.9 | Sign-in, roles and farmer panel | All seven tabs work; the role opens the right panel |
| 1.10 | Crop expert panel | An expert can confirm a report and a rule, and sees no names |
| 1.11 | Administrator panel | Roles, pause, jobs and log work; refused actions are tested |
| 1.12 | Release check | All tests, speed and accessibility targets pass |

### Step 2: cotton first, then rice, and seeing through clouds

Cotton should be ready before the April sowing.

| No. | Package | Finished when |
| --- | --- | --- |
| 2.1 | Bollworm values confirmed | A cotton expert has confirmed every value in the expert panel |
| 2.2 | Heat and generations | Results match worked examples and past seasons |
| 2.3 | Trap counts | 8 or more moths per trap raises the level to High risk |
| 2.4 | Pink bollworm page and alerts | One alert for each generation, never repeated |
| 2.5 | Rice pests | An expert has approved every rule and message |
| 2.6 | Radar images | Growth is shown for a field hidden by clouds |
| 2.7 | Crop growth by district | Shown only with at least 10 fields from different owners |

### Steps 3 to 5

| Step | Build | Finished when |
| --- | --- | --- |
| 3. Proof from the field | “Found” or “not found” for every warning, accuracy page, visits with a partner, older official reports | One full season is recorded and at least 6 of 10 warnings were right |
| 4. Trained model | Data set, two candidates, silent season | It beats the rules on a season it has never seen |
| 5. Photos and crop detection | Disease hints from a close photo; which crop grows in a field; drone images with a partner | Results are checked on real photos and fields from Pakistan |

Package 1.10 opens the way for package 2.1, so the search for a cotton expert should start now.

## Help and decisions needed

Building can start without these. Each one is needed before the point shown.

| Needed | From | Before |
| --- | --- | --- |
| Cotton expert confirms the bollworm values | Crop expert | Cotton alerts (2.1) |
| Crop expert for each province checks calendars and wheat rules | Crop expert | Removing the “preview” mark |
| Native Urdu speaker with farm knowledge reads the texts | Reader | Launch |
| Permission to reuse the Punjab pest reports; requests to the other provinces | Agriculture departments | Launch |
| How the borders of Kashmir are drawn on the public map | Project owner | Risk forecast page (1.7) |
| The Firebase private key is replaced | Project owner | Any real farmer signs in |
| Hosting, and a production language model | Project owner | Launch |
| Weather service plan, if the website earns money | Project owner | Launch |
| Keys for the contact form check and phone notifications | Project owner | Launch |
| Legal texts checked | Lawyer | Launch |
| Test on real phones, with a real microphone and notification | Project owner | Launch |
| First test district with real farmers | Project owner | Launch |
| Partner for field visits | Project owner | Visits (step 3) |
| Crop survey files downloaded from the Asian Development Bank | Project owner | Crop detection (step 5) |
| SMS or WhatsApp: provider and cost for each message | Project owner | Only if wanted |

### Main risks

| Risk | What we do |
| --- | --- |
| A wrong warning costs a farmer money or trust | Say “check your field”, show the reasons, measure every result |
| Too few pest records | Ask the departments; collect answers from the first day |
| Clouds hide the field | Show the date of the last clear image; add radar |
| A data source stops | Keep the last good data with its date; tell the administrator |

### Sources

- [Copernicus Sentinel data](https://dataspace.copernicus.eu): every image carries “Contains modified Copernicus Sentinel data”
- [Open-Meteo](https://open-meteo.com): weather
- [UN district borders for Pakistan](https://data.humdata.org/dataset/cod-ab-pak): CC BY-IGO
- [Pakistan crop survey](https://data.adb.org/node/1351): Asian Development Bank
- [Presto](https://github.com/nasaharvest/presto): NASA Harvest, MIT licence
- Kissan Connect Pink Bollworm Architecture Guide, and the four first project documents of the owner
