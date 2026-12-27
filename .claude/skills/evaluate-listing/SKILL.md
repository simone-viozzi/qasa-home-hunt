---
name: evaluate-listing
description: Fetch one or more Qasa listings (qasa.com/se/en/home/<id>) through the user's Chrome, check the commute to work with SL, look at the photos, review the description, and record everything in listings.json. Use when the user gives Qasa listing links/ids,  asks whether a listing fits.
---

# Evaluate a Qasa listing

Goal: turn a Qasa listing into a complete, reviewed entry in `listings.json`, scored against
`criteria.md`. Never contact a landlord from this skill, and never move a home to another
lane yourself: the first `listings review` puts it in To decide, and the user takes it from there, also when it fails a must.

## Setup (once per session)

- `<root>` below is the project root (the folder with `CLAUDE.md`), as an absolute path. Run every shell command from there as
  `DIRENV_LOG_FORMAT= direnv exec . <cmd>`. The nix dev shell provides `jq`, `python3`, `magick`
  and puts `tools/` on PATH. The empty `DIRENV_LOG_FORMAT` silences direnv's loading lines.
- Load the browser tools in one call:
  `ToolSearch` query `select:mcp__chrome-devtools__list_pages,mcp__chrome-devtools__new_page,mcp__chrome-devtools__close_page,mcp__chrome-devtools__navigate_page,mcp__chrome-devtools__evaluate_script,mcp__chrome-devtools__wait_for`
  They drive the user's own, logged-in Chrome. Always open your own background tab with
  `new_page` and close it at the end: never navigate a tab you didn't open.
- Read `criteria.md` for the hard limits and the pluses, and `config.json` for the numbers and which musts are on
  (`musts`). If they're missing, run the `setup` skill first.
- **Personalize:** the keys in step 5 are what the score and the page understand. If something else matters to the user (a
  bathtub, a garden, a lift), write it in `criteria.md` and have it noted in `notes`, or add a key here and in `evaluate()`.
- The nix shell creates the folders under `data/`.

## Pace (important)

Qasa prohibits systematic scraping. Its bot protection answers with HTTP 429 and a page titled
"Vercel Security Checkpoint". Act like a person browsing. For homes the
user names one by one (after a search, `find-homes` has its own pace):
- one listing page at a time
- only listings the user asked about
- no parallel page loads and no crawling of search results
- no GraphQL calls beyond the one in `tools/qasa-extract.js`

If you hit the checkpoint, `wait_for` `["Monthly cost"]` with timeout 30000. It clears by itself.
Never retry in a tight loop.

## Steps for each listing

1. **Open:** `navigate_page` to `https://qasa.com/se/en/home/<id>`. If the page title is
   "Vercel Security Checkpoint", wait as described above.

2. **Extract:** `evaluate_script` with
   `sourcePath` = `<root>/tools/qasa-extract.js`,
   `filePath` = `<root>/data/raw/<id>.json`, `waitForStableDom` = false.
   The output goes to the file. Don't print it.

3. **Ingest:** `listings ingest data/raw/<id>.json --source user`. Add `--saved <YYYY-MM-DD>`
   if the user says when they saved it.
   - It builds `facts`, runs the SL commute check on the map pin (the slow part: 10–60 s), builds
     the photo contact sheet `data/sheets/<id>.jpg`, and computes `eval`.
   - **Success** prints `{qasa_id, title, photo_sheet, eval}`. That eval is **provisional**: it
     moves a lot once the review is in (e.g. 6.0 → 10.5).
   - **Gone listing** (`status` not `normal`, e.g. `rented_out`): ingest marks it `gone`. **Stop here: no photo
     inventory and no review.** Just report it as gone. If it's listed again later, ingesting it flips it back to
     `new` and prints BACK ON THE MARKET: then review it.
   - **"no API data"** means the page wasn't logged in or was rate limited. Reload once, then
     redo step 2.

4. **Photo inventory (Haiku, one photo per call):** run `photo-inventory <id>` (in the
   background if you like, since it takes about 1 minute for 10 photos and costs about $0.003 per photo).
   It calls `claude -p --model haiku` once per photo, 4 in parallel, with `inventory.md` as the
   rules and a JSON schema enforced. The photo number comes from the file name, so entries can't
   be attached to the wrong photo. Each entry has a `caption` you can use to sanity-check it.
   If some photos fail, it says which: rerun them with `photo-inventory <id> --only 03,07`.
   When it's done: `listings inventory <id>`. If it says **rejected** (a photo missing or
   duplicated), rerun the missing ones with `--only`. This merges it into `review.inventory` (each item
   with its photo numbers) and fills `dishwasher`/`balcony`/`bathroom`/`floorplan`/`laundry`/
   `study_room`/`storage` only where they're still unknown, and only from high-confidence
   sightings. Then **spot-check**: open the full photo behind any hard-limit or preference
   field it set (dishwasher, balcony, bathroom) before you trust it.
   If the ad's photos changed since last time, ingest downloads them again: run `photo-inventory <id>` again too.
   Rooms that the user corrected on the page (`photo_rooms`) stay as they set them.
   While it runs, start step 5 on the text.

5. **Review:** run `listings brief <id>`. It prints the costs, dates, rules, amenities, the
   current eval and both descriptions in one go. Then look at the contact sheet with the Read
   tool (tiles are numbered 01, 02, … in upload order). **The tiles are small.** For any detail
   you can't make out (the dishwasher next to the sink, a tub behind a curtain, glazing frames,
   the floor plan's room labels), Read the full photo `data/photos/<id>/<NN>.jpg` (900 px). Do it
   for the kitchen photo whenever the dishwasher isn't obvious.

   **How deep to go:**
   - If `hard_fail` is empty, do the full review.
   - If it fails on commute, lease length or shared, do a short review. Set `notes` (the reason it fails,
     plus the 1–2 things that would matter if the limits were relaxed), `floorplan`,
     `dishwasher`, `balcony`, `bathroom` and `study_room`; they're cheap with the sheet open. Skip the rest.
     The user may relax the limits later, and `eval.score` is still computed for failed listings.

   **Not seen is not missing.** Photos can prove that something is there, never that it isn't: an integrated dishwasher
   looks like a cupboard door, and landlords forget to tick boxes. Use `false`, `none` or `washer_only` only when the
   text or the landlord says so. Otherwise it's `unknown` (`null` for the dishwasher), and we ask. This goes for every
   field.

   **Photos are the source of truth** for `balcony`, `bathroom`, `floorplan`, `dishwasher`,
   `study_room` and `condition`. Qasa's amenity flags and the landlord's text are often wrong or
   vague, so use them only as hints. If you can't see it in a photo and the text doesn't state it
   clearly, the answer is `unknown`. Never infer from the amenity list alone. Name the photo
   number you used in `notes` (e.g. "glazed balcony, photo 07").

   Write it with `listings review <id> '<json>'`. The JSON is merged into `.review`, `eval` is
   recomputed, and the updated report block is printed. Keys:

   | key | value |
   |---|---|
   | `nickname` | always: a short English name they'll recognise the home by, at most 32 characters, unlike the others'. Say what stands out in the photos or the home ("Attic with skylights", "Yellow kitchen, big windows"), not the street. |
   | `floorplan` | true / false. Decide by **looking**: people upload floor plans as normal photos, so ignore Qasa's upload type. A floor plan is a line drawing of the rooms seen from above, often with m². A photo of a printed plan counts. |
   | `dishwasher` | `true` (seen in a photo, marked "DM" on the floor plan, or the text says "diskmaskin") / `amenity_only` (only the amenity list says so; open the full kitchen photos first) / `null` (nobody mentions it, even if the photos show a kitchen without a visible one) / `false` (**only** if the text or the landlord says there is none). Only `false` can reject (if `musts.dishwasher` is on). `amenity_only` and `null` pass, lose points and go on the to-ask list. |
   | `laundry` | A must if `musts.laundry` is on: a washer **and** dryer in the flat, or a shared laundry room (*tvättstuga*). Use the first that applies: `washer_dryer` (both seen in the flat or stated in the text; a combined *kombimaskin* counts) / `shared_room` (stated in the text, or the amenity `shared_washing_area`, which is accepted because these rooms are rarely photographed) / `washer_only` (a washer in the flat, and the text rules out a dryer and a shared room) / `none` (the text says there's none) / `unknown`. `washer_only` and `none` can reject the home, so use them only when it's stated. A washer in the photos with nothing said about a dryer or a shared room is `unknown`: it goes on the to-ask list. |
   | `balcony` | `glazed` / `open` / `patio` / `none` / `unknown`. Glazed (*inglasad balkong*) means window frames or sliding glass close the balcony up to the ceiling. A glass or plastic *railing* alone is `open`. Glazed scores higher. The amenity "balcony" doesn't say which; only a photo does. No balcony photo = `unknown`. |
   | `bathroom` | `shower` (a separate shower: cabin, glass walls or shower corner; also when there's a tub elsewhere) / `shower_over_tub` (you stand in the bathtub to shower, usually with a curtain) / `bathtub` (a tub with no shower) / `unknown`. If there are several bathrooms, record the best one. Decide from the bathroom photos and the text ("dusch", "badkar"); the amenity "shower" alone isn't proof. No bathroom photo and no text means `unknown`. |
   | `included` | `{electricity, heating, water, internet, tv, parking}`. Each is `included` / `extra` / `extra:<SEK>` (only when an amount is stated) / `unknown`. Read the "additional costs" line **and** the description (Swedish: "el ingår", "värme och vatten ingår", "bredband ingår"). Nothing said = `unknown`; don't guess. |
   | `extra_costs_est` | SEK per month **on top of** `monthly_total` for things not included. Use the amount when it's stated; otherwise estimate electricity at about 300 SEK (≤50 m²), 500 SEK (≤80 m²) or 700 SEK (larger), and internet at 300 SEK, whenever that item isn't confirmed `included` (`unknown` counts as not included; better to overestimate). Heating and water are almost always in Swedish rent: don't add them unless the text says they're extra. It's shown to the user but doesn't count toward the target rent. Use 0 when everything is included. |
   | `study_room` | true / false / unknown. Scores only if `home.want_work_room` is on. A desk in the bedroom or living room doesn't count. True if there's a room that could be an office **besides** the bedroom in use, whatever it's furnished as now (a 2nd bedroom, a guest room, a large alcove with a door). Use `bedrooms`, the floor plan and the photos. A 1-bedroom flat is false unless the plan shows another closable room. |
   | `storage` | `in_unit` (walk-in closet or storage room) / `cellar` (*förråd*, *källarförråd*, *vindsförråd*) / `both` / `none` / `unknown`, from the text and photos. The amenity `storage` alone = `unknown`. |
   | `landlord_reason` | why they rent it out, quoted or closely paraphrased from the text, e.g. "moving abroad for work". `""` if not stated. Never invent one. |
   | `lease_outlook` | `long` (until further notice **and** the text gives a reason that points to years, e.g. moving abroad for work, bought another home; put that reason in `landlord_reason`, or the +2 isn't given) / `fixed` (a stated end date, or the text says it's temporary: "while we are away 1 year") / `unknown` (everything else, including "until further notice" with no reason or a shaky one such as trying out living with a partner) |
   | `condition` | `new` (renovated in the last ~3 years or looks unused: "nyrenoverad", "nytt kök") / `good` (clean, modern, no visible wear) / `worn` (dated kitchen or bathroom, visible wear) / `unknown`. Judge from the kitchen and bathroom photos first. |
   | `application_ask` | what the landlord wants in a first message, briefly (e.g. "who, occupation, income, move-in date, length"). The contact skill uses it. `""` if nothing is asked. |
   | `exact_address` | only if the text or photos reveal it (e.g. "Storgatan 1") |
   | `notes` | On the ground floor, say whether it's sheltered or right by a street or path (see criteria.md). 2–4 sentences: layout, condition, area, transit, and what the landlord asks a message to contain |
   | `to_check` | list of extra things **the user** must verify or ask the landlord, which you couldn't settle from the photos or text (e.g. "photo 06: is that a tub behind the curtain?"). The tool already adds the standard ones (dishwasher unseen, balcony not visible, electricity not stated, move-in date, study room), so don't repeat those. |
   | `red_flags` | short strings: price far below the "similar rent" insight, a demand to move off the platform, photos that don't match the text, a clause that we could have to leave at very short notice (e.g. 2 weeks). `[]` if none. **−3 points each**, so state the evidence. |
   | `registration` | `true` / `false` / `unknown`: can we register the address there (*folkbokföring*, "folkbokföra sig", "skriva sig")? A must if `musts.registration` is on. `false` only if the text says no. Nothing said = `unknown`, which goes on the to-ask list. |
   | `tenants_ok` | `true` once the landlord has said that everyone moving in is fine, when Qasa allows fewer tenants than `people` in `config.json`. Leave it out otherwise. |
   | `for_sale` | `true` if the text says the home is or will be for sale ("till salu", "ska säljas", "estate agent", viewings for buyers). It **rejects** the home. Leave it out otherwise. |
   | `translation` | the whole ad in English, only when it's in Swedish and Qasa's English version is missing or drops part of it. The web page shows it, marked as Claude's. Leave it out otherwise. |
   | `asks_prepayment` | `true` only if the landlord asks for money before a viewing. It **rejects** the home. Qasa's own deposit and service fee don't count. Leave it out otherwise. |

6. **Report:** `listings review` already printed the finished block. Paste that last one as is
   (`listings report <id>` prints it again if needed).
   When you've done several listings, end with `listings show`, the overview table: passing
   listings first, by score. Failed ones are marked ✗ and keep the score they would have.

## The verdict is the user's

Which lane a reviewed home goes to (Top, Good, Backup, Rejected) is the user's decision, usually made on the web page.
Write it only when they state an opinion here in the chat ("I like this one", "no, too dark"), using
`listings move <id> <top|good|backup|rejected> "<their words>" --us`. Never infer it yourself. `listings todo`
lists what the user still has to check for every listing that's in play.

## Data notes

- `facts.monthly_total` already includes Qasa's service fee. The target rent (`home.target_rent`) applies to it
  alone (−1 per extra 1,000, never a reject); estimated extras don't count toward it.
- `.commute` (not `.facts`) holds the SL result for the next normal Tue–Thu (`commute.date`), in the morning window of `config.json`, door to door to
  the place in `work`, all walking included. `gap_max_min` measures how often there's a trip, which matters
  more to the user than one fast trip.
- `.commute.back` is the trip home, in the evening window, with the same fields. The two ways can differ a lot (a change,
  a direct bus only one way, long gaps): **always look at both, and say so when the trip home is clearly worse** (another
  change, 10+ min slower, gaps over 20 min). The score uses the worse of the two ways (labels starting "way home:" mean that one counted). `wait` in `typical_rides` is the longest wait
  at that change on the typical route.
- If the first or last walk is much longer than the distances in `facts.nearby_stops` or the ad suggest, SL is taking the long way round
  from the pin. Find the street's own point (`stop-finder` in `tools/commute`), save it as `listings review <id> '{"start_at": [lat, lon]}'`,
  run `listings commute <id>` again, and say so in the notes.
- SL doesn't know the local buses in Uppsala (UL). If a home there gets a very long trip or none, say in the notes that the bus isn't
  counted, and tell the user: don't call it too far.
- `listings commute <id>...` checks both ways again (all homes without ids: about 5 minutes, run it in the background).
- The map pin is rounded by Qasa to ±50 m and the street number is hidden. That's fine for the
  commute. "Contact" only opens a message box. **Never type or send there.**
- To change a limit, edit `config.json` **and** `criteria.md`; to change the points, `evaluate()` in `tools/listings` **and**
  `criteria.md`. Then run `listings eval`.
- `listings show <id>` prints the full entry. `jq` works directly on `listings.json` (an array of
  objects keyed by `qasa_id`).
