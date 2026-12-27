/* The wording of the current website, English and Urdu. */
window.WORDS={
"en": {
"common": {
"brand": "Kissan Connect",
"skip": "Skip to content",
"loading": "Loading",
"retry": "Try again",
"reload": "Reload the page",
"nav": {
"label": "Main",
"open": "Open menu",
"close": "Close menu",
"weather": "Weather",
"mandi": "Mandi",
"calculator": "Calculator",
"advisor": "Advisor",
"about": "About",
"account": "Account",
"signIn": "Sign in",
"schemes": "Schemes",
"myFarm": "My farm",
"alerts": "Alerts",
"unread": "new"
},
"footer": {
"label": "More pages",
"note": "Prices and forecasts change. Check the source and date before you decide."
},
"titles": {
"home": "Farm tools for Punjab",
"weather": "Weather",
"mandi": "Mandi rates",
"calculator": "Profit calculator",
"advisor": "Farm advisor",
"signIn": "Sign in",
"account": "My account",
"about": "About",
"contact": "Contact",
"privacy": "Privacy",
"terms": "Terms",
"notFound": "Page not found",
"schemes": "Government schemes",
"community": "Community",
"myFarm": "My farm",
"fieldNew": "Add a field",
"fieldEdit": "Edit field",
"fieldDetail": "Field",
"alerts": "Pest alerts",
"review": "Report review"
},
"notFound": {
"title": "There is nothing planted here",
"body": "This page does not exist or has moved.",
"home": "Go to the home page"
},
"errors": {
"unknown": "Something went wrong. Please try again.",
"page": "This page could not be shown.",
"network": "No connection to the server. Check your internet and try again.",
"unauthenticated": "Your sign-in has expired. Please sign in again.",
"auth_unavailable": "Sign-in is not available right now.",
"rate_limited": "Too many requests. Please wait a little.",
"invalid_request": "Some of the information is not valid. Please check it.",
"database_unavailable": "This feature is not available right now.",
"storage_unavailable": "This feature is not available right now.",
"weather_unavailable": "The weather service is not answering. Please try again soon.",
"advisor_unavailable": "The advisor could not answer. Your question was not counted.",
"daily_limit_reached": "You have used today's questions. Come back tomorrow.",
"sign_in_required": "Please sign in to ask the advisor.",
"captcha_required": "Please complete the human check first.",
"captcha_failed": "The human check expired. Please try again.",
"captcha_unavailable": "The human check is not available. Please try again.",
"recent_sign_in_required": "Please enter your password again.",
"deletion_incomplete": "Your account could not be fully deleted. Please try again.",
"not_found": "This was not found. It may have been removed.",
"field_shape": "The outline is not a closed shape. Its lines must not cross.",
"field_too_small": "The field is too small. It must be at least half an acre.",
"field_too_large": "The field is too large. The limit is 200 hectares (494 acres).",
"field_outside_region": "The field must be inside Punjab, Pakistan.",
"too_many_fields": "You have saved the maximum of 20 fields.",
"too_many_seasons": "You have saved the maximum number of seasons.",
"season_overlap": "These dates overlap another season of this field.",
"bad_photo": "Please choose a JPEG, PNG or WebP photo.",
"too_large": "This is too large to send. Please choose a smaller photo.",
"too_many_devices": "Notifications are already on for ten devices. Sign out on one of them first."
},
"crops": {
"wheat": "Wheat",
"cotton": "Cotton",
"rice": "Rice",
"maize": "Maize",
"sugarcane": "Sugarcane",
"potato": "Potato",
"other": "Other crop"
},
"levels": {
"info": "Notice",
"low": "Low",
"watch": "Watch",
"warning": "Warning",
"alert": "High risk"
},
"offline": {
"title": "You are offline.",
"saved": "This is a saved copy from {{time}}."
},
"update": {
"title": "A new version is ready.",
"action": "Update now"
}
},
"weather": {
"title": "Weather",
"intro": "The next seven days for your district or your location.",
"district": "District",
"useLocation": "Use my location",
"locating": "Finding you",
"myLocation": "Your location",
"locationHint": "Your position is rounded to about 11 km before it is sent.",
"locationFailed": "Your location is not available. Choose a district instead.",
"outside": "We only cover Pakistan for now. Choose a district instead.",
"stale": "The weather service is not answering. This is the last forecast we received.",
"today": "Today",
"rainChance": "Rain chance",
"rainAmount": "Rain",
"wind": "Wind",
"mm": "{{value}} mm",
"kmh": "{{value}} km/h",
"high": "High",
"low": "Low",
"hintsTitle": "What this means for field work",
"hints": {
"frost": "{{day}}: night temperature near {{value}}°C. Frost is possible. Check young crops.",
"heat": "{{day}}: up to {{value}}°C. Crops may need water sooner. Rest in the shade at midday.",
"rain": "{{day}}: about {{value}} mm of rain is forecast. Check drainage and think about delaying irrigation.",
"wind": "{{day}}: wind up to {{value}} km/h. Tall crops may lodge after irrigation.",
"dry": "No meaningful rain is forecast this week. Plan irrigation from your soil."
},
"source": "Source: <a>{{name}}</a> (CC BY 4.0), updated {{time}}. A forecast is an estimate.",
"sky": {
"clear": "Clear",
"cloud": "Cloudy",
"fog": "Fog",
"rain": "Rain",
"storm": "Thunderstorm",
"snow": "Snow",
"unknown": "Not reported"
}
},
"advisor": {
"title": "Farm advisor",
"intro": "Ask about your crop in Urdu or English. Say which crop, where, and what you can see.",
"guestNote": "You can ask without an account. <a>Sign in</a> to keep your chats.",
"emptyTitle": "What did you notice in the field?",
"emptyBody": "Do not share passwords or bank details.",
"suggest": {
"rust": "How do I check wheat for yellow rust?",
"water": "What decides when wheat needs water?",
"scout": "How do I scout a field for pests?"
},
"you": "You",
"advisor": "Advisor",
"thinking": "Preparing an answer",
"question": "Your question",
"send": "Send",
"disclaimer": "AI can be wrong. Check important advice with your local agriculture extension officer.",
"open": "Ask the advisor",
"close": "Close the advisor",
"fullPage": "Open full page",
"signInRequired": "<a>Sign in</a> to ask the advisor a question.",
"checkFailed": "The human check could not load. Reload the page or <a>sign in</a>.",
"chats": "Saved chats",
"newChat": "New chat",
"noChats": "Your chats will appear here.",
"deleteChat": "Delete the chat: {{title}}",
"untitled": "Chat",
"about": "Ask about",
"general": "No particular field",
"aboutHint": "Sends the crop, size, district and crop age. The field's name and exact place are not sent.",
"voice": {
"speak": "Speak your question",
"finish": "Stop and send",
"cancel": "Cancel",
"listening": "Listening. Speak now.",
"sending": "Sending your question soon. Press Cancel to stop it.",
"waiting": "First finish the check above. Then your question is sent.",
"listen": "Listen",
"stopReading": "Stop",
"privacy": "Your browser may send your voice to its maker (Google, Microsoft or Apple) to turn it into text. We do not keep your voice.",
"noVoice": {
"en": "This phone or computer has no English voice, so it cannot read this answer aloud.",
"ur": "This phone or computer has no Urdu voice, so it cannot read this answer aloud."
},
"errors": {
"denied": "The microphone is blocked. Allow it for this website in your browser settings, then try again.",
"silent": "No voice was heard. Press the button and speak close to the phone.",
"microphone": "No microphone was found. Connect one, or type your question.",
"network": "Your voice could not be turned into text. Check the internet, or type your question.",
"language": "This browser cannot understand speech in this language. Try Chrome, or type your question.",
"failed": "Listening stopped. Press the button to try again."
}
}
},
"contact": {
"title": "Contact us",
"intro": "Tell us what is wrong, missing or useful.",
"name": "Name",
"email": "Email",
"message": "Message",
"messageHint": "At least 10 characters. Do not include passwords.",
"send": "Send message",
"sent": "Message received. Thank you.",
"emailInstead": "You can also write to <a>{{email}}</a>.",
"urgent": "For an urgent crop problem, contact your local agriculture extension office. We cannot give emergency advice."
},
"about": {
"title": "About Kissan Connect",
"intro": "A set of farm tools for Punjab that says plainly what it knows and what it does not.",
"now": {
"title": "What works today",
"body": "Weather for every district, a profit calculator, and a farm advisor in Urdu and English. Mandi prices appear when the official source is reachable."
},
"next": {
"title": "What we are building",
"body": "Crop health for your own field from Sentinel-2 satellite images, and early warnings for wheat rust and aphids. These are not ready yet."
},
"limits": {
"title": "What we will not do",
"body": "We do not diagnose a disease for certain, name pesticides or doses, or promise a yield or a price."
},
"sources": {
"title": "Where the data comes from",
"weather": "Weather: Open-Meteo (CC BY 4.0)",
"mandi": "Mandi prices: AMIS, Punjab Agriculture Department",
"ai": "Advisor: approved AI models through OpenRouter and Anthropic"
}
},
"legal": {
"draft": "Draft, pending legal review.",
"privacy": {
"title": "Privacy",
"intro": "What we store, why, and how to remove it.",
"account": {
"title": "Your account",
"body": "Google Firebase handles your email and password. We store your email, language and any details you add to your profile. The profile is optional."
},
"advisor": {
"title": "Advisor questions",
"body": "Your question and the recent chat go to an approved AI model through OpenRouter, or to Anthropic as a backup. These companies are outside Pakistan. Guest chats are deleted from our server after about a day. If you sign in, chats are saved until you delete them or your account. Do not write passwords or bank details."
},
"location": {
"title": "Location",
"body": "Weather uses your location only when you press the button. It is rounded to about 11 km first and is not linked to your account."
},
"abuse": {
"title": "Preventing misuse",
"body": "We count guest questions by network address and store that address only as a scrambled code for one day. Cloudflare Turnstile may check that a guest is human. There is no advertising or analytics."
},
"rights": {
"title": "Your choices",
"body": "You can download or delete your data from the account page. Messages sent through the contact form are kept so that we can reply."
},
"fields": {
"title": "Your fields",
"body": "If you save a field we store its outline, crop, dates, notes and small satellite pictures of it. If you send a pest report we store your words and photo, without the position hidden in the photo; a reviewer sees them with the district but not your name. Only you can see your fields. Public maps show whole districts. When you ask the advisor about a field we send only its crop, size, district and crop age."
},
"voice": {
"title": "Your voice",
"body": "If you speak your question, your browser turns your voice into text. Some browsers send the sound to their maker, such as Google, Microsoft or Apple, to do this. We never receive or store the sound. The text is handled like a typed question. Some reading voices may also send the answer to the browser's maker."
}
},
"terms": {
"title": "Terms of use",
"intro": "How to use this information safely.",
"advice": {
"title": "Advice only",
"body": "Forecasts, prices, estimates and AI answers can be wrong, late or missing. They do not replace your own inspection or an agriculture extension officer."
},
"pesticide": {
"title": "Pesticides and fertilizer",
"body": "Never treat a crop because of an AI answer alone. Follow the product label and your extension officer."
},
"noPromise": {
"title": "No guarantee",
"body": "We do not promise a yield, a price, an income or that the service is always available."
},
"account": {
"title": "Your account",
"body": "Keep your password private. Do not try to break, overload or misuse the service."
}
}
},
"farm": {
"title": "My farm",
"intro": "Your saved fields. Only you can see them.",
"add": "Add a field",
"emptyTitle": "No fields yet",
"emptyBody": "Mark a field on the map to follow its crop.",
"acres": "{{value}} acres",
"day": "Day {{count}} after sowing",
"notSown": "No sowing date",
"form": {
"newTitle": "Add a field",
"editTitle": "Edit field",
"intro": "Mark the corners in order around the field. You can do it on the map or by walking.",
"name": "Field name",
"nameHint": "For example: North plot",
"crop": "Crop",
"sowing": "Sowing date",
"sowingHint": "Leave empty if you do not know it.",
"notes": "Notes",
"save": "Save field",
"cancel": "Cancel",
"needCorners": "Mark at least three corners on the map.",
"private": "The outline is private. You can delete it at any time."
},
"map": {
"draw": "Map for marking the field. Tap to add a corner; drag a corner to move it.",
"view": "Map of your fields",
"satellite": "Satellite",
"streets": "Roads",
"satelliteNote": "The satellite background is from 2016. Use it to find the place, not to judge the crop.",
"center": "Corner at map centre",
"walk": "Corner where I stand",
"undo": "Remove last corner",
"clear": "Start again",
"corner": "Corner {{number}}",
"corners_one": "{{count}} corner",
"corners_other": "{{count}} corners",
"area": "About {{value}} acres",
"locating": "Finding your position",
"noLocation": "Your position is not available. Tap the map instead.",
"accuracy": "Corner added. The phone's error here is about {{value}} metres.",
"poor": "Your position is off by about {{value}} metres, which is too much. Wait for a better signal.",
"failed": "The map could not load. Check your internet.",
"ctrl": "Hold Ctrl and scroll to zoom",
"touch": "Use two fingers to move the map"
},
"detail": {
"back": "All fields",
"edit": "Edit",
"delete": "Delete field",
"confirmDelete": "Delete “{{name}}” with its history? This cannot be undone.",
"keep": "Keep it",
"season": "This season",
"history": "Earlier seasons",
"newSeason": "Start a new season",
"newSeasonHint": "The current season moves to your history.",
"start": "Start season",
"estimate": "Saved estimate",
"openCalculator": "Open the calculator",
"noEstimate": "No profit estimate saved for this season.",
"sownOn": "Sown on {{date}}",
"ended": "Ended on {{date}}",
"district": "District",
"area": "Area",
"notes": "Notes",
"ask": "Ask the advisor",
"addPast": "Add an earlier season",
"addPastHint": "With last year's dates for the same crop, we can tell what is normal for this field.",
"harvested": "Harvest date",
"savePast": "Save season",
"pastSaved": "Season saved. Its images are fetched in the background."
},
"health": {
"title": "Crop condition from space",
"waiting": "We are fetching satellite images of this field. The first ones usually take a few minutes; you can leave this page.",
"noImages": "No satellite image has been taken of this field since sowing. They arrive about every five days.",
"badge": {
"good": "Good",
"watch": "Watch",
"stress": "Possible stress",
"unknown": "Not enough to judge"
},
"reason": {
"within_normal": "The crop is as green as is normal for it.",
"below_normal": "The crop is less green than is normal for it.",
"far_below_normal": "Two clear images in a row show the crop far less green than normal.",
"falling": "Greenness has fallen quickly in the last ten days.",
"no_recent_image": "Clouds or fog have hidden the field for more than two weeks.",
"no_comparison": "There is nothing to compare with yet. Add last year's season below “Earlier seasons” so we can."
},
"percent": "Greenness is {{value}}% below normal.",
"scout": "Walk through the field and look closely at the plants. The cause may be water, nutrients, pests, disease or harvest.",
"last": "Last clear image: {{date}}",
"chart": "Greenness this season",
"chartHelp": "NDVI goes from 0 for bare soil to about 0.9 for a dense, healthy crop.",
"chartLabel": "Greenness from {{count}} clear images: {{first}} on {{from}}, {{last}} on {{to}}. The table below has every value.",
"key": {
"image": "Clear satellite image",
"normal": "Normal range for this field"
},
"pictures": "Before and now",
"compare": "Compare with",
"cloud": "{{value}}% cloud in the whole scene",
"alt": {
"rgb": "The field and its surroundings in natural colour on {{date}}",
"ndvi": "Greenness map of the field on {{date}}"
},
"pictureLoading": "Loading picture",
"pictureFailed": "This picture could not load.",
"bare": "Bare",
"dense": "Dense green",
"table": "All images as a table",
"column": {
"date": "Date",
"clear": "Field visible",
"ndvi": "Greenness (NDVI)",
"ndre": "Leaf colour (NDRE)",
"ndmi": "Leaf water (NDMI)"
},
"limits": "One pixel is 10 metres wide, so satellites show stress but never its cause."
}
},
"alerts": {
"title": "Pest and disease alerts",
"intro": "Where the weather and reports suggest looking at your wheat more closely.",
"mine": "Your alerts",
"signedOut": "Save your field to get alerts for it.",
"signIn": "Sign in",
"emptyTitle": "No alerts for your fields",
"emptyBody": "Fields are checked every morning. Alerts appear here when something needs a look.",
"toFarm": "Go to my farm",
"fieldAlerts": "Recent alerts for this field",
"preview": "Preview: these risk rules have not yet been checked by plant experts in Punjab. Use them as a reason to look, not to treat.",
"feedback": {
"label": "Was this alert right?",
"helpful": "Helpful",
"not_accurate": "Not accurate",
"found_pest": "I found it",
"thanks": "Thank you. Your answer helps improve the alerts."
},
"map": {
"title": "Risk by district",
"choose": "Pest or disease",
"empty": "The first map appears after the next morning check.",
"label": "Map of Punjab districts coloured by the risk of {{pest}}. The list and table below hold the same information.",
"district": "District",
"risk": "Risk",
"goodDays": "Suitable days",
"weather": "The weather suits it on {{days}} of {{total}} days in the past and coming week.",
"reports_one": "{{count}} report from the area is included.",
"reports_other": "{{count}} reports from the area are included.",
"noReports": "No recent checked reports from this area.",
"table": "All districts as a table",
"how": "Worked out on {{date}} for wheat sown in mid-November, with the weather at the district headquarters. Weather data:"
},
"risk": {
"title": "Pest and disease risk",
"notCovered": "Risk estimates cover wheat only for now.",
"needsSowing": "Add the sowing date to see the risk for this field.",
"waiting": "The first estimate appears within a few minutes. If it does not, weather data may be missing.",
"wrongStage": "The crop is not at an age when this is a concern.",
"day": "Estimate of {{date}}"
},
"report": {
"title": "Report what you see",
"intro": "An expert checks every report. Others only learn that there was a report within 10 km, never who sent it.",
"symptoms": "What do you see?",
"symptomsHint": "For example: yellow stripes on the lower leaves near the canal.",
"photo": "Photo (optional)",
"photoHint": "Take it close to the leaf. The position stored in the photo is removed.",
"choosePhoto": "Choose a photo",
"noPhoto": "No photo chosen",
"send": "Send report",
"sent": "Report sent. You can see its status below.",
"yours": "Your reports for this field",
"delete": "Delete",
"status": {
"pending": "Waiting for review",
"approved": "Confirmed",
"rejected": "Not confirmed"
}
},
"byModel": "Worded by AI from the measured facts.",
"push": {
"off": "Get a notification on this phone when a field needs a look. None are sent between 9 pm and 6 am.",
"on": "Notifications are on for this phone.",
"blocked": "Notifications are blocked. Allow them for this site in your browser settings.",
"unsupported": "This browser cannot show notifications here. On an iPhone, first add this site to the home screen.",
"start": "Turn on notifications",
"stop": "Turn off"
}
},
"calculator": {
"title": "Profit calculator",
"intro": "Enter your own numbers. This is arithmetic, not a price forecast.",
"crop": "Your crop",
"acres": "Land (acres)",
"unit": "Unit you sell in",
"units": {
"maund": "Maund (40 kg)",
"kg": "Kilogram"
},
"yield": "Yield per acre",
"price": "Price per unit (Rs)",
"costs": "Costs per acre (Rs)",
"cost": {
"seed": "Seed",
"fertilizer": "Fertilizer",
"labor": "Labour",
"water": "Water",
"transport": "Transport",
"other": "Other"
},
"profit": "Estimated profit",
"loss": "Estimated loss",
"waiting": "Enter land, yield and price to see the result.",
"revenue": "Income from the crop",
"expenses": "Total cost",
"costPerAcre": "Cost per acre",
"breakEven": "Price needed to cover costs",
"share": "Share",
"copied": "Copied. You can paste it in a message.",
"print": "Print",
"shareText": "Farm estimate for {{acres}} acres: {{label}} {{amount}}. Based on numbers I entered.",
"saveTo": "Save to a field",
"choose": "Choose a field",
"save": "Save",
"saved": "Saved to this field's current season."
},
"mandi": {
"title": "Mandi rates",
"intro": "Published market prices. Compare rows only when the unit is the same.",
"search": "Crop or market",
"searchHint": "For example wheat or Okara",
"market": "Market",
"all": "All markets",
"sort": "Order",
"sortMarket": "Market name",
"sortHigh": "Highest price first",
"sortLow": "Lowest price first",
"crop": "Crop",
"price": "Price",
"unit": "Unit",
"date": "Reported",
"trend": "Trend",
"showTrend": "Show price trend for {{crop}} in {{market}}",
"emptyTitle": "No prices to show right now",
"emptyBody": "We have not received prices from the source. We do not show sample prices.",
"noMatch": "No price matches your search.",
"stale": "These prices are more than two days old. Check with the mandi before you sell.",
"count": "{{count}} prices",
"trendTitle": "{{crop}}, {{market}}",
"trendIntro": "Last 90 days, {{unit}}",
"trendShort": "A trend needs prices from at least two dates.",
"trendLabel": "Price moved from {{first}} on {{from}} to {{last}} on {{to}}.",
"close": "Close",
"more": "Show more",
"source": "Source: <a>AMIS Punjab</a>. Collected {{time}}.",
"sourceNever": "Source: <a>AMIS Punjab</a>."
},
"schemes": {
"title": "Government schemes",
"intro": "Support listed on official pages of the Punjab government. We do not run these schemes.",
"check": "Dates and conditions change. Confirm on the official page or at your agriculture extension office before you apply or pay anyone.",
"source": "Official page",
"verified": "We checked this against the official page on {{date}}.",
"old": "We last checked this on {{date}}. It may have changed.",
"closes": "Closes on {{date}}",
"emptyTitle": "No schemes to show",
"emptyBody": "We list a scheme only when we have checked its official page."
},
"account": {
"signIn": {
"title": "Sign in",
"intro": "An account keeps your chats and profile."
},
"register": {
"title": "Create an account",
"intro": "You need an email address and a password."
},
"reset": {
"title": "Reset your password",
"intro": "We will email you a link to choose a new password."
},
"email": "Email",
"password": "Password",
"passwordHint": "At least 8 characters",
"actions": {
"signIn": "Sign in",
"register": "Create account",
"reset": "Send reset link"
},
"switch": {
"signIn": "I already have an account",
"register": "Create a new account",
"reset": "I forgot my password"
},
"resetSent": "If an account uses that address, a reset link is on its way.",
"notReady": "Accounts are not set up on this copy of the app.",
"authErrors": {
"wrong": "The email or password is not correct.",
"taken": "An account already uses this email. Sign in instead.",
"weak": "Choose a longer password.",
"busy": "Too many attempts. Wait a few minutes and try again.",
"network": "No internet connection. Please try again.",
"other": "That did not work. Please try again."
},
"title": "My account",
"signedInAs": "Signed in as {{email}}",
"signOut": "Sign out",
"verify": "Your email is not confirmed yet.",
"verifySend": "Send the confirmation email again",
"verifySent": "Confirmation email sent. Check your inbox.",
"profile": "Your details",
"profileHint": "All of this is optional.",
"fullName": "Name",
"phone": "Phone",
"phoneHint": "For example 0300 1234567",
"district": "District",
"districtNone": "Not chosen",
"village": "Village",
"primaryCrop": "Main crop",
"landAcres": "Land (acres)",
"language": "Language",
"save": "Save details",
"saved": "Details saved.",
"data": "Your data",
"dataIntro": "Download everything we hold about you, or delete your account for good. We ask for your password first.",
"export": "Download my data",
"delete": "Delete my account",
"confirmExport": "Enter your password to download your data.",
"confirmDelete": "This deletes your details and saved chats. It cannot be undone. Enter your password to continue.",
"cancel": "Cancel",
"review": "Review reports"
},
"community": {
"title": "Community",
"intro": "A place for farmers to share what they see in the field.",
"soonTitle": "Coming later",
"soonBody": "We will open this when we can review reports and keep farm locations private."
},
"review": {
"title": "Report review",
"intro": "Nothing here is used for alerts until you approve it.",
"official": "Official weekly reports",
"farmers": "Farmer reports",
"nothing": "Nothing is waiting.",
"source": "Open the original",
"rows": "Figures read from the report",
"district": "District",
"blank": "No name",
"choose": "Choose",
"approve": "Approve",
"reject": "Reject",
"confirm": "Confirm this pest",
"pest": "What does it show?",
"photo": "Photo sent by the farmer",
"column": {
"spots": "Spots visited",
"aphid_above_etl_pct": "Aphid above threshold %",
"aphid_below_etl_pct": "Aphid below threshold %",
"brown_rust_pct": "Brown rust %",
"yellow_rust_pct": "Yellow rust %"
}
}
},
"ur": {
"common": {
"brand": "کسان کنیکٹ",
"skip": "اصل مواد پر جائیں",
"loading": "لوڈ ہو رہا ہے",
"retry": "دوبارہ کوشش کریں",
"reload": "صفحہ دوبارہ کھولیں",
"nav": {
"label": "مرکزی مینو",
"open": "مینو کھولیں",
"close": "مینو بند کریں",
"weather": "موسم",
"mandi": "منڈی کے ریٹ",
"calculator": "منافع کا حساب",
"advisor": "زرعی مشیر",
"about": "ہمارے بارے میں",
"account": "میرا اکاؤنٹ",
"signIn": "سائن اِن",
"schemes": "سکیمیں",
"myFarm": "میرا کھیت",
"alerts": "الرٹ",
"unread": "نئے"
},
"footer": {
"label": "مزید صفحات",
"note": "قیمتیں اور پیش گوئیاں بدلتی رہتی ہیں۔ فیصلہ کرنے سے پہلے ماخذ اور تاریخ دیکھ لیں۔"
},
"titles": {
"home": "پنجاب کے کسانوں کے لیے",
"weather": "موسم",
"mandi": "منڈی کے ریٹ",
"calculator": "منافع کا حساب",
"advisor": "زرعی مشیر",
"signIn": "سائن اِن",
"account": "میرا اکاؤنٹ",
"about": "ہمارے بارے میں",
"contact": "رابطہ",
"privacy": "رازداری",
"terms": "شرائط",
"notFound": "صفحہ نہیں ملا",
"schemes": "سرکاری سکیمیں",
"community": "کسان برادری",
"myFarm": "میرا کھیت",
"fieldNew": "نیا کھیت",
"fieldEdit": "کھیت میں تبدیلی",
"fieldDetail": "کھیت",
"alerts": "کیڑوں اور بیماریوں کے الرٹ",
"review": "رپورٹوں کی جانچ"
},
"notFound": {
"title": "یہاں کچھ نہیں اُگا",
"body": "یہ صفحہ موجود نہیں یا کہیں اور منتقل ہو گیا ہے۔",
"home": "مرکزی صفحے پر جائیں"
},
"errors": {
"unknown": "کچھ غلط ہو گیا۔ براہِ کرم دوبارہ کوشش کریں۔",
"page": "یہ صفحہ نہیں کھل سکا۔",
"network": "سرور سے رابطہ نہیں ہو سکا۔ انٹرنیٹ دیکھ کر دوبارہ کوشش کریں۔",
"unauthenticated": "آپ کا سائن اِن ختم ہو گیا ہے۔ دوبارہ سائن اِن کریں۔",
"auth_unavailable": "ابھی سائن اِن دستیاب نہیں۔",
"rate_limited": "بہت زیادہ درخواستیں آ گئیں۔ تھوڑا انتظار کریں۔",
"invalid_request": "کچھ معلومات درست نہیں۔ براہِ کرم دوبارہ دیکھیں۔",
"database_unavailable": "یہ سہولت ابھی دستیاب نہیں۔",
"storage_unavailable": "یہ سہولت ابھی دستیاب نہیں۔",
"weather_unavailable": "موسم کی سروس جواب نہیں دے رہی۔ تھوڑی دیر بعد کوشش کریں۔",
"advisor_unavailable": "مشیر جواب نہیں دے سکا۔ آپ کا سوال گنتی میں شامل نہیں ہوا۔",
"daily_limit_reached": "آج کے سوال پورے ہو گئے۔ کل دوبارہ آئیں۔",
"sign_in_required": "مشیر سے پوچھنے کے لیے سائن اِن کریں۔",
"captcha_required": "پہلے انسانی تصدیق مکمل کریں۔",
"captcha_failed": "تصدیق کا وقت ختم ہو گیا۔ دوبارہ کوشش کریں۔",
"captcha_unavailable": "تصدیق ابھی دستیاب نہیں۔ دوبارہ کوشش کریں۔",
"recent_sign_in_required": "براہِ کرم اپنا پاس ورڈ دوبارہ لکھیں۔",
"deletion_incomplete": "آپ کا اکاؤنٹ مکمل حذف نہیں ہو سکا۔ دوبارہ کوشش کریں۔",
"not_found": "یہ نہیں ملا۔ شاید اسے ہٹا دیا گیا ہے۔",
"field_shape": "نشان لگی حد درست نہیں۔ لکیریں ایک دوسرے کو نہ کاٹیں۔",
"field_too_small": "کھیت بہت چھوٹا ہے۔ کم از کم آدھا ایکڑ ہونا چاہیے۔",
"field_too_large": "کھیت بہت بڑا ہے۔ حد 200 ہیکٹر (494 ایکڑ) ہے۔",
"field_outside_region": "کھیت پنجاب، پاکستان کے اندر ہونا چاہیے۔",
"too_many_fields": "آپ زیادہ سے زیادہ 20 کھیت محفوظ کر چکے ہیں۔",
"too_many_seasons": "آپ زیادہ سے زیادہ فصلیں محفوظ کر چکے ہیں۔",
"season_overlap": "یہ تاریخیں اس کھیت کی کسی اور فصل سے ٹکرا رہی ہیں۔",
"bad_photo": "براہ کرم JPEG، PNG یا WebP تصویر چنیں۔",
"too_large": "یہ فائل بہت بڑی ہے۔ چھوٹی تصویر چنیں۔",
"too_many_devices": "نوٹیفکیشن پہلے ہی دس آلات پر چالو ہیں۔ پہلے کسی ایک پر سائن آؤٹ کریں۔"
},
"crops": {
"wheat": "گندم",
"cotton": "کپاس",
"rice": "چاول",
"maize": "مکئی",
"sugarcane": "گنا",
"potato": "آلو",
"other": "دوسری فصل"
},
"levels": {
"info": "اطلاع",
"low": "کم",
"watch": "نظر رکھیں",
"warning": "خبردار",
"alert": "زیادہ خطرہ"
},
"offline": {
"title": "انٹرنیٹ نہیں ہے۔",
"saved": "یہ {{time}} کی محفوظ معلومات ہیں۔"
},
"update": {
"title": "ایپ کا نیا ورژن تیار ہے۔",
"action": "ابھی اپ ڈیٹ کریں"
}
},
"weather": {
"title": "موسم",
"intro": "آپ کے ضلع یا جگہ کے اگلے سات دن۔",
"district": "ضلع",
"useLocation": "میری جگہ استعمال کریں",
"locating": "جگہ معلوم ہو رہی ہے",
"myLocation": "آپ کی جگہ",
"locationHint": "بھیجنے سے پہلے آپ کی جگہ تقریباً 11 کلومیٹر تک گول کر دی جاتی ہے۔",
"locationFailed": "آپ کی جگہ معلوم نہیں ہو سکی۔ ضلع منتخب کریں۔",
"outside": "ابھی صرف پاکستان شامل ہے۔ ضلع منتخب کریں۔",
"stale": "موسم کی سروس جواب نہیں دے رہی۔ یہ آخری موصول ہونے والی پیش گوئی ہے۔",
"today": "آج",
"rainChance": "بارش کا امکان",
"rainAmount": "بارش",
"wind": "ہوا",
"mm": "{{value}} ملی میٹر",
"kmh": "{{value}} کلومیٹر فی گھنٹہ",
"high": "زیادہ سے زیادہ",
"low": "کم سے کم",
"hintsTitle": "کھیت کے کام کے لیے مطلب",
"hints": {
"frost": "{{day}}: رات کا درجہ حرارت {{value}}°C کے قریب۔ کورے کا امکان ہے۔ چھوٹی فصل پر نظر رکھیں۔",
"heat": "{{day}}: درجہ حرارت {{value}}°C تک۔ فصل کو جلد پانی چاہیے ہو سکتا ہے۔ دوپہر کو سائے میں آرام کریں۔",
"rain": "{{day}}: تقریباً {{value}} ملی میٹر بارش متوقع ہے۔ نکاسی دیکھیں اور پانی لگانے میں تاخیر پر غور کریں۔",
"wind": "{{day}}: ہوا {{value}} کلومیٹر فی گھنٹہ تک۔ پانی کے بعد اونچی فصل گر سکتی ہے۔",
"dry": "اس ہفتے خاص بارش متوقع نہیں۔ زمین کی نمی دیکھ کر پانی کا منصوبہ بنائیں۔"
},
"source": "ماخذ: <a>{{name}}</a> (CC BY 4.0)، تازہ کاری {{time}}۔ پیش گوئی ایک اندازہ ہے۔",
"sky": {
"clear": "صاف",
"cloud": "بادل",
"fog": "دھند",
"rain": "بارش",
"storm": "گرج چمک",
"snow": "برف باری",
"unknown": "معلوم نہیں"
}
},
"advisor": {
"title": "زرعی مشیر",
"intro": "اپنی فصل کے بارے میں اردو یا انگریزی میں پوچھیں۔ فصل، جگہ اور علامات بتائیں۔",
"guestNote": "اکاؤنٹ کے بغیر بھی پوچھ سکتے ہیں۔ گفتگو محفوظ رکھنے کے لیے <a>سائن اِن</a> کریں۔",
"emptyTitle": "آپ نے کھیت میں کیا دیکھا؟",
"emptyBody": "پاس ورڈ یا بینک کی معلومات نہ لکھیں۔",
"suggest": {
"rust": "گندم میں زرد کنگی کیسے دیکھوں؟",
"water": "گندم کو پانی کب چاہیے، کیسے پتا چلے؟",
"scout": "کھیت میں کیڑوں کا معائنہ کیسے کروں؟"
},
"you": "آپ",
"advisor": "مشیر",
"thinking": "جواب تیار ہو رہا ہے",
"question": "آپ کا سوال",
"send": "بھیجیں",
"disclaimer": "مصنوعی ذہانت غلط ہو سکتی ہے۔ اہم مشورہ محکمہ زراعت کے مقامی افسر سے تصدیق کریں۔",
"open": "مشیر سے پوچھیں",
"close": "مشیر بند کریں",
"fullPage": "پورا صفحہ کھولیں",
"signInRequired": "مشیر سے سوال پوچھنے کے لیے <a>سائن اِن</a> کریں۔",
"checkFailed": "انسانی تصدیق لوڈ نہیں ہوئی۔ صفحہ دوبارہ کھولیں یا <a>سائن اِن</a> کریں۔",
"chats": "محفوظ گفتگو",
"newChat": "نئی گفتگو",
"noChats": "آپ کی گفتگو یہاں نظر آئے گی۔",
"deleteChat": "یہ گفتگو حذف کریں: {{title}}",
"untitled": "گفتگو",
"about": "کس کھیت کے بارے میں",
"general": "کوئی خاص کھیت نہیں",
"aboutHint": "فصل، رقبہ، ضلع اور فصل کی عمر بھیجی جائے گی۔ کھیت کا نام اور صحیح جگہ نہیں بھیجی جاتی۔",
"voice": {
"speak": "بول کر سوال پوچھیں",
"finish": "روکیں اور بھیجیں",
"cancel": "منسوخ کریں",
"listening": "آواز سنی جا رہی ہے۔ اب بولیں۔",
"sending": "سوال ابھی بھیجا جائے گا۔ روکنے کے لیے منسوخ کریں دبائیں۔",
"waiting": "پہلے اوپر والی تصدیق مکمل کریں۔ پھر سوال بھیجا جائے گا۔",
"listen": "جواب سنیں",
"stopReading": "آواز روکیں",
"privacy": "آواز کو لکھائی میں بدلنے کے لیے براؤزر اسے اپنی کمپنی (گوگل، مائیکروسافٹ یا ایپل) کو بھیج سکتا ہے۔ ہم آپ کی آواز محفوظ نہیں کرتے۔",
"noVoice": {
"en": "اس فون یا کمپیوٹر میں انگریزی آواز نہیں ہے، اس لیے یہ جواب سنایا نہیں جا سکتا۔",
"ur": "اس فون یا کمپیوٹر میں اردو آواز نہیں ہے، اس لیے یہ جواب سنایا نہیں جا سکتا۔"
},
"errors": {
"denied": "مائیک کی اجازت نہیں ہے۔ براؤزر کی سیٹنگز میں اس ویب سائٹ کو مائیک کی اجازت دیں، پھر دوبارہ کوشش کریں۔",
"silent": "کوئی آواز سنائی نہیں دی۔ بٹن دبائیں اور فون کے قریب بولیں۔",
"microphone": "مائیک نہیں ملا۔ مائیک لگائیں یا سوال لکھیں۔",
"network": "آواز لکھائی میں نہیں بدل سکی۔ انٹرنیٹ دیکھیں یا سوال لکھیں۔",
"language": "یہ براؤزر اس زبان میں آواز نہیں سمجھ سکتا۔ کروم آزمائیں یا سوال لکھیں۔",
"failed": "آواز سننا رک گیا۔ دوبارہ کوشش کے لیے بٹن دبائیں۔"
}
}
},
"contact": {
"title": "ہم سے رابطہ کریں",
"intro": "بتائیں کیا غلط ہے، کیا کمی ہے یا کیا فائدہ ہوا۔",
"name": "نام",
"email": "ای میل",
"message": "پیغام",
"messageHint": "کم از کم 10 حروف۔ پاس ورڈ نہ لکھیں۔",
"send": "پیغام بھیجیں",
"sent": "پیغام مل گیا۔ شکریہ۔",
"emailInstead": "آپ <a>{{email}}</a> پر بھی لکھ سکتے ہیں۔",
"urgent": "فصل کے فوری مسئلے کے لیے محکمہ زراعت کے مقامی دفتر سے رابطہ کریں۔ ہم ہنگامی مشورہ نہیں دے سکتے۔"
},
"about": {
"title": "کسان کنیکٹ کے بارے میں",
"intro": "پنجاب کے کسانوں کے لیے ٹولز، جو صاف بتاتے ہیں کہ کیا معلوم ہے اور کیا نہیں۔",
"now": {
"title": "آج کیا کام کرتا ہے",
"body": "ہر ضلع کا موسم، منافع کا حساب، اور اردو اور انگریزی میں زرعی مشیر۔ منڈی کے ریٹ تب آتے ہیں جب سرکاری ماخذ دستیاب ہو۔"
},
"next": {
"title": "ہم کیا بنا رہے ہیں",
"body": "سینٹینل-2 سیٹلائٹ تصاویر سے آپ کے اپنے کھیت کی صحت، اور گندم کی کنگی اور تیلے کی پیشگی اطلاع۔ یہ ابھی تیار نہیں۔"
},
"limits": {
"title": "ہم کیا نہیں کریں گے",
"body": "ہم کسی بیماری کی حتمی تشخیص نہیں کرتے، دواؤں کے نام یا مقدار نہیں بتاتے، اور پیداوار یا قیمت کا وعدہ نہیں کرتے۔"
},
"sources": {
"title": "ڈیٹا کہاں سے آتا ہے",
"weather": "موسم: Open-Meteo (CC BY 4.0)",
"mandi": "منڈی کے ریٹ: AMIS، محکمہ زراعت پنجاب",
"ai": "مشیر: OpenRouter اور Anthropic کے ذریعے منظور شدہ ماڈل"
}
},
"legal": {
"draft": "مسودہ، قانونی جائزہ باقی ہے۔",
"privacy": {
"title": "رازداری",
"intro": "ہم کیا محفوظ کرتے ہیں، کیوں، اور اسے کیسے ہٹایا جائے۔",
"account": {
"title": "آپ کا اکاؤنٹ",
"body": "آپ کی ای میل اور پاس ورڈ Google Firebase سنبھالتا ہے۔ ہم آپ کی ای میل، زبان اور پروفائل میں دی گئی معلومات محفوظ کرتے ہیں۔ پروفائل اختیاری ہے۔"
},
"advisor": {
"title": "مشیر سے سوال",
"body": "آپ کا سوال اور حالیہ گفتگو OpenRouter کے ذریعے ایک منظور شدہ ماڈل کو، یا متبادل کے طور پر Anthropic کو بھیجی جاتی ہے۔ یہ کمپنیاں پاکستان سے باہر ہیں۔ مہمان کی گفتگو تقریباً ایک دن بعد ہمارے سرور سے حذف ہو جاتی ہے۔ سائن اِن کرنے پر گفتگو تب تک محفوظ رہتی ہے جب تک آپ اسے یا اپنا اکاؤنٹ حذف نہ کریں۔ پاس ورڈ یا بینک کی معلومات نہ لکھیں۔"
},
"location": {
"title": "جگہ",
"body": "موسم کے لیے آپ کی جگہ صرف بٹن دبانے پر استعمال ہوتی ہے۔ پہلے اسے تقریباً 11 کلومیٹر تک گول کیا جاتا ہے اور اکاؤنٹ سے نہیں جوڑا جاتا۔"
},
"abuse": {
"title": "غلط استعمال سے بچاؤ",
"body": "ہم مہمانوں کے سوال نیٹ ورک ایڈریس سے گنتے ہیں اور ایڈریس کو ایک دن کے لیے صرف خفیہ کوڈ کی شکل میں رکھتے ہیں۔ Cloudflare Turnstile تصدیق کر سکتا ہے کہ مہمان انسان ہے۔ کوئی اشتہار یا اینالیٹکس نہیں۔"
},
"rights": {
"title": "آپ کا اختیار",
"body": "آپ اکاؤنٹ کے صفحے سے اپنا ڈیٹا حاصل یا حذف کر سکتے ہیں۔ رابطہ فارم کے پیغام جواب دینے کے لیے رکھے جاتے ہیں۔"
},
"fields": {
"title": "آپ کے کھیت",
"body": "کھیت محفوظ کرنے پر ہم اس کی حد، فصل، تاریخیں، نوٹس اور اس کی چھوٹی سیٹلائٹ تصویریں رکھتے ہیں۔ کیڑوں کی رپورٹ بھیجنے پر ہم آپ کے الفاظ اور تصویر رکھتے ہیں مگر تصویر میں چھپی جگہ کی معلومات ہٹا دیتے ہیں۔ جانچ کرنے والا انہیں ضلع کے نام کے ساتھ دیکھتا ہے، آپ کے نام کے ساتھ نہیں۔ آپ کے کھیت صرف آپ دیکھ سکتے ہیں۔ عوامی نقشے صرف پورے ضلع دکھاتے ہیں۔ مشیر سے کھیت کے بارے میں پوچھنے پر ہم صرف فصل، رقبہ، ضلع اور فصل کی عمر بھیجتے ہیں۔"
},
"voice": {
"title": "آپ کی آواز",
"body": "بول کر سوال پوچھنے پر آپ کا براؤزر آواز کو لکھائی میں بدلتا ہے۔ اس کے لیے بعض براؤزر آواز اپنی کمپنی، مثلاً گوگل، مائیکروسافٹ یا ایپل، کو بھیجتے ہیں۔ ہم آواز نہ وصول کرتے ہیں نہ محفوظ۔ لکھائی کے ساتھ وہی ہوتا ہے جو ٹائپ کیے گئے سوال کے ساتھ۔ جواب سنانے والی بعض آوازیں بھی جواب براؤزر کی کمپنی کو بھیج سکتی ہیں۔"
}
},
"terms": {
"title": "استعمال کی شرائط",
"intro": "اس معلومات کو محفوظ طریقے سے کیسے استعمال کریں۔",
"advice": {
"title": "صرف مشورہ",
"body": "پیش گوئی، ریٹ، اندازے اور مصنوعی ذہانت کے جواب غلط، پرانے یا نامکمل ہو سکتے ہیں۔ یہ آپ کے اپنے معائنے یا محکمہ زراعت کے افسر کا متبادل نہیں۔"
},
"pesticide": {
"title": "زرعی ادویات اور کھاد",
"body": "صرف مصنوعی ذہانت کے جواب پر فصل کا علاج نہ کریں۔ لیبل اور محکمہ زراعت کے افسر کی ہدایت پر عمل کریں۔"
},
"noPromise": {
"title": "کوئی ضمانت نہیں",
"body": "ہم پیداوار، قیمت، آمدنی یا سروس کی مسلسل دستیابی کا وعدہ نہیں کرتے۔"
},
"account": {
"title": "آپ کا اکاؤنٹ",
"body": "اپنا پاس ورڈ کسی کو نہ بتائیں۔ سروس کو نقصان پہنچانے یا غلط استعمال کی کوشش نہ کریں۔"
}
}
},
"farm": {
"title": "میرا کھیت",
"intro": "آپ کے محفوظ کھیت۔ انہیں صرف آپ دیکھ سکتے ہیں۔",
"add": "نیا کھیت شامل کریں",
"emptyTitle": "ابھی کوئی کھیت نہیں",
"emptyBody": "فصل پر نظر رکھنے کے لیے نقشے پر اپنا کھیت بنائیں۔",
"acres": "{{value}} ایکڑ",
"day": "بوائی کے بعد {{count}} واں دن",
"notSown": "بوائی کی تاریخ نہیں",
"form": {
"newTitle": "نیا کھیت",
"editTitle": "کھیت میں تبدیلی",
"intro": "کھیت کے کونے ترتیب سے لگائیں۔ نقشے پر لگائیں یا کھیت کے گرد چل کر۔",
"name": "کھیت کا نام",
"nameHint": "مثلاً: شمالی کھیت",
"crop": "فصل",
"sowing": "بوائی کی تاریخ",
"sowingHint": "معلوم نہ ہو تو خالی چھوڑ دیں۔",
"notes": "نوٹس",
"save": "کھیت محفوظ کریں",
"cancel": "واپس",
"needCorners": "نقشے پر کم از کم تین کونے لگائیں۔",
"private": "کھیت کی حد نجی ہے۔ آپ اسے کبھی بھی حذف کر سکتے ہیں۔"
},
"map": {
"draw": "کھیت بنانے کا نقشہ۔ کونا لگانے کے لیے چھوئیں، ہٹانے کے لیے کونے کو کھینچیں۔",
"view": "آپ کے کھیتوں کا نقشہ",
"satellite": "سیٹلائٹ",
"streets": "سڑکیں",
"satelliteNote": "سیٹلائٹ پس منظر 2016 کا ہے۔ اس سے جگہ پہچانیں، فصل کا اندازہ نہ لگائیں۔",
"center": "نقشے کے درمیان کونا",
"walk": "جہاں کھڑا ہوں وہاں کونا",
"undo": "آخری کونا ہٹائیں",
"clear": "نئے سرے سے",
"corner": "کونا {{number}}",
"corners_one": "{{count}} کونا",
"corners_other": "{{count}} کونے",
"area": "تقریباً {{value}} ایکڑ",
"locating": "آپ کی جگہ معلوم ہو رہی ہے",
"noLocation": "آپ کی جگہ معلوم نہیں ہو سکی۔ نقشے کو چھو کر کونا لگائیں۔",
"accuracy": "کونا لگ گیا۔ فون کی غلطی یہاں تقریباً {{value}} میٹر ہے۔",
"poor": "آپ کی جگہ میں تقریباً {{value}} میٹر کا فرق ہے، جو بہت زیادہ ہے۔ بہتر سگنل کا انتظار کریں۔",
"failed": "نقشہ نہیں کھل سکا۔ انٹرنیٹ دیکھیں۔",
"ctrl": "بڑا چھوٹا کرنے کے لیے Ctrl دبا کر اسکرول کریں",
"touch": "نقشہ ہلانے کے لیے دو انگلیاں استعمال کریں"
},
"detail": {
"back": "تمام کھیت",
"edit": "تبدیلی کریں",
"delete": "کھیت حذف کریں",
"confirmDelete": "کیا ”{{name}}“ اور اس کی تاریخ حذف کر دیں؟ یہ واپس نہیں آ سکے گا۔",
"keep": "رہنے دیں",
"season": "موجودہ فصل",
"history": "پچھلی فصلیں",
"newSeason": "نئی فصل شروع کریں",
"newSeasonHint": "موجودہ فصل آپ کی تاریخ میں چلی جائے گی۔",
"start": "فصل شروع کریں",
"estimate": "محفوظ اندازہ",
"openCalculator": "حساب کھولیں",
"noEstimate": "اس فصل کے لیے منافع کا کوئی اندازہ محفوظ نہیں۔",
"sownOn": "بوائی {{date}}",
"ended": "اختتام {{date}}",
"district": "ضلع",
"area": "رقبہ",
"notes": "نوٹس",
"ask": "مشیر سے پوچھیں",
"addPast": "پچھلی فصل شامل کریں",
"addPastHint": "اسی فصل کی پچھلے سال کی تاریخیں دیں تو ہم بتا سکیں گے کہ اس کھیت کے لیے معمول کیا ہے۔",
"harvested": "کٹائی کی تاریخ",
"savePast": "فصل محفوظ کریں",
"pastSaved": "فصل محفوظ ہو گئی۔ اس کی تصویریں پس منظر میں آ رہی ہیں۔"
},
"health": {
"title": "خلا سے فصل کی حالت",
"waiting": "ہم اس کھیت کی سیٹلائٹ تصویریں لا رہے ہیں۔ پہلی تصویروں میں عموماً چند منٹ لگتے ہیں، آپ یہ صفحہ چھوڑ سکتے ہیں۔",
"noImages": "بوائی کے بعد اس کھیت کی کوئی سیٹلائٹ تصویر نہیں آئی۔ تصویریں تقریباً ہر پانچ دن بعد آتی ہیں۔",
"badge": {
"good": "اچھی",
"watch": "نظر رکھیں",
"stress": "ممکنہ دباؤ",
"unknown": "اندازے کے لیے معلومات کم ہیں"
},
"reason": {
"within_normal": "فصل اتنی ہی سبز ہے جتنی عام طور پر ہوتی ہے۔",
"below_normal": "فصل معمول سے کم سبز ہے۔",
"far_below_normal": "لگاتار دو صاف تصویروں میں فصل معمول سے بہت کم سبز ہے۔",
"falling": "پچھلے دس دنوں میں ہریالی تیزی سے کم ہوئی ہے۔",
"no_recent_image": "دو ہفتے سے زیادہ عرصے سے بادل یا دھند کی وجہ سے کھیت نظر نہیں آیا۔",
"no_comparison": "ابھی موازنے کے لیے کچھ نہیں۔ ”پچھلی فصلیں“ میں پچھلے سال کی فصل شامل کریں تاکہ موازنہ ہو سکے۔"
},
"percent": "ہریالی معمول سے {{value}}% کم ہے۔",
"scout": "کھیت میں چل کر پودوں کو قریب سے دیکھیں۔ وجہ پانی، کھاد، کیڑے، بیماری یا کٹائی ہو سکتی ہے۔",
"last": "آخری صاف تصویر: {{date}}",
"chart": "اس فصل کی ہریالی",
"chartHelp": "خالی زمین پر NDVI صفر کے قریب اور گھنی صحت مند فصل پر تقریباً 0.9 ہوتا ہے۔",
"chartLabel": "{{count}} صاف تصویروں سے ہریالی: {{from}} کو {{first}}، {{to}} کو {{last}}۔ تمام اعداد نیچے جدول میں ہیں۔",
"key": {
"image": "صاف سیٹلائٹ تصویر",
"normal": "اس کھیت کی معمول کی حد"
},
"pictures": "پہلے اور اب",
"compare": "کس تاریخ سے موازنہ کریں",
"cloud": "پورے منظر میں {{value}}% بادل",
"alt": {
"rgb": "{{date}} کو کھیت اور آس پاس قدرتی رنگوں میں",
"ndvi": "{{date}} کو کھیت کی ہریالی کا نقشہ"
},
"pictureLoading": "تصویر آ رہی ہے",
"pictureFailed": "یہ تصویر نہیں کھل سکی۔",
"bare": "خالی زمین",
"dense": "گھنی ہریالی",
"table": "تمام تصویریں جدول میں",
"column": {
"date": "تاریخ",
"clear": "کھیت نظر آیا",
"ndvi": "ہریالی (NDVI)",
"ndre": "پتوں کا رنگ (NDRE)",
"ndmi": "پتوں میں پانی (NDMI)"
},
"limits": "ایک پکسل 10 میٹر چوڑا ہوتا ہے، اس لیے سیٹلائٹ دباؤ دکھاتا ہے، اس کی وجہ نہیں۔"
}
},
"alerts": {
"title": "کیڑوں اور بیماریوں کے الرٹ",
"intro": "موسم اور رپورٹوں کے مطابق گندم کو کہاں زیادہ توجہ سے دیکھنا چاہیے۔",
"mine": "آپ کے الرٹ",
"signedOut": "الرٹ پانے کے لیے اپنا کھیت محفوظ کریں۔",
"signIn": "سائن ان کریں",
"emptyTitle": "آپ کے کھیتوں کے لیے کوئی الرٹ نہیں",
"emptyBody": "کھیتوں کا جائزہ ہر صبح لیا جاتا ہے۔ جب کچھ دیکھنے کی ضرورت ہو تو الرٹ یہاں آتا ہے۔",
"toFarm": "میرے کھیت دیکھیں",
"fieldAlerts": "اس کھیت کے تازہ الرٹ",
"preview": "آزمائشی: خطرے کے ان اصولوں کی جانچ ابھی پنجاب کے ماہرین نے نہیں کی۔ انہیں دیکھ کر کھیت کا معائنہ کریں، علاج شروع نہ کریں۔",
"feedback": {
"label": "کیا یہ الرٹ درست تھا؟",
"helpful": "مفید",
"not_accurate": "درست نہیں",
"found_pest": "مجھے ملا",
"thanks": "شکریہ۔ آپ کے جواب سے الرٹ بہتر ہوں گے۔"
},
"map": {
"title": "ضلع کے حساب سے خطرہ",
"choose": "کیڑا یا بیماری",
"empty": "پہلا نقشہ اگلی صبح کے جائزے کے بعد آئے گا۔",
"label": "پنجاب کے اضلاع کا نقشہ جس میں رنگ {{pest}} کا خطرہ دکھاتے ہیں۔ یہی معلومات نیچے فہرست اور جدول میں بھی ہیں۔",
"district": "ضلع",
"risk": "خطرہ",
"goodDays": "سازگار دن",
"weather": "گزشتہ اور آئندہ ہفتے کے {{total}} میں سے {{days}} دن موسم اس کے لیے سازگار ہے۔",
"reports_one": "علاقے کی {{count}} رپورٹ شامل ہے۔",
"reports_other": "علاقے کی {{count}} رپورٹیں شامل ہیں۔",
"noReports": "اس علاقے سے کوئی تازہ تصدیق شدہ رپورٹ نہیں۔",
"table": "تمام اضلاع جدول میں",
"how": "یہ اندازہ {{date}} کو وسط نومبر میں بوئی گئی گندم اور ضلعی صدر مقام کے موسم سے لگایا گیا۔ موسم کا ڈیٹا:"
},
"risk": {
"title": "کیڑوں اور بیماریوں کا خطرہ",
"notCovered": "ابھی خطرے کا اندازہ صرف گندم کے لیے ہے۔",
"needsSowing": "اس کھیت کا خطرہ دیکھنے کے لیے بوائی کی تاریخ شامل کریں۔",
"waiting": "پہلا اندازہ چند منٹ میں آ جائے گا۔ نہ آئے تو شاید موسم کا ڈیٹا موجود نہیں۔",
"wrongStage": "فصل ابھی اس عمر میں نہیں کہ اس کی فکر ہو۔",
"day": "اندازہ {{date}} کا ہے"
},
"report": {
"title": "جو نظر آئے بتائیں",
"intro": "ہر رپورٹ ماہر دیکھتا ہے۔ دوسروں کو صرف یہ پتا چلتا ہے کہ 10 کلومیٹر کے اندر رپورٹ آئی، بھیجنے والے کا نہیں۔",
"symptoms": "آپ کو کیا نظر آ رہا ہے؟",
"symptomsHint": "مثلاً: نہر کے قریب نچلے پتوں پر زرد دھاریاں۔",
"photo": "تصویر (ضروری نہیں)",
"photoHint": "پتے کے قریب سے لیں۔ تصویر میں محفوظ جگہ کی معلومات ہٹا دی جاتی ہیں۔",
"choosePhoto": "تصویر چنیں",
"noPhoto": "کوئی تصویر نہیں چنی گئی",
"send": "رپورٹ بھیجیں",
"sent": "رپورٹ بھیج دی گئی۔ اس کی حالت نیچے دیکھیں۔",
"yours": "اس کھیت کی آپ کی رپورٹیں",
"delete": "حذف کریں",
"status": {
"pending": "جانچ باقی ہے",
"approved": "تصدیق ہو گئی",
"rejected": "تصدیق نہیں ہوئی"
}
},
"byModel": "الفاظ اے آئی نے ناپے گئے حقائق سے لکھے ہیں۔",
"push": {
"off": "جب کھیت دیکھنے کی ضرورت ہو تو اس فون پر اطلاع پائیں۔ رات 9 سے صبح 6 بجے تک کوئی اطلاع نہیں آتی۔",
"on": "اس فون پر اطلاعات چالو ہیں۔",
"blocked": "اطلاعات بند ہیں۔ براؤزر کی سیٹنگ میں اس سائٹ کو اجازت دیں۔",
"unsupported": "یہ براؤزر یہاں اطلاع نہیں دکھا سکتا۔ آئی فون پر پہلے یہ سائٹ ہوم سکرین پر شامل کریں۔",
"start": "اطلاعات چالو کریں",
"stop": "بند کریں"
}
},
"calculator": {
"title": "منافع کا حساب",
"intro": "اپنے اعداد لکھیں۔ یہ صرف حساب ہے، قیمت کی پیش گوئی نہیں۔",
"crop": "آپ کی فصل",
"acres": "زمین (ایکڑ)",
"unit": "بیچنے کی اکائی",
"units": {
"maund": "من (40 کلو)",
"kg": "کلوگرام"
},
"yield": "فی ایکڑ پیداوار",
"price": "فی اکائی قیمت (روپے)",
"costs": "فی ایکڑ خرچ (روپے)",
"cost": {
"seed": "بیج",
"fertilizer": "کھاد",
"labor": "مزدوری",
"water": "پانی",
"transport": "کرایہ",
"other": "دیگر"
},
"profit": "متوقع منافع",
"loss": "متوقع نقصان",
"waiting": "نتیجہ دیکھنے کے لیے زمین، پیداوار اور قیمت لکھیں۔",
"revenue": "فصل کی آمدنی",
"expenses": "کل خرچ",
"costPerAcre": "فی ایکڑ خرچ",
"breakEven": "خرچ پورا کرنے والی قیمت",
"share": "شیئر کریں",
"copied": "کاپی ہو گیا۔ پیغام میں پیسٹ کر سکتے ہیں۔",
"print": "پرنٹ",
"shareText": "{{acres}} ایکڑ کا اندازہ: {{label}} {{amount}}۔ یہ میرے لکھے ہوئے اعداد پر مبنی ہے۔",
"saveTo": "کھیت کے ساتھ محفوظ کریں",
"choose": "کھیت چنیں",
"save": "محفوظ کریں",
"saved": "اس کھیت کی موجودہ فصل کے ساتھ محفوظ ہو گیا۔"
},
"mandi": {
"title": "منڈی کے ریٹ",
"intro": "منڈی کے شائع شدہ ریٹ۔ موازنہ صرف ایک جیسی اکائی میں کریں۔",
"search": "فصل یا منڈی",
"searchHint": "مثلاً گندم یا اوکاڑہ",
"market": "منڈی",
"all": "تمام منڈیاں",
"sort": "ترتیب",
"sortMarket": "منڈی کا نام",
"sortHigh": "مہنگا پہلے",
"sortLow": "سستا پہلے",
"crop": "فصل",
"price": "قیمت",
"unit": "اکائی",
"date": "تاریخ",
"trend": "رجحان",
"showTrend": "{{market}} میں {{crop}} کی قیمت کا رجحان دیکھیں",
"emptyTitle": "ابھی کوئی ریٹ موجود نہیں",
"emptyBody": "ماخذ سے ریٹ موصول نہیں ہوئے۔ ہم فرضی ریٹ نہیں دکھاتے۔",
"noMatch": "آپ کی تلاش کے مطابق کوئی ریٹ نہیں۔",
"stale": "یہ ریٹ دو دن سے زیادہ پرانے ہیں۔ بیچنے سے پہلے منڈی سے تصدیق کریں۔",
"count": "{{count}} ریٹ",
"trendTitle": "{{crop}}، {{market}}",
"trendIntro": "پچھلے 90 دن، {{unit}}",
"trendShort": "رجحان کے لیے کم از کم دو تاریخوں کے ریٹ چاہئیں۔",
"trendLabel": "قیمت {{from}} کو {{first}} سے بدل کر {{to}} کو {{last}} ہوئی۔",
"close": "بند کریں",
"more": "مزید دکھائیں",
"source": "ماخذ: <a>AMIS پنجاب</a>۔ حاصل کردہ {{time}}۔",
"sourceNever": "ماخذ: <a>AMIS پنجاب</a>۔"
},
"schemes": {
"title": "سرکاری سکیمیں",
"intro": "پنجاب حکومت کے سرکاری صفحات پر درج امداد۔ یہ سکیمیں ہم نہیں چلاتے۔",
"check": "تاریخیں اور شرائط بدلتی رہتی ہیں۔ درخواست دینے یا کسی کو پیسے دینے سے پہلے سرکاری صفحے یا محکمہ زراعت کے مقامی دفتر سے تصدیق کریں۔",
"source": "سرکاری صفحہ",
"verified": "ہم نے {{date}} کو یہ معلومات سرکاری صفحے سے ملا کر دیکھیں۔",
"old": "ہم نے آخری بار {{date}} کو دیکھا تھا۔ شاید اب بدل چکی ہو۔",
"closes": "آخری تاریخ {{date}}",
"emptyTitle": "ابھی کوئی سکیم موجود نہیں",
"emptyBody": "ہم صرف وہی سکیم دکھاتے ہیں جس کا سرکاری صفحہ ہم نے خود دیکھا ہو۔"
},
"account": {
"signIn": {
"title": "سائن اِن",
"intro": "اکاؤنٹ سے آپ کی گفتگو اور پروفائل محفوظ رہتی ہے۔"
},
"register": {
"title": "اکاؤنٹ بنائیں",
"intro": "آپ کو ای میل اور پاس ورڈ چاہیے۔"
},
"reset": {
"title": "پاس ورڈ دوبارہ بنائیں",
"intro": "ہم نیا پاس ورڈ بنانے کا لنک ای میل کریں گے۔"
},
"email": "ای میل",
"password": "پاس ورڈ",
"passwordHint": "کم از کم 8 حروف",
"actions": {
"signIn": "سائن اِن کریں",
"register": "اکاؤنٹ بنائیں",
"reset": "لنک بھیجیں"
},
"switch": {
"signIn": "میرا اکاؤنٹ پہلے سے ہے",
"register": "نیا اکاؤنٹ بنائیں",
"reset": "میں پاس ورڈ بھول گیا/گئی"
},
"resetSent": "اگر اس ای میل پر اکاؤنٹ ہے تو لنک بھیج دیا گیا ہے۔",
"notReady": "اس ایپ میں ابھی اکاؤنٹ کی سہولت چالو نہیں۔",
"authErrors": {
"wrong": "ای میل یا پاس ورڈ درست نہیں۔",
"taken": "اس ای میل پر پہلے سے اکاؤنٹ ہے۔ سائن اِن کریں۔",
"weak": "لمبا پاس ورڈ چنیں۔",
"busy": "بہت زیادہ کوششیں ہو گئیں۔ چند منٹ بعد دوبارہ کوشش کریں۔",
"network": "انٹرنیٹ نہیں ہے۔ دوبارہ کوشش کریں۔",
"other": "یہ نہیں ہو سکا۔ دوبارہ کوشش کریں۔"
},
"title": "میرا اکاؤنٹ",
"signedInAs": "{{email}} سے سائن اِن ہیں",
"signOut": "سائن آؤٹ",
"verify": "آپ کی ای میل کی تصدیق باقی ہے۔",
"verifySend": "تصدیقی ای میل دوبارہ بھیجیں",
"verifySent": "تصدیقی ای میل بھیج دی گئی۔ اپنا ان باکس دیکھیں۔",
"profile": "آپ کی معلومات",
"profileHint": "یہ سب اختیاری ہے۔",
"fullName": "نام",
"phone": "فون",
"phoneHint": "مثلاً 0300 1234567",
"district": "ضلع",
"districtNone": "منتخب نہیں",
"village": "گاؤں",
"primaryCrop": "اہم فصل",
"landAcres": "زمین (ایکڑ)",
"language": "زبان",
"save": "معلومات محفوظ کریں",
"saved": "معلومات محفوظ ہو گئیں۔",
"data": "آپ کا ڈیٹا",
"dataIntro": "اپنا سارا ڈیٹا حاصل کریں یا اکاؤنٹ ہمیشہ کے لیے حذف کریں۔ پہلے پاس ورڈ لکھنا ہوگا۔",
"export": "میرا ڈیٹا حاصل کریں",
"delete": "میرا اکاؤنٹ حذف کریں",
"confirmExport": "ڈیٹا حاصل کرنے کے لیے پاس ورڈ لکھیں۔",
"confirmDelete": "اس سے آپ کی معلومات اور محفوظ گفتگو حذف ہو جائے گی۔ یہ واپس نہیں ہو سکتا۔ جاری رکھنے کے لیے پاس ورڈ لکھیں۔",
"cancel": "منسوخ کریں",
"review": "رپورٹیں دیکھیں"
},
"community": {
"title": "کسان برادری",
"intro": "کسانوں کے لیے ایک جگہ جہاں وہ کھیت کا حال بتا سکیں۔",
"soonTitle": "یہ حصہ بعد میں آئے گا",
"soonBody": "ہم اسے تب کھولیں گے جب اطلاعات کی جانچ اور کھیتوں کی جگہ کی رازداری یقینی ہو جائے گی۔"
},
"review": {
"title": "رپورٹوں کی جانچ",
"intro": "آپ کی منظوری کے بغیر کوئی رپورٹ الرٹ میں استعمال نہیں ہوتی۔",
"official": "سرکاری ہفتہ وار رپورٹیں",
"farmers": "کسانوں کی رپورٹیں",
"nothing": "کچھ باقی نہیں۔",
"source": "اصل رپورٹ کھولیں",
"rows": "رپورٹ سے پڑھے گئے اعداد",
"district": "ضلع",
"blank": "نام نہیں",
"choose": "چنیں",
"approve": "منظور کریں",
"reject": "رد کریں",
"confirm": "اس کی تصدیق کریں",
"pest": "اس میں کیا نظر آتا ہے؟",
"photo": "کسان کی بھیجی ہوئی تصویر",
"column": {
"spots": "دیکھے گئے مقامات",
"aphid_above_etl_pct": "تیلا نقصان کی حد سے زیادہ %",
"aphid_below_etl_pct": "تیلا نقصان کی حد سے کم %",
"brown_rust_pct": "بھوری کنگی %",
"yellow_rust_pct": "زرد کنگی %"
}
}
}
};
