---
name: find-homes
description: Search Qasa for new homes that fit the user's criteria, rank them from the results page, and have cheap sub-agents open and review only the best. Use when the user wants to search, look for new homes, or check what's new since last time.
model: sonnet
---

# Find new homes

The idea: rule out most homes from the results page alone, open only the best few, and let cheaper models do
that work in parallel. **The main session only coordinates.** It never opens listings, looks at photos or reads
descriptions itself.

Run commands from the project root (`<root>` below: the folder with `CLAUDE.md`, as an absolute path) as
`DIRENV_LOG_FORMAT= direnv exec . <cmd>`. If `config.json` is missing, run the `setup` skill first.

## Rules for Qasa

- Open the good homes together, each in its own tab, with a short random pause between openings (about 0.3 to
  1.5 seconds). One agent does all the opening. If Qasa shows the "Vercel Security Checkpoint", stop opening, let
  it clear, and do the rest more slowly.
- Qasa prohibits systematic scraping: search only when the user asks, and open only homes that made the cut, never
  the whole results list.
- Per search: go page by page (newest first) and **stop at the first page where every home was already known**, usually page 1 or 2.
  A few seconds between pages.
- Open **every** home with an early score of 5 or more, and those of at least `home.good_m2` that score 4 or more (`search
  top 4`): the early score is rough, and good homes can start a little low. Go lower only if the user asks. Skip the review of
  a home with no photos or almost no text.
  **Personalize:** the two cut-offs. Raise them if too many homes come through, lower them if too few do.
- On a checkpoint, `wait_for` "homes" on a results page or "Monthly cost" on a listing (30 s). If it comes back,
  stop for today and tell the user.
- Nobody contacts a landlord from this skill. That's `contact-landlord`, with the user's approval.

## 1. Read the results (one Sonnet agent, together with step 2)

1. `search url <region>` prints the address with the user's filters; a page number can follow. Do this for each region under
   `search.regions` in `config.json`. Any place in it counts if the trip fits, and the trip is checked with SL. Newest homes come
   first. Open the address in a new background tab (`new_page`).
2. `evaluate_script` with `sourcePath` `<root>/tools/qasa-search.js`, `filePath`
   `<root>/data/search/<YYYY-MM-DD>-<region>-p<N>.json`, `waitForStableDom` false.
3. `search add data/search/<file>.json`: ranks the homes. It rules out late starts, short leases and long
   commutes, flags suspiciously cheap homes, and says if a rented-out home the user liked is **BACK ON THE MARKET**.

## 2. Open the best (the same Sonnet agent)

`search top 4` lists the unopened homes, best first; keep the ones that make the cut above. Open them all with `new_page`
(`background: true`), pausing briefly between them, then for each tab do steps 2–3 of the `evaluate-listing` skill (extract, `listings ingest …
--source search`) and close it. Nothing else: no photos, no review. The agent replies only with the ids that worked, and any that are gone or
failed.

## 3. Review (one Sonnet agent per home, all in parallel)

No browser needed: everything is on disk. Start all of them in one message. Prompt:

> Review one home for a rental search. Project root: <root>. Follow steps
> 4 to 6 of .claude/skills/evaluate-listing/SKILL.md for listing <id>, and criteria.md. The listing is
> already fetched and ingested, so skip steps 1 to 3 and the browser setup. Don't use the browser, don't
> contact anyone, don't change any file except through the `listings` and `photo-inventory` tools.
> Reply with at most 60 words: the score, the best thing, the worst thing, and anything that looks wrong.

The photos are read by Haiku through `photo-inventory`. `listings.json` is locked while it's being written, so
parallel agents are safe.

## 4. Report (main session)

**Never show or open a home for the user before its full review is done.** If they ask about one that wasn't
reviewed, review it first, then show it with what you found.

A reviewed home is in the To decide lane by itself, and shows up as new on the web page (http://127.0.0.1:8420).
Run `listings lanes decide`, and check the replies against it. Then tell the user, best first:
- at most 5 new homes: link, rent, size, commute, score, the best and worst thing about each
- that the rest is on the page
- what's back on the market
- how many homes were seen, ruled out and opened

They sort the homes on the page. If they answer in the chat instead, save it with
`listings move <id> <top|good|backup|rejected> "<their words>" --us`, and never choose for them. The reasons they gave
for rejecting homes (`listings lanes rejected`) tell you what to avoid.
`search skip <id> "<reason>"` hides a home that was never opened.

## Notes

- In Uppsala county SL knows only the commuter train, not the UL buses. When homes there are ruled out by the commute, say so.
- The early score is rough: it knows only the card (rent, size, dates) and the street's commute. The real score
  comes from `listings`.
- The highest rent, smallest size and fewest rooms to search for are under `search` in `config.json`. The hard limits are there too.
