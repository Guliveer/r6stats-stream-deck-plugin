# R6 Stats for Stream Deck

**Your Rainbow Six Siege numbers, live on your deck.**

![License: MIT](https://img.shields.io/badge/license-MIT-2f855a)
![Stream Deck 7.6+](https://img.shields.io/badge/Stream%20Deck-7.6%2B-6c5ce7)

K/D, RP change, win rate, kills, deaths, matches and headshot percentage — straight from
[Stats.CC](https://stats.cc), on a key, kept fresh while you play. Every key chooses its own metric,
period and playlist, a Stream Deck Neo info bar shows the rank you are grinding for, and two more
actions put your last match and your profile one press away.

One plugin folder. No backend, no local server, no database, no account, no API key — the plugin talks
directly to the Stats.CC Siege API and keeps its own cache.

<!--
Screenshots (add real captures before publishing):
![Stream Deck Neo with five statistic keys](docs/screenshots/deck.png)
![Per-key settings](docs/screenshots/key-settings.png)
![Stats.CC account settings](docs/screenshots/account-settings.png)
-->

## Install from the Release

1. Open **[Releases](https://github.com/Guliveer/r6stats-stream-deck-plugin/releases)** and take the
   newest one.
2. In its **Assets** list, download **`com.guliveer.r6stats.streamDeckPlugin`** — the plugin file, not
   the source archives.
3. Double-click the downloaded file. Stream Deck installs it and **R6 Stats** shows up in the actions
   list.

There is nothing to unzip and nothing to sign up for. You only need the Stream Deck app, version 7.6 or
newer, running on the same machine. If double-clicking does nothing, start Stream Deck and try again —
an installed plugin appears under **Stream Deck → Preferences → Plugins**.

## First key in two minutes

1. Drag **R6 Statistic** onto any key.
2. Open the key's settings, type your Ubisoft username under **Plugin defaults**, press **Search** and
   pick your profile. That one search feeds every key, the info bar and the link keys.
3. Pick the statistic, period and playlist for this key. It starts refreshing on its own.

That is the whole setup. Adding **R6 Last Match**, **R6 Profile Link** and **R6 Rank (Infobar)** next to
it needs no extra configuration: they reuse the player you just selected.

## Why this one

- **No sign-up, no API key, no server.** Install the file and search your username; that is the whole
  onboarding. Nothing to host, nothing to keep updated besides the plugin itself.
- **Your deck, your layout.** Each key owns its statistic, period, playlist, colours and motion, so one
  key can chase your ranked RP while the next one shows win rate over the last week.
- **No fake numbers.** When there is nothing to show, the key says so (`No matches`, `Not ranked`,
  `History limit`) instead of printing a confident `0`.
- **Quiet when nothing changed.** A key is repainted only when its image actually differs, and motion
  stops the moment the value settles.
- **Private by default.** No analytics, no telemetry, no third-party scripts; the plugin only talks to
  Stats.CC.

## What you get

- **One universal action, many keys.** Add “R6 Statistic” as often as you like; each key keeps its own
  metric, period, playlist, refresh override and display style. Changing one key never affects another.
- **Eight statistics:** K/D, RP change, wins/losses, win rate, kills, deaths, matches played and
  headshot percentage.
- **Rank keys too:** any statistic key can show the current-season rank badge or the season's peak
  rank, with the rank name and its RP always written together into the key title.
- **Seven periods:** last 6/12/24 hours, today, last 7/30 days and the current season, which is resolved
  from Stats.CC reference data rather than guessed.
- **Playlist filter:** ranked, quick match, unranked or all playlists.
- **Shared, cached API access:** one API client and one in-memory cache for every key. Keys asking for
  the same profile, playlist and window share a single HTTP request, including concurrent requests.
- **Dynamic SVG keys:** dark, high-contrast rendering, a gauge-ring display, and marquee
  scrolling for text that is too wide, plus clear states for loading, missing configuration, missing
  key, errors, rate limits and periods without matches.
- **Neo info bar action:** “R6 Rank (Infobar)” shows the current-season rank with its artwork and RP,
  on a 232×50 layout with custom background, text and accent colours, optional icon, an optional RP
  line (the name grows when it is hidden), prefix label, left/centre/right alignment and pixel offsets for the
  text block. Artwork is always the current generation.
- **Last-match display:** a separate “R6 Last Match” key can show K/D/A, K/D, kills, deaths, assists,
  headshots, RP change, match score, result, map or mode, from any playlist, optionally auto-cycling
  through the selected fields.
- **Profile link keys:** “R6 Profile Link” opens your saved profile on [Stats.CC](https://stats.cc) or
  [r6.tracker.network](https://r6.tracker.network), with the site icon, the player's avatar or their
  current rank drawn on the key.
- **Per-action player and platform:** every key and the info bar can override the plugin default player
  and platform, so several players can share one deck page.
- **Per-key background colour:** any colour, or the default dark gradient.
- **Native property inspector** (HTML/CSS/JavaScript) with profile search, key validation and feedback for
  every documented failure mode.
- **No redundant repaints:** a key is only updated when its rendered image actually changes.
- **Restrained motion:** a gauge sweeps from its previous value to the new one, values count to their
  new number, and a changed value is tinted for a single frame. Motion is a short, cancellable
  flipbook; **Full**, **Subtle** and **Off** are one setting.

## Requirements

| Requirement                | Version / detail                                                         |
| -------------------------- | ------------------------------------------------------------------------ |
| Stream Deck app            | 7.6 or newer (SDK 3 plugin; Neo info bar support needs 7.6)              |
| Device                     | Any key-based Stream Deck, including Stream Deck Neo (the target device) |
| Node.js (development only) | 24                                                                       |

## Configuration

Configuration is split into two parts inside the action's property inspector.

### Default Plugin Settings (plugin-wide)

| Setting             | Meaning                                                                                                                            |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Platform**        | Ubisoft platform slug, loaded from `GET /v2/config` (`pc`, `playstation`, `xbox`).                                                 |
| **Player**          | Search by username, then pick the matching profile. The profile id and name are persisted.                                         |
| **Accent colour**   | Plugin-wide accent: **Rank colour** follows the rank's tier colour, or pick a custom colour. The info bar defaults to this accent. |
| **Animation**       | **Full motion**, **Subtle motion** or **Off** for gauge sweeps and value transitions on the keys.                                  |
| **Default refresh** | Seconds between refreshes (60–3600). Keys can override it.                                                                         |

The buttons **Save settings** and **Test connection** persist changes and validate them against
Stats.CC. Validation calls the profile endpoint and the match-history endpoint, so it checks the player
selection. There is no API-key field: Stats.CC is queried anonymously, and there is no time-zone field
either — every time (day boundaries for _Today_, match timestamps) uses the local clock of the computer
running Stream Deck.

### Per key

| Setting         | Values                                                                                             | Default        |
| --------------- | -------------------------------------------------------------------------------------------------- | -------------- |
| **Statistic**   | K/D, RP change, wins/losses, win rate, kills, deaths, matches, headshot %, current rank, peak rank | K/D            |
| **Period**      | 6h, 12h, 24h, Today, 7 days, 30 days, Current season                                               | 24 hours       |
| **Playlist**    | Ranked, Quick match, Unranked, All playlists                                                       | Ranked         |
| **Display**     | Value only, Label + value, Gauge ring                                                              | Label + value  |
| **Gauge range** | Last 7 days, last 30 days, current season, all time, or custom minimum / maximum                   | Last 7 days    |
| **Background**  | Any colour, or **Default** for the dark gradient                                                   | Default        |
| **Refresh**     | “Use plugin default” or 1/5/15/30/60 minutes                                                       | Plugin default |

Settings are persisted by Stream Deck as soon as they change.

**Current rank** and **Peak rank** turn the statistic key into a rank key: the face shows the season's
rank badge, and the plugin always writes the rank name together with its RP into the key's **Title**
(`Gold II · 3,612 RP`; for **Peak rank** the season's peak RP). As with the profile link keys the plugin
owns that field, so text typed into the Title field is replaced. These two statistics read the current
season's record, so the period and playlist settings do not apply to them.

**On click** picks what a click does: refresh the key (the default) or step to the next value of one
setting — **Statistic**, **Time range**, **Playlist** or **Display style** — in the plugin's documented
order (`K/D → RP change → …`, `24h → Today → …`). Stepping repaints from the cached data, so it costs no
request; only a step into the ring may need the range's match history the first time, and that answer is
cached afterwards. Presses give no success feedback; only a failed refresh raises the red alert badge.
For **Statistic** the order is yours: the inspector lists every statistic with up/down arrows, and that
order is what **Next statistic** walks through (unmoved statistics follow in the documented order).

**Gauge ring** replaces the plain value with a ring: a circle with a gap at the bottom (about a quarter
of the circumference), the value in the middle and the ends printed under the opening. Every statistic
that is a single number can be a ring — **K/D**, **RP change**, **Win %**, **Kills**, **Deaths**,
**Matches** and **HS %**. A wins/losses record and the two rank statistics have no single value, so they
keep their normal face and the style cycle skips the ring for them instead of repeating a step.
**Gauge range** picks where the ends come from — **Last 7 days**, **Last 30 days**, **Current season** or
**All time** — and both ends are the lowest and highest daily value of that statistic inside the _same_
chosen range, independent of the period the key shows. With **Custom minimum / maximum** you pin the ends
yourself; a custom range with only one end filled falls back to **Last 7 days**. When the chosen range
holds no usable day the ring is still drawn, empty, with `NO RANGE` under it, rather than silently
looking like **Label + value**.

### Motion

Stream Deck rasterizes an SVG when it is set and `setImage` does not accept animated formats, so the
plugin animates the way Elgato's guidelines describe: a short flipbook of complete SVG frames, at most
ten per second, only while a value is actually changing. There is no CSS, SMIL, GIF or video animation
on a key, and no animation runs for a static value.

- **Gauge sweep:** a new value moves the arc from the value already on the key to the new one with an
  ease-out curve, over about 500–700 ms. Both ends of the range stay fixed, so the arc never rescales
  mid-move; a changed range, statistic, period, playlist or display style paints once instead.
- **Value transition:** a numeric value counts to its new number with the same curve, over about
  300–500 ms. The last frame is always the exact formatted value, so an interrupted animation can never
  leave a rounded number on the key.
- **Change tint:** after a change, the value is tinted green (up) or red (down) for one 100 ms frame and
  then returns to the normal palette. RP change already carries its sign in the accent colour, so it
  skips the tint.
- **Stagger:** each key starts 0–130 ms after its update, derived from the action id. The delay is stable
  for a key, so neighbours never sweep in perfect sync and a repaint never changes the offset.
- **Interruption:** a newer value, a settings change, the key disappearing or the plugin shutting down
  cancels pending frames. A refresh keeps the last valid value on the key until fresh data replaces it.

**Animation** in the plugin defaults picks the level: **Full motion** (default), **Subtle motion** (same
frames, shorter and without the tint) or **Off** (data still updates immediately, with a single paint).
The setting is global because it is a comfort/accessibility choice, not a per-key design choice.

### Profile link keys (`R6 Profile Link`)

A press-only action that opens the player's profile in the default browser. It uses the same
plugin-wide Stats.CC account settings, so one search selects the player for every action.

| Setting     | Values                                    | Default   |
| ----------- | ----------------------------------------- | --------- |
| **Opens**   | Stats.CC profile, Tracker Network profile | Stats.CC  |
| **Graphic** | Site logo, Player avatar, Current rank    | Site logo |

**Graphic → Player avatar** draws the player's picture on the button instead of the site logo, cached in
memory for half an hour. **Graphic → Current rank** shows the bundled badge of the rank
from the player's current season record (the same artwork and cache as the info bar); an unplaced player
or a failed profile request shows the unranked badge. If the avatar or the rank cannot be resolved at
all, the site logo is used.

The caption is the key's **Title**, and the plugin owns it: every repaint writes the site name
(`STATS.CC` or `TRACKER`) with `setTitle`, so switching **Opens** renames the key and text typed into the
Title field is replaced. Styling (font, size, colour, alignment) and visibility stay under Stream Deck's
own title controls.

URLs are built from the saved profile:

| Site            | URL                                                                              |
| --------------- | -------------------------------------------------------------------------------- |
| Stats.CC        | `https://stats.cc/siege/{username}/{profile id}`                                 |
| Tracker Network | `https://r6.tracker.network/r6siege/profile/{ubi\|psn\|xbl}/{username}/overview` |

The Tracker platform segment follows the configured platform (`pc` → `ubi`, `playstation` → `psn`,
`xbox` → `xbl`). Without a selected player the key still shows its graphic and a press raises the alert
badge instead of opening a broken page. Both icons are bundled with the plugin and passed to Stream Deck
as the key image itself — nothing is fetched at runtime. (Stream Deck does not render bitmaps embedded
inside an SVG, so the icons are never inlined into the SVG.) Each icon is a 144×144 PNG with the artwork
inset to 112 px, so the logo does not touch the key edges.

### Neo info bar (`R6 Rank (Infobar)`)

A separate, display-only action for the Stream Deck Neo info bar. It shares the plugin-wide Stats.CC
account settings (platform, player, accent, default refresh) and adds:

| Setting             | Values                                                   | Default        |
| ------------------- | -------------------------------------------------------- | -------------- |
| **Background**      | Any colour                                               | `#10141B`      |
| **Text colour**     | Any colour, used for the rank name and the line below it | `#F5F7FA`      |
| **Accent**          | Rank tier colour (Copper…Champion) or a custom colour    | Tier colour    |
| **Prefix**          | Optional label shown before the rank points, e.g. `RANK` | Empty          |
| **Show rank icon**  | On / off; the text expands when the icon is hidden       | On             |
| **Lines**           | Rank name, RP or hidden for the top and the second line  | Rank / RP      |
| **Alignment**       | Left / centre / right                                    | Left           |
| **Name offset X/Y** | Moves the text block in pixels; clamped inside the bar   | 0 / 0          |
| **Refresh**         | “Use plugin default” or 1/5/15/30/60 minutes             | Plugin default |

Ranks come from the profile's `ranked_season_records` entry for `constants.slugs.current_season`, with
display names and tiers from `GET /v2/config`. An unplaced player shows `No Rank` and “Place this
season”. The info bar is not pressable, so errors and setup states are rendered as text on the bar.

**Lines** assign what each of the two rows shows, so the RP can sit on the big top line with the rank
name under it. Empty lines are closed up and the remaining text grows: with two lines they are 21 px and
15 px, and a single line fills the bar at 30 px.

Every colour has a **Default** button, the name offset has **Reset position**, and the accent offers
**Plugin default** (the plugin-wide accent), **Rank tier colour** and a custom colour.

Because Stream Deck only accepts a layout _path_, the info bar layout is generated from the settings
and written once per distinct combination into `layouts/dynamic/` inside the plugin folder. That is
what makes the pixel offsets, the growing name and the second line possible. If the folder cannot be
written, the plugin falls back to the static `layouts/rank-*.json` files.

### Last match (`R6 Last Match` key)

Shows the most recent match of the selected playlist, straight from
`GET /v2/profiles/{id}/matches?limit=1`:

| Field                        | Value shown                                    |
| ---------------------------- | ---------------------------------------------- |
| **Result**                   | `WIN`, `LOSS`, `DRAW`, `ABANDON`               |
| **Score**                    | Round score, e.g. `4:2` (the only round field) |
| **K/D/A**                    | `8/5/2`                                        |
| **K/D**                      | Two decimals (kill count without deaths)       |
| **Kills / deaths / assists** | Counts                                         |
| **HS**                       | Headshot count                                 |
| **RP**                       | `+87` / `-23` / `—`                            |
| **Map / Mode**               | Display names                                  |

- **Playlist** selects which queue the match comes from: all playlists, ranked, quick match or
  unranked.
- **On click** is the single choice for what the key does: refresh the data, step to the next selected
  field (no request, no success flash), or open the shown match on **Stats.CC** (`stats.cc/siege/matches/{match id}`) or
  **Tracker Network** (`r6.tracker.network/r6siege/matches/{match id}`). Before the first match has
  loaded every choice refreshes the key instead. Only a failed refresh raises the alert badge.
- **Auto-cycle** is a separate checkbox, independent of the click action: when on, the key rotates
  through the ticked fields every 3–60 seconds, repainting from the cached match, while a click keeps
  doing whatever **On click** says.
- **Fields** are a checkbox list with up/down arrows: the ticked order is the order **Step to the next
  field** and the **Auto-cycle** checkbox walk through, and the first ticked field is the one painted on
  the key.
- **Display** offers the same three faces as the statistic key: **Value only**, **Label + value** and
  **Gauge ring**. The ring covers **K/D**, **Kills** and **Deaths**: the match's value is placed in the
  daily range of the same statistic, so the ring answers “how did this match compare with my recent
  matches?”. **Gauge range** (Last 7 days by default, another preset, or custom ends) works exactly like
  the statistic key's, and the remaining fields keep the label layout.

### Player and platform overrides

Every action has a **Player for this …** section: enable the override, pick a platform, search for an
Ubisoft username and select the profile. The override is stored with that action instance and only
affects it; anything left empty falls back to the plugin default. The info bar, statistic keys, link
keys and last-match keys all support it.

## Supported statistics

All values come from data returned by Stats.CC for the selected profile, playlist and window.

| Statistic          | Calculation                                                                                  | Notes                                                                                                                                                                        |
| ------------------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **K/D**            | `kills / deaths` from `GET /v2/profiles/{id}/summary`                                        | Two decimals. With **zero deaths**, Stats.CC's own convention applies and the kill count is shown (`17`, not `17.00`).                                                       |
| **RP change**      | `rank_points_delta` from the same summary response                                           | This is the rank points gained or lost across ranked/Legend sessions that **started in the window**, as computed by Stats.CC. Nothing is reconstructed from local snapshots. |
| **Wins / losses**  | `wins` and `losses` from the summary                                                         | Rendered as `12W / 8L`.                                                                                                                                                      |
| **Win rate**       | `wins / matches * 100`                                                                       | `matches` counts wins, losses, abandons and draws, matching Stats.CC's own `wr` definition. One decimal.                                                                     |
| **Kills**          | `kills` from the summary                                                                     | Kills of opponents.                                                                                                                                                          |
| **Deaths**         | `deaths` from the summary                                                                    | Deaths by any cause.                                                                                                                                                         |
| **Matches played** | `matches` from the summary                                                                   | Wins, losses, abandons and draws.                                                                                                                                            |
| **Headshot %**     | `sum(player_summary.headshots) / sum(player_summary.kills) * 100` over matches in the window | Needs the match history: see [limitations](#known-limitations). Cancelled and voided matches are excluded.                                                                   |

The summary endpoint leaves forfeited matches out, so win rate, K/D and the other aggregates are
computed over the matches Stats.CC counts.

### Time periods

| Period                 | Window                                                            |
| ---------------------- | ----------------------------------------------------------------- |
| Last 6 / 12 / 24 hours | Rolling window ending now                                         |
| Today                  | From local midnight (the computer's time zone) to now             |
| Last 7 / 30 days       | Rolling window ending now                                         |
| Current season         | From the current season's `started_at` in `GET /v2/config` to now |

Window bounds are aligned to whole hours: the start is rounded down and the end rounded up, because
Stats.CC's summary endpoint normalises both bounds to the hour. The end is rounded up so the current
hour's matches are included. “Today” starts at the exact local midnight, including across DST changes.

### Playlist filter

- **Ranked** sends `playlist=<ranked playlist slug from config>`.
- **All playlists** sends no playlist parameter.

If a playlist's board does not track rank points (for example Quick Match), the RP Change key shows
`N/A` / “Not ranked” instead of a misleading `0`. The check reads `leaderboard.stats` from the config
response.

### Key rendering

Keys are drawn as 144×144 SVGs:

```
┌──────────────────────┐
│  ▬▬  K/D       24H   │   18 px label, period
│    ╭──────────╮      │   gauge ring with a gap at the bottom (optional display style)
│   │      1.42  │     │   value, font shrinks to its minimum
│    ╰──╮    ╭──╯      │
│  0.9           2.4   │   13 px gauge minimum and maximum
└──────────────────────┘
```

Typography is deliberately generous: 52 px value, 18 px label and 15 px caption in the default style,
with every run kept at 11 px or larger in the 144 px canvas. That matters because the same image is
shown on a 72 px key (Mini, standard) and a 96 px key (XL): 11 px in the canvas is still about 5.5 px
on the smallest hardware. Labels, captions and periods shrink only a little to fit; a value shrinks
down to 22 px. If a run is still wider than its area it is clipped and marquee scrolled by the plugin
(about 8 frames per second) instead of being squeezed, so nothing is cut off on the key.

The gauge's automatic bounds are recomputed from the matches of the selected period (daily values,
excluding cancelled and voided matches), so both ends always describe the same time range as the key.

States: `R6 STATS / SET UP`, loading (`…`), `— / No matches`, `N/A / Not ranked`,
`N/A / History limit`, and one specific view per error (`ACCESS / DENIED`, `ACCESS / LIMITED`,
`PROFILE / NOT FOUND`, `RATE LIMIT / WAIT 30S`, `OFFLINE / NO CONNECTION`, `TIMEOUT / STATS.CC`,
`STATS.CC / ERROR`, `BAD DATA / RESPONSE`). Overlong text shrinks to a minimum size and then scrolls
inside its area, so it cannot overflow the key.

## Stats.CC API notes

- Base URL: `https://api.stats.cc/siege` (see [the API reference](https://api.stats.cc/siege/docs)).
- Requests are anonymous: the plugin has no API-key setting and sends no credential. Stats.CC serves
  these routes anonymously for the browser-extension ecosystem, with a shared quota.
  `GET /v2/config` is cached for 15 minutes.
- Endpoints used: `GET /v2/config`, `GET /v2/profiles/search`, `GET /v2/profiles/{id}`,
  `GET /v2/profiles/{id}/summary`, `GET /v2/profiles/{id}/matches`.
- Types in `src/api/types.ts` follow the published OpenAPI document (v3.32.0). Responses are validated
  structurally; a shape change produces a clear error instead of broken math.
- Rate limits: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` and `Retry-After` are read
  from every response. A `429` is retried only when it asks for a wait of 2 seconds or less; otherwise
  the key shows the wait and the next refresh is scheduled for it (capped at one hour). Network
  failures, timeouts and `5xx` responses are retried once with a short backoff.
- Match history is keyset paginated with `before` and 20 matches per page.

## Known limitations

- **RP change attribution.** Stats.CC attributes rank-point changes to the ranked session's **start**.
  A session that began before the selected window is not counted, even if it continued into it. The
  plugin displays exactly what the API reports and never estimates the difference from current RP.
- **Hour granularity.** Because Stats.CC floors summary windows to the hour, a window can start up to
  59 minutes earlier than the exact instant requested. Rolling windows are aligned to the hour so the
  displayed period matches the returned data.
- **Headshot percentage and long histories.** Headshots require the match-history endpoint. The plugin
  pages back at most 10 times (200 matches) per request; if a window needs more, the key shows
  `N/A / HISTORY LIMIT` rather than a partial percentage. Short periods are unaffected. The gauge's
  automatic range also reads the match history of its period, so it shares that page cap; a custom
  minimum and maximum needs no extra request.
- **Gauge granularity.** Gauge bounds are daily values of the selected statistic, not a continuous
  series: a day is the smallest step. The range presets are independent of the key's period, so a
  24-hour key can still be placed against the last week, month or season.
- **All time and the page cap.** The All time preset reads as much match history as the plugin pages
  (up to 200 matches, the same limit as headshot percentages); it is the full history only for players
  with fewer matches in that window, and otherwise the most recent 200.
- **Forfeited matches.** Aggregates come from the summary endpoint, which leaves forfeited matches out.
  Headshot percentages exclude cancelled and voided matches explicitly.
- **Ranked-only RP.** Non-ranked playlists do not move rank points, so RP change shows `N/A` there.
- **No local storage of statistics.** Nothing is written to disk; a restart starts from a cold cache.
- **Anonymous quota.** Every request draws on Stats.CC's shared anonymous quota, because the plugin has
  no API-key setting. The plugin copes with the resulting `429` responses by waiting and retrying, so
  frequent refreshes and several keys on one page are the cases where the shared quota can run out.
- **No offline mode.** Without a network connection, keys show the offline state.

## Troubleshooting

| Symptom                               | Cause and fix                                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Key shows `R6 STATS / SET UP`         | No player selected yet. Search for an Ubisoft username and pick the matching profile.                                          |
| Key shows `PROFILE / NOT FOUND`       | The saved profile id no longer exists. Search again and select the profile.                                                    |
| Key shows `RATE LIMIT / WAIT …`       | Stats.CC's shared anonymous quota is exhausted. The key retries automatically; raise the refresh interval to query less often. |
| Key shows `— / NO MATCHES`            | No matches in that period/playlist. Try a longer period or “All playlists”.                                                    |
| Key shows `N/A / NOT RANKED`          | RP change on a playlist that does not move rank points. Select **Ranked**.                                                     |
| Key shows `N/A / HISTORY LIMIT`       | The headshot calculation needs more than 200 matches. Use a shorter period.                                                    |
| Key shows `OFFLINE / NO CONNECTION`   | No route to Stats.CC. Press the key to retry.                                                                                  |
| Plugin does not appear in Stream Deck | Ensure Stream Deck 7.1+; exit and restart the app. If it runs elevated, plugins may not load.                                  |
| Nothing updates                       | Check the `logs/` folder inside the installed plugin and the refresh interval.                                                 |

## Development

```bash
npm install
npm run link      # registers the plugin folder with Stream Deck (once)
npm run watch     # builds on change and restarts the plugin in Stream Deck
```

`npm run link` uses the Stream Deck CLI to link `com.guliveer.r6stats.sdPlugin`, so Stream Deck loads
the development build directly. Logs appear in `com.guliveer.r6stats.sdPlugin/logs/`.

### Scripts

| Script                            | Purpose                                                                                |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| `npm run build`                   | Bundles `src/plugin.ts` into `com.guliveer.r6stats.sdPlugin/bin/plugin.js` with Rollup |
| `npm run watch`                   | Build plus rebuild/restart on change                                                   |
| `npm run typecheck`               | `tsc --noEmit` over sources and tests                                                  |
| `npm run lint`                    | ESLint (flat config, `typescript-eslint`)                                              |
| `npm run format` / `format:check` | Prettier write / verify                                                                |
| `npm test` / `test:watch`         | Vitest run / watch                                                                     |
| `npm run validate`                | `streamdeck validate` for the plugin folder                                            |
| `npm run pack`                    | Creates `dist/com.guliveer.r6stats.streamDeckPlugin`                                   |
| `npm run icons`                   | Regenerates the PNG assets from `scripts/generate-icons.mjs`                           |

### Testing

```bash
npm test
```

281 tests cover the API client (auth, scopes, 429 handling, retries, timeouts, invalid JSON, pagination,
request deduplication), the cache, period resolution and DST handling, every metric calculation, match
filtering/aggregation, rendering and formatting, settings normalisation, the statistics service and the
action itself (per-key isolation, shared requests, no redundant repaints, no key leakage into logs).

Tests never need a real API key: HTTP is mocked with realistic fixtures derived from the Stats.CC
OpenAPI document.

> **Toolchain note:** Vitest 4 is used with Vite 7 pinned in `devDependencies`. Newer Vite releases
> ship a transform that does not accept the standard decorators the official Stream Deck SDK uses for
> `@action(...)`, so the pin keeps the real action class testable. Production builds are unaffected
> (Rollup + TypeScript handle decorators natively).

### Building and packaging

```bash
npm run build
npm run validate
npm run pack
```

The packaged plugin is written to `dist/com.guliveer.r6stats.streamDeckPlugin` and can be installed by
double-clicking it (or opening it from Stream Deck's **Plugins** panel). Bump `Version` in
`com.guliveer.r6stats.sdPlugin/manifest.json` **and** `package.json` for a new release.

### Project structure

```
src/
  api/           Stats.CC client, response validation, types, normalized errors
  actions/       The four actions (statistic, rank infobar, last match, profile link)
                 and the property-inspector protocol
  cache/         In-memory cache with TTL, invalidation and request deduplication
  render/        Metric formatting, key view model, SVG keys and links, info bar feedback
  settings/      Settings types, defaults, normalization and validation
  statistics/    Periods, playlists, ranks, match aggregation, metric math, orchestration
  shared.ts      One HTTP client and one cache shared by every action
  plugin.ts      Plugin entry point: logger, action registration, global settings
tests/           Vitest suites and Stats.CC fixtures
layouts/         Neo info bar layouts; layouts/dynamic/ is generated at runtime (in the .sdPlugin folder)
ui/              Property inspectors (inside the .sdPlugin folder)
scripts/         Icon generator (no image dependencies)
com.guliveer.r6stats.sdPlugin/   The plugin itself: manifest, images, layouts, UI, built bundle
.github/workflows/               CI and release workflows
```

### Architecture

```
Action (per key) ──> StatisticsService (shared)
                        │  resolves period + playlist from /v2/config
                        │  reads /summary (aggregates) or /matches (headshots)
                        ▼
                     MemoryCache ──> StatsApiClient (shared) ──> api.stats.cc
                        │
                        ▼
                 computeMetric() ──> buildKeyView() ──> buildKeySvg() ──> setImage()

Info bar action ──> getCurrentRank() ──> buildRankFeedback() ──> setFeedbackLayout() + setFeedback()
```

API access, caching, business logic and rendering are separate modules; calculations are pure functions
that take validated API data. Only the action touches Stream Deck.

## Release process

1. Update the version in `com.guliveer.r6stats.sdPlugin/manifest.json` and `package.json`.
2. Run the full check locally: `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build`.
3. Commit, then tag the version with a leading `v` (the tag pattern the workflow listens for), for
   example `git tag v1.0.0.0 && git push origin v1.0.0.0`.
4. The `Release` workflow runs the same checks, validates the plugin, packages
   `com.guliveer.r6stats.streamDeckPlugin` and attaches it to a GitHub release.

CI (`CI` workflow) runs on pushes to `main`, on pull requests and on version tags: install, type check,
lint, formatting check, tests, build and manifest validation.

Publishing to the Elgato Marketplace is intentionally **not** automated; upload the packaged file from a
release when you are ready.

## Privacy and security

- The only API destination is `https://api.stats.cc`. Avatar pictures come from Stats.CC's own
  `avatar_url` or, when that is absent, from Ubisoft's public avatar CDN
  (`ubisoft-avatars.akamaized.net`) keyed by the profile id; nothing else is fetched. Avatar URLs are
  followed only over HTTPS to public hosts, never to loopback, link-local or private addresses. Profile link keys
  only hand a URL to your default browser; the plugin itself requests nothing from those sites.
- The plugin stores no credentials: there is no API key, and only the platform, the selected profile id
  and name, the accent and the refresh interval are kept in Stream Deck's global settings.
- No analytics, telemetry or third-party scripts. The property inspectors use a locally bundled copy of
  `sdpi-components`.
- Rank artwork (`imgs/ranks/*.webp`) is bundled with the plugin and taken from the author's
  [R6 Stats browser extension](https://github.com/Guliveer/r6-stats-extension); no artwork is fetched at
  runtime.

## License

MIT
