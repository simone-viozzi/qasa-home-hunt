# Home hunt

Finding a rental home in the Stockholm or Uppsala area on Qasa, writing to landlords, and following up. "The user" below is
whoever is looking for a home: one person or several.

- **Not set up yet?** If `config.json`, `criteria.md` or `about-us.md` is missing from the project root, run the `setup` skill
  before anything else. The files in `templates/` are examples: never treat them as facts about the user, and never edit them
  with the user's own details.
- **Read `TODO.md` first:** what's in progress, what's next and what's still to ask. Write things down as you go: decisions and
  rules in the file they belong to, open work in `TODO.md`. The chat gets summarised and forgotten, the files don't.
- **Skills:** `setup` (once) → `find-homes` (search) → `evaluate-listing` (one home) → `contact-landlord` (messages).
- **Rules and facts:** `config.json` (the numbers and the musts, read by the tools), `criteria.md` (the same in words, plus
  everything a number can't say) and `about-us.md` (what landlords may be told). Keep `criteria.md` and `config.json` in step.
- **Commands** run in the nix shell, from the project root: `DIRENV_LOG_FORMAT= direnv exec . <cmd>`. New tools go in
  `flake.nix`, never installed globally.
- **Chrome** is connected through `chrome-devtools`: it's the user's own, logged-in browser. Work in tabs you open yourself and
  close them after. Never touch a tab with an unsent message in it.
- **Never send a message to a landlord without the user's approval of the exact text.** Never apply, sign or pay.
- **Drafts to landlords go on the page, not in the chat:** `listings draft <id> <file> --note "<what to know>"`. The user edits and
  approves them there. Send only when the user says so in the chat, and only text that `listings draft <id>` shows as APPROVED.
  WhatsApp messages (`--whatsapp <phone>`) are always sent by the user, never by you.
- **Calls and viewings** are on the page too (http://127.0.0.1:8420/#calls): book one with `listings call`, with a brief of what
  to ask. The user writes the answers there; `listings calls` shows them. Read them before you write to that landlord again.
- **Use cheap models for the bulk work:** Haiku for photos, Sonnet sub-agents for opening and reviewing homes.
  Messages to landlords are written by Opus.
- **Lanes:** every reviewed home is in one lane: To decide, Top, Good, Backup, Waiting, Talking, Rejected or Gone
  (`listings lanes`). **To decide → Top / Good / Backup / Rejected is the user's call:** move a home there only when they say so,
  with their words: `listings move <id> <lane> "<why>" --us`. **You move homes between the working lanes** (Waiting, Talking,
  Gone), which `listings track` and `listings messages` do by themselves. Messages are drafted from Top first, then Good. The
  list of lanes is `LANES` in `tools/listings`.
- **Web page to look through the homes:** http://127.0.0.1:8420, code in `web/`. The nix shell starts it by itself;
  `homes start | stop | restart | status` (log: `data/web.log`). `homes restart` after editing `web/server.py`; the other files
  are picked up by themselves. It saves to `listings.json` too, so **change that file only through `tools/listings`**, never by
  hand or with jq: a change outside its lock can wipe out the user's.
- **Never show or open a home that isn't fully reviewed,** or one already dealt with (contacted, said no, gone), unless the user
  asks for it by name.
- **Names and notes:** call a home by its nickname with the street after it: "Yellow kitchen, big windows (Storgatan)". The user can
  rename it and write notes on its page (`ours` in listings.json): read those notes (`listings brief`, `listings report`) before
  you judge a home or write to its landlord, and never change them yourself unless asked (`listings note`).
- **Links they paste** from the page: `#home/<id>` is one home, `#compare/<id>,<id>` the ones being compared.
- **Privacy:** the user's files, homes and conversations are gitignored. Never force them into a commit, and never put personal
  details in a file that is tracked. New tracked files must be `git add`ed, or nix doesn't see them.
