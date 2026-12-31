# Progress

**Status on 2026-12-28:** step 1 of [BUILD_DOCUMENT.md](BUILD_DOCUMENT.md) is built and ready for the
owner's review. Of steps 2 and 3, everything is built that needs no outside expert or partner. The work is on the branch `rebuild/step-1`.

| Package | Status |
| --- | --- |
| 1.1 Design base · 1.2 Districts · 1.3 Crop calendars · 1.4 Daily outlook | Done |
| 1.5 Public pages · 1.6 Field pages · 1.7 Forecast · 1.8 Survey from space | Done |
| 1.9 Farmer panel · 1.10 Expert panel · 1.11 Administrator panel | Done |
| 1.12 Release check | Done; speed and code size slightly miss two targets, see Checks |
| 2.1 Bollworm values confirmed | **Waits for a cotton expert.** No cotton alert is sent before |
| 2.2 Heat · 2.3 Trap counts · 2.4 Pink bollworm page and alerts | Built |
| 2.5 Rice pests | **Waits for an expert** |
| 2.6 Radar images | Built. It shows a direction of change, but misses slow growth, so the goal "growth is shown under clouds" is only partly met |
| 2.7 Crop growth by district | Built; empty until 10 owners have fields in one district |
| 3 "Found / not found", accuracy page | Built. Visits need a partner, older reports need permission |
| Live district watch by satellite | Built: on this PC 119 of 122 districts seen clearly at least once |
| 4 Trained model · 5 Crop detection | Not started; they need recorded seasons |

### Checks

| Check | Last result |
| --- | --- |
| Server tests | 765 passed on 2026-12-29. The 2 tests against live sources were not run; before, 1 of them passed |
| Website unit tests | 503 passed on 2026-12-29 |
| Browser tests: both languages, phone and desktop | 150 passed |
| Types, linters, brand spelling | Pass |
| Database | The development database was backed up and brought from version 0007 to 0019 |
| Jobs with live services | Weather for 162 places; outlook for 133 districts; past weather for the first 10 of 54 cotton places. No failures |
| Weak areas on real images | 12 test shapes near Sahiwal: cloudy days left out, the clear day of 15 December read |
| One field from drawing to both answers, with live images | A test shape near Sahiwal: 6 ordinary images and 11 radar passes read, no failures. Last clear image 15 December, last radar pass 28 December |
| Radar against real change | 184 squares of 150 m near Sahiwal: of 174 that stayed bare, 173 "steady"; of 7 that turned green, only 1 "rising" |
| Lighthouse, phone | Accessibility, best practices and SEO 100 on every page measured |
| Lighthouse speed (target 85) | With the processor setting for a PC of this speed (2x): alerts 89, weather 87, forecast 86, cotton 86, **home 83**, one run each. With the standard setting (4x), median of 3: home 79, cotton 75, forecast 63 |
| Code per page, compressed (target 150 KB) | Home 142–144 KB, accuracy 148–150 KB, **forecast 152–154 KB, cotton 152–155 KB**. The sign-in code, 31 KB, comes after the page and is not counted |

## NOT VERIFIED

- **Pest rules.** On two real weeks they were no better than the average rate. See
  [BACKTEST.md](BACKTEST.md). They stay a preview.
- **Bollworm values.** They match the worked example in the guide, but the guide names no sources.
- **Crop calendars.** Each has a source; no expert has checked them.
- **Accuracy page and crop growth with real answers.** Nothing has been recorded yet.
- **Radar:** the 1.5 dB limit is our own and was only compared with one area in one season. Renewing
  the access token during a long run was tested with made-up answers only.
- **Terms of the radar source** for a public service. See [DATA_SOURCES.md](DATA_SOURCES.md).
- **Official reports** are not fetched: no address is set until Punjab gives permission.
- **Free models at busy times:** in a trial, 17 of 24 requests were refused.
- **Voice** with a real microphone, and how well Urdu speech is understood.
- **iPhone, screen readers, and a notification on a real phone.**
- **Copernicus as a second image source**, real Turnstile keys, and paid advisor models: keys needed.
- **Continuous integration** for this branch: it runs only for a pull request or on `main`.
- **Sign-in on the free trial version.** It is off there until the Firebase key is replaced. The public
  pages were checked online on 2026-12-28: 17 pages, English at 1280 px and Urdu at 375 px, no errors.
- **Urdu texts**, among them 127 district names, have not been read by a native speaker with farm
  knowledge.

## Bugs found and root causes

| Bug | Cause |
| --- | --- |
| The mandi page went blank on reload | The cached copy lacked its status. It is now worked out on every read. |
| The advisor gave empty answers | Models spent the whole token limit on hidden reasoning. |
| The website shipped slow development code | `NODE_ENV=development` in the shared `.env` was obeyed by the build. |
| Good satellite downloads were cut off | A fixed time limit on a slow connection. Now only stalled downloads stop. |
| Every satellite result was thrown away | The check "is the field unchanged?" compared bytes instead of shapes. |
| Satellite pictures were too bright | No brightness correction. |
| After deleting a field, "Page not found" appeared | The page asked for the deleted field again before it could go back to the list. |
| The field page scrolled sideways | A hidden file input took the width of normal form fields. |
| The menu broke into two lines at 1280 px | One more entry than there was room for; the names are shorter now. |
| Under load, answers took 1–6 seconds | Too few database connections were kept open. |
| Strange characters in a request gave a server error | The database refused them. They now get a clear "not valid" answer. |
| Browser tests did not start on Windows from a clean state | `cmd` does not accept `../` in front of a program. |
| A cloud looked like a lost crop | The cloud map called thick white cloud "bare soil". Pixels too bright for soil now count as cloud. |
| White words on a pale button after a tap | The colour for "pointer above" was stronger than the colour for "chosen". |
| A warning without any finding nearby | The limit "Watch" was missing for good weather plus a weak field. It is now in `assess_risk`. |
| The forecast page jumped and was slow | No room was kept for the map, answers were not compressed, and hidden tables were built at once. |
| The radar table made the field page scroll sideways on a phone | A grid column grew with the table inside it. The browser test now opens the table. |
| A tab was too narrow for a finger | The shortest Urdu word was 43 px wide. |

Picture brightness, the menu, the download limit and the production build were checked by eye or by
measuring; they have no regression test.

## Decisions

See [DECISIONS.md](DECISIONS.md).

## Osama's review, 2026-12-28

| No. | Reported | State |
| --- | --- | --- |
| 1 | "Use my location" on the weather page does not work | Changed: two tries, a separate message for each cause, typed coordinates as a way out. Which cause Osama met is not known |
| 2 | Sign-up asks only for email and password; it should also ask for the farm: place, coordinates, size | Done: a second step with name, district, phone, village, land, crop and place |
| 3 | A password of 8 characters was not accepted | The form accepts 8. Online the button is off, because sign-in has no keys there. A refusal by Firebase now names the missing rule |
| 4 | Sign in with Google, X and others | Built. Each service must be switched on in Firebase ([steps](FIREBASE_SETUP.md#sign-in-with-google-and-others)) |
| 5 | No alert system to be seen | Done: `/alerts` shows every visitor the pest risk of a district, without an account |
| 6 | The risk forecast does not work well | Done: the answer for the own district first, seven day buttons, opens on the pest that matters there |
| 7 | A photo of the field that the AI looks at | Built: `/photo`. No real model has answered yet: the free ones were busy, the paid one needs credit |
| 8 | All features online: satellite, radar, alerts, mandi rates | All jobs run in the trial version. Farmers' fields wait for sign-in |
| 9 | Mandi rates must be correct and official | Done on 2026-12-31: 906 prices of that day from AMIS Punjab on the live site (DECISIONS 91). Open: permission to reuse them, and the other provinces |
| 10 | Satellite plan and live data | Plan in [BUILD_DOCUMENT.md](BUILD_DOCUMENT.md). Its step 1, the live district watch, is built and reads real images |
| 11 | The Urdu font | Done: Jameel Noori Nastaleeq everywhere — from the reader's device when installed, otherwise the complete font (~7.5 MB compressed) sent with the site; Noto Nastaliq Urdu as a last-resort fallback; larger, with more room between lines (DECISIONS 89) |

NOT VERIFIED from this round: a real registration or Google sign-in with the new form, a photo answered
by a real model, a real position on a phone, and the speed of the live watch on the free host. With
two readers it used at most 261 MB of memory on the PC (limit of the host: 512 MB).

**Online check, 2026-12-28, 21:40 (Pakistan):** the new version is online. 20 addresses, English at
1280 px and Urdu at 375 px, opened without errors. Weather, pest risk and satellite pictures are there.
The first satellite run saw 52 of 122 districts but was not recorded as finished. One possible cause
is corrected and tested: a lost database connection made the whole run count as failed. A second
one, too little memory, is made less likely, but that part works only on Linux and was not tested
here. Which of them it was is NOT VERIFIED.

**Sign-in online, 2026-12-28, 22:45 (Pakistan):** switched on in Render. A throwaway account on the
live site was registered with an 8-character-plus password, saved its farm details, opened the photo
page, downloaded its data, deleted itself and could not sign in afterwards. Google and other services
are not switched on yet. The Firebase key is still the one that was shown on 2026-12-27.

**Full live check, 2026-12-29 (Pakistan):** all 40 page addresses load with no errors and no sideways
scroll, English on desktop and Urdu on a phone. A throwaway account registered, saved a field, opened
its health/radar/risk/outlook, asked for a survey, saw every farmer panel tab, and deleted itself.
The district watch now **finishes** online (`checkedAt` set, 118 districts seen): the lost-connection
fix works. The mandi list was empty then; it has prices since 2026-12-31.

**Advisor and photo check, 2026-12-30:** now run free OpenRouter model chains in production, with
automatic fallback (DECISIONS 90). Live-verified with a throwaway account: the advisor answered a
real question, and the photo check returned a real result (201) after a free three-model chain was
added — live testing first found the original two free photo models (Gemma, Nemotron) both briefly
down at once (upstream rate limit and a safety-screening outage); a third, Particle 1, fixed it.

**Open: fresh weather online.** Open-Meteo refuses every request from Render (429), even one place at a
time, while the same request works from another network. Probably the free host's shared address is
over the limit. Waiting and trying again does not solve it. The site shows the last stored forecast,
labelled as old.

**Open: the free host sleeps** when nobody visits, and no job runs meanwhile. On 2026-12-29 the first
visit took 64 seconds.

**Open: a deleted account can come back empty.** A request with a sign-in that is still valid (up to an
hour) creates a new, empty account row with the email address.

## Blocked: needs Osama

1. **Replace the Firebase private key.** It was shown in an assistant session on 2026-12-27. It must
   happen before real farmers sign in. [Steps](FIREBASE_SETUP.md#replacing-the-private-key)
2. **A cotton expert** for the eight bollworm values, before the April sowing.
3. **A crop expert for each province**, for the rules, the calendars and the reports.
4. **The map:** follow the official map of the Survey of Pakistan? Today it uses the UN file, which
   marks Azad Kashmir and Gilgit-Baltistan differently.
5. **A native Urdu reader** with farm knowledge.
6. **Permission** to reuse the reports of Punjab's Pest Warning wing, and prices from AMIS.
7. **A partner** who can visit fields.
8. **Production:** hosting, a model for the advisor, a weather plan if the site becomes commercial.
9. ~~OpenRouter credit~~ Resolved on 2026-12-30: the advisor and photo check now run on free
   OpenRouter model chains in production too (DECISIONS 90), so no paid balance is needed.
10. **Keys:** Turnstile, notifications (VAPID), Copernicus.
11. **Legal review** of the privacy and terms pages, and a licence for the code.
12. **Phone tests** on Android and iPhone, the first test district, and Node 24 on this PC.

## Next

1. The owner's review of the website, which is online as a free trial version.
2. Sign-in online: see "Free trial version online" in [RUNBOOK.md](RUNBOOK.md).
3. The rest of steps 2 and 3, as experts and partners are found.
