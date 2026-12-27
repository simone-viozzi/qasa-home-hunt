# qasa-home-hunt

Look for a rental home in the Stockholm and Uppsala area with [Claude Code](https://claude.com/claude-code). Claude searches
[Qasa](https://qasa.com), checks each home against what you want, measures the trip to work, and drafts messages to landlords.
You decide which homes you like, and Claude is told never to send anything without your OK.

![The homes waiting for a decision](docs/cards.png)

*The names, texts and trips in the screenshots are invented, and the photos are blurred.*

## What it does

- **Searches** Qasa with your limits and opens only the homes that look promising
- **Reviews** each one: reads the ad (also in Swedish), looks at every photo, and notes what's missing or suspicious
- **Checks the commute** both ways with the journey planner of SL, Stockholm's public transport: how long, how many changes, how often
- **Scores** the homes, so they're easy to compare
- **Shows them on a page on your computer**, where you sort them into lanes, compare them and write notes
- **Drafts messages** in your own style. You edit and approve them on the page, then tell Claude to send them
- **Prepares calls and viewings**, with the questions that are still open

| One home | Lanes |
|---|---|
| ![One home, with its score and commute](docs/home.png) | ![All homes in lanes](docs/lanes.png) |

A draft waits under the conversation until you approve it:

![A drafted reply, with Reject and Approve buttons](docs/draft.png)

## What you need

- **Linux**, with [Nix](https://nixos.org/download/) ([flakes switched on](https://wiki.nixos.org/wiki/Flakes)) and
  [direnv](https://direnv.net/) ([hooked into your shell](https://direnv.net/docs/hook.html)). They bring all the other tools, without
  installing them on the rest of your computer
- **A Claude account** that works with Claude Code. Reviewing homes uses your plan or API credit: the cheap models do most of
  the work, and Opus writes the messages
- **Google Chrome 144 or newer**, logged in to Qasa
- **A Qasa account**
- **A home hunt around Stockholm.** The commute check only knows SL. In Uppsala county that means the commuter train (Knivsta, Uppsala
  Central), not the local UL buses, so homes farther from a station look worse than they are. The rest of Sweden isn't covered

## Start

```sh
git clone https://github.com/simone-viozzi/qasa-home-hunt
cd qasa-home-hunt
direnv allow        # the first time it downloads the tools, which takes a while
```

In Chrome, open `chrome://inspect/#remote-debugging` and allow remote debugging, so Claude can use the browser. While it's on, Claude
can see and use everything you're logged in to there, so switch it off when you're done.

Then start `claude` in the folder and write:

> set up the project

Claude asks where you work, what you can pay, what you can't live without and what landlords may know about you, and writes the
answers down. After that:

| Write | What happens |
|---|---|
| `find new homes` | Searches, and reviews the best ones |
| `check this one: <Qasa link>` | Reviews one home |
| `write to the ones in Top` | Drafts messages, for you to approve on the page |
| `who hasn't answered?` | Shows the open conversations |

The page is at <http://127.0.0.1:8420>. Only your own computer can open it. `homes start`, `homes stop` and `homes status` control it.

## Make it yours

**Everything here is a template and has to be personalized.** The defaults are examples: a workplace at Stockholm Central Station,
one person, 15,000 kr a month. "Set up the project" goes through all of it with you. You can also edit the files yourself, or ask
Claude to ("raise my budget to 17,000").

| File | What's in it |
|---|---|
| `config.json` | The numbers the tools use: where you work, rent, size, dates, how long a trip may be, what's a must |
| `criteria.md` | What makes a good home, in words. Claude reads it when it judges one |
| `about-us.md` | What landlords may be told, what stays private, and how you write |
| `TODO.md` | What's in progress, so a new chat knows where you left off |
| `.claude/skills/` | How Claude does each job. The parts to adapt are marked **Personalize:** |

The first four are created from `templates/` during setup. What you may want to change in the skills:

- **`find-homes`**: how good a home must look before it's opened
- **`evaluate-listing`**: extra things to look for in the photos and the text
- **`contact-landlord`**: tone, length and language of the messages, and whether to move to WhatsApp

No fixed workplace? Give Claude the part of town you want to be near, and say the commute isn't a must. Then it only counts as points.

To change how many points something is worth, edit `evaluate()` in `tools/listings`.

## Your data

Your answers, the homes, the photos and the conversations with landlords stay in this folder, and git ignores them, so they don't end up
in a public copy by mistake. That also means git doesn't back them up. What Claude reads, it reads through Anthropic's service, and
the commute check sends SL the location of each home and of your workplace.

## Good to know

- This is a personal project, not connected to Qasa, SL or Anthropic. If Qasa changes its site, parts of it can stop working
- **Qasa doesn't allow systematic scraping.** The skills are written to go slowly, open few homes and search only when you ask. Keep it
  that way: how you use it is your responsibility, and so is following Qasa's terms
- **Claude works in your own browser, logged in as you.** Asking before it sends is a rule in its instructions, not a lock, so keep an
  eye on it
- Claude can be wrong about a photo or an ad. Check what matters before you sign or pay
- Never pay before a viewing, and keep the contract and payments on Qasa

## What's inside

| Folder | |
|---|---|
| `tools/` | `search`, `listings`, `commute`, `photo-inventory` and `homes`: the commands Claude runs. Each one explains itself with `-h`, except `homes` |
| `web/` | The page: a small Python server and plain JavaScript |
| `templates/` | The example files that setup copies |
| `data/` | Photos, saved pages and conversations. Empty until you start |

## Licence

Copyright (C) 2026 Simone Viozzi. [GNU AGPL v3](LICENSE): you can use, change and share it, but if you share it, or let others use your version over a network, you
must share your source code under the same licence. `web/vendor/` holds [noUiSlider](https://github.com/leongersen/noUiSlider), which
has its own MIT licence.
