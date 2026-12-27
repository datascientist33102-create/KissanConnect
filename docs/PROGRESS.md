# Progress

**Next:** package 1.1 of [BUILD_DOCUMENT.md](BUILD_DOCUMENT.md), the design base. The status below is the first version.

Status on 2026-12-27. All milestones, M0–M10, are built.
Some points still need a person, a key or a real phone: see the lists below.
The work was merged into `main` on GitHub on 2026-12-27.

| Milestone | Status |
| --- | --- |
| M0 Hardening and tools | Done |
| M1 Database, accounts · M2 New website in Urdu and English | Done |
| M3 Mandi rates · M4 Weather | Done; mandi never tried with the live source |
| M5 Advisor and schemes | Done |
| M6 Fields on a map | Done |
| M7 Crop condition from satellite images | Done |
| M8 Pest risk and alerts | Done; the rules are a preview |
| M9 Alert wording and notifications | Done; not tried on a real phone |
| M10 Installable app and final hardening | Done; two speed targets missed, see Checks |
| Extra: speaking to the advisor | Done; not tried with a real microphone |
| Extra: free OpenRouter models everywhere in development | Done, for development only |

## Done

- **Accounts:** sign-in with Firebase, profile, export of all data, full deletion.
- **Website:** every page in both languages and both directions, built for phones first.
- **Weather and mandi:** seven-day forecast for 36 districts or the farmer's place; price history.
- **Advisor:** remembers the conversation, saved chats, daily limits, a check that blocks pesticide
  names and doses, optional facts about a field. Six official schemes.
- **Fields:** draw, walk around with GPS, or edit; seasons and past seasons.
- **Crop condition:** greenness against own past seasons and nearby fields, dated pictures.
- **Pests:** daily risk for yellow rust and aphid in wheat, eight kinds of alert, district map,
  farmers' reports with photo, a review page for experts, a reader for official PDFs, a backtest.
- **Alert wording:** a model may rephrase alerts from checked facts; a fixed text always exists.
- **Notifications:** web push, with a switch on the alerts page. They stop at sign-out.
- **Speaking to the advisor:** one large button to ask by voice in Urdu or English, a moment to
  cancel before the question is sent, and answers read aloud.
- **Free models:** the advisor and the alert wording use free OpenRouter models in development.
- **Installable app:** opens without a connection and shows saved public information with its date.
  Private pages are never saved on the phone.
- **Protection:** request size and rate limits, strict browser security headers.

### Checks

| Check | Last result |
| --- | --- |
| Backend tests | 339 passed |
| Website unit tests | 51 passed |
| Browser tests, both languages, phone and desktop | 90 passed |
| Load | 50 people at once, 94 requests per second, no errors, 95% answered within 56 ms. The live forecast was left out. |
| Known vulnerabilities | None in the website's production packages; 4 moderate ones in build tools. Python: one in Pillow, in functions we do not use, with no fix yet. |
| Lighthouse, phone, median of 3 | Accessibility, best practices and SEO 100. Speed: alerts 85, **home 80 (target 85)**. Measured on a slow PC. |
| JavaScript per page | **About 188 KB compressed (target 150 KB)**. 31 KB of it is sign-in code. |
| Advisor with a free model, live | One Urdu and one English question answered well in 12–15 seconds |
| Alert wording with a free model, live | One Urdu and one English text passed our checks |
| Python types and linters, TypeScript, ESLint, brand | Pass |
| Satellite images, live | 37 real scenes near Sahiwal: 27 clear, 10 cloudy |
| Official reports | 3 real PDFs read, 36 districts each, totals match |
| Backup and restore | A restored copy had the same rows in all 22 tables |
| `scripts/dev.ps1` | Starts all parts and stops them with Ctrl+C |

## NOT VERIFIED

- **Pest rules.** On three real weeks they were no better than the average rate. See
  [BACKTEST.md](BACKTEST.md).
- **Live mandi prices:** AMIS could not be reached.
- **Free models at busy times:** in a trial, 17 of 24 requests were refused because the free service
  was busy. The advisor then tries the next model, and alerts use the fixed text.
- **Voice:** real microphones, how well Urdu speech is understood, and Urdu reading voices. Tests use
  stand-ins. Many computers have no Urdu voice; the page then says so.
- **iPhone, and screen readers** together with answers read aloud.
- **A notification on a real phone.**
- **The daily risk run with live weather.** Tests use fixed weather.
- **Copernicus fallback:** the catalogue answered; reading images needs keys.
- **Real Turnstile keys**, and paid advisor models.
- **Continuous integration:** the workflow is new; it runs for the first time with the merge into `main`.
- **Urdu texts** have not been read by a native speaker with farm knowledge.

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

Picture brightness, the menu, the download limit and the production build were checked by eye or by
measuring; they have no regression test.

## Decisions

See [DECISIONS.md](DECISIONS.md).

## Blocked: needs Osama

1. **Replace the Firebase private key.** It was shown in an assistant session on 2026-12-27.
   Osama chose to do this later. It must happen before real farmers sign in.
   [Steps](FIREBASE_SETUP.md#replacing-the-private-key)
2. **Pest rules:** an entomologist or plant pathologist from Punjab has to check them.
3. **AMIS:** a saved copy of the real page, and permission to reuse the prices.
4. **Pest Warning wing:** permission to reuse the weekly reports, and older reports for a fair test.
5. **Provider credit**, or a choice of models for production. Free models are for development only.
6. **Weather:** a paid plan or another provider if the site becomes commercial.
7. **Urdu:** a native speaker to read the texts and the list of blocked pesticide names.
8. **Legal review** of the privacy and terms pages.
9. **Keys:** Turnstile for guests in production; Copernicus as an optional second image source.
10. **Node 24** on the development PC (22.15 is installed).

## Next

1. Look at the first run of the checks on GitHub and fix what differs there.
2. Try voice and notifications on a real Android phone and an iPhone.
3. Make the start page lighter to reach the speed targets.
4. Later: a model that runs on our own server instead of the free ones.
