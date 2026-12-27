---
name: setup
description: First-time setup, or a later change of the user's situation. Interviews the user and writes config.json, criteria.md, about-us.md and TODO.md from the templates. Use when one of those files is missing, when the user asks to get started or personalize the project, or when their work, budget, dates or musts change.
---

# Set up the home hunt

The tools work for homes around Stockholm: the commute comes from SL, the public transport there. In Uppsala county SL knows the
commuter train but not the local UL buses, so trips that need one come out far too long, or not at all. If the user works or wants to
live there, say so before anything else, and suggest `musts.commute` false. The rest of Sweden isn't covered.

The user may never have seen a config file: talk about their home hunt, not about the files. Ask a few questions at a time, offer
the template's value as the default, and accept "don't know yet". Never invent an answer.

1. **Copy what's missing** from `templates/` to the project root: `config.json`, `criteria.md`, `about-us.md`, `TODO.md`. Never
   overwrite one that exists. The copies are gitignored; the templates stay as they are.
2. **What they're looking for:**
   - How many people, and where they work or study. Find the coordinates with `commute "<address>"` (`coord` in the output) and check
     the place with the user: every commute is measured to that point. If they have no fixed place, use the part of town they want
     to be near, set `musts.commute` to false so it only counts as points, and say so in `criteria.md`
   - When they leave home and work, and how long a trip is still fine, with and without a change
   - Rent they'd like to pay and the most they'd look at; the size that feels right and the smallest they'd look at; rooms
   - Move-in dates and how long they want to stay
   - Where to search: the counties in `search.regions`, or only one of them
   - Whether a room to work in, besides the bedrooms in use, matters (`home.want_work_room`). For flatmates or a family it's
     usually false, because every bedroom is in use
   - What they think of the ground floor, and what doesn't matter to them (the last two sections of `criteria.md`)
   - Which are musts: a commute within the limits, furnished, dishwasher, laundry, registering the address (*folkbokföring*). Explain the last one if they're new
     to Sweden
3. **Write `config.json`** (keep the keys of the template; `null` for a date they don't have), then make `criteria.md` say the same in
   words, and remove its "This is a template" note and every [square bracket]. Anything that isn't a setting but matters to them goes in `criteria.md`.
4. **About them,** for messages to landlords: go through `templates/about-us.md` section by section. Ask what must stay private.
   Ask for one or two messages they've written themselves, for "How we write". Leave no [square brackets] in their copy: what
   isn't known goes under "Not known yet".
5. **The skills:** search `.claude/skills` for "**Personalize:**" and go through those points with them. Personal facts don't go in the
   skills, which are tracked by git: they go in the files above.
6. **Check it works:** `commute "<some address>"` prints a trip to the right place, `search url` prints an address with their limits, and
   `homes status` says the page is running. If homes are already saved, run `listings eval`. If anything under `work` or
   `commute` changed, run `listings commute` instead (it measures every trip again, and the score with it), then `search add` without a
   file, for the homes not opened yet.
7. **Chrome:** they need to be logged in to qasa.com, with remote debugging switched on (see README.md). Check that `list_pages`
   works.

Finish by telling them what you set, in plain words, and that "find homes" starts the first search.
