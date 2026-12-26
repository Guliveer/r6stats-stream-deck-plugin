# R6 Stats for Stream Deck

**Your Rainbow Six Siege numbers, live on your deck.**

![Stream Deck keys showing K/D, win rate, RP, kills and a match score](docs/preview/keys.png)

K/D, KPM, RP change, win rate, kills, deaths, matches, headshot percentage and your current W/L streak — straight from
[Stats.CC](https://stats.cc), on a key, kept fresh while you play. Every key chooses its own statistic,
period and playlist, the Stream Deck Neo info bar shows the rank you are grinding for, and two more
actions put your last match and your profile one press away.

![Stream Deck 7.6+](https://img.shields.io/badge/Stream%20Deck-7.6%2B-6c5ce7)

One plugin folder. No backend, no local server, no database, no account, no API key — the plugin talks
directly to the Stats.CC Siege API and keeps its own cache.

## Install

1. Open the **[latest release](https://github.com/Guliveer/r6stats-stream-deck-plugin/releases/latest)**.
2. Under **Assets**, download **`com.guliveer.r6stats.streamDeckPlugin`** — the plugin file, not the
   source archives.
3. Double-click it. Stream Deck installs it and **R6 Stats** appears in the actions list.

Nothing to unzip, nothing to sign up for. You need the Stream Deck app 7.6 or newer on the same machine.
If double-clicking does nothing, start Stream Deck and try again — an installed plugin shows up under
**Stream Deck → Preferences → Plugins**.

## First key in two minutes

1. Drag **R6 Statistic** onto any key.
2. In the key's settings, search your Ubisoft username under **Plugin defaults** and pick your profile.
   That one search feeds every key, the info bar and the link keys.
3. Choose the statistic, period and playlist for this key. It starts refreshing on its own.

Adding **R6 Last Match**, **R6 Profile Link** and **R6 Rank (Infobar)** needs no extra configuration:
they reuse the player you just selected.

## Why this one

- **No sign-up, no API key, no server.** Install the file and search your username. That is the whole
  onboarding.
- **Your deck, your layout.** Each key owns its statistic, period, playlist, colours and motion — one key
  can chase your ranked RP while the next shows win rate over the last week.
- **No fake numbers.** When there is nothing to show, the key says so (`NO MATCHES`, `NOT RANKED`,
  `HISTORY LIMIT`) instead of printing a confident `0`.
- **Quiet when nothing changed.** A key repaints only when its image actually differs, and motion stops
  the moment the value settles.
- **Private by default.** No analytics, no telemetry, no third-party scripts; the plugin only talks to
  Stats.CC.

![Keys showing setup, no matches, rate limit and offline states](docs/preview/states.png)

## What you get

| Action                | What it does                                                                                                                                                                                                                                                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R6 Statistic**      | Any of sixteen metrics — including the current/peak rank (rank icon with rank name and/or RP), the season's current/peak RP, and your most played attacker or defender (operator icon with K/D, winrate and rounds played cycling, plus the playlist label) — per key. Three display styles, seven periods and a playlist filter. |
| **R6 Last Match**     | K/D/A, result, score, RP, map, mode or match duration from your latest match, with optional auto-cycling.                                                                                                                                                                                                                         |
| **R6 Profile Link**   | Opens your Stats.CC or Tracker Network profile, with the site logo, your avatar or your rank.                                                                                                                                                                                                                                     |
| **R6 Rank (Infobar)** | The Neo info bar: rank icon and rank name on top, with ticked K/D, Winrate and RP gained/lost statistics cycling on the bottom line (each shown with its period), plus playlist selection, custom colours and alignment.                                                                                                          |

Also included:

- **Per-key everything:** statistic, period, playlist (Flex, Solo/Duo, Legend, Any Ranked, Quick match,
  Unranked or all), display style, gauge range, background colour, refresh override, click behaviour and
  an optional player/platform override. **Any Ranked** rotates any statistic between the ranked boards, at
  a per-key interval of 3–60 seconds (5 by default), and every face names the playlist on screen
  (`24H · FLEX`, `24H · S/D`, `24H · LEGEND`; rank keys show the board in their label).
- **Gauge ring:** any single-number metric on a ring, against the last 7 days, 30 days, the season, all
  time or your own minimum and maximum.
- **Restrained motion:** gauge sweeps, counting values and a one-frame change tint. **Full**, **Subtle**
  or **Off**.
- **Shared, cached API access:** one client and one cache for all keys; identical requests are merged.
- **Native property inspector** with profile search, validation and feedback for every failure mode.

## Requirements

| Requirement                | Version / detail                                                         |
| -------------------------- | ------------------------------------------------------------------------ |
| Stream Deck app            | 7.6 or newer (SDK 3 plugin; Neo info bar support needs 7.6)              |
| Device                     | Any key-based Stream Deck, including Stream Deck Neo (the target device) |
| Node.js (development only) | 24                                                                       |

## Development

```bash
npm install
npm run link      # registers the plugin folder with Stream Deck (once)
npm run watch     # builds on change and restarts the plugin in Stream Deck
npm test          # unit tests, no API key needed
```

For an opt-in check against the live Stats.CC API, run the following command.
Anonymous requests are currently accepted; optionally set `STATS_CC_API_KEY` to an
application key with the `profiles` and `matches` scopes if you have one. For a sandbox key, both
sample profiles must also be listed in that application's test-profile allowlist:

```bash
STATS_CC_LIVE=1 npm run test:live
```

In PowerShell:

```powershell
$env:STATS_CC_LIVE = "1"
npm run test:live
```

The live smoke tests cover the API configuration and the sample profiles
Heenull.FLM and SkittIz. They are separate from the offline test suite and are
not run by CI unless explicitly enabled.

Every setting, calculation, rendering detail, known limitation and the release process live in
**[docs/reference.md](docs/reference.md)**.

## Privacy

The only API destination is `https://api.stats.cc`; avatars come from Stats.CC or Ubisoft's public avatar
CDN. The plugin stores no credentials, keeps only your platform, selected profile and refresh interval in
Stream Deck's settings, and sends no analytics or telemetry. Details are in
[docs/reference.md](docs/reference.md#privacy-and-security).
