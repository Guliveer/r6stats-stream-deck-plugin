# R6 Stats for Stream Deck — full reference

Everything the [README](../README.md) keeps short: every setting, every calculation, the rendering
details and the limits behind the numbers.

## Configuration

Configuration is split into two parts inside the action's property inspector.

### Default plugin settings (plugin-wide)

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

| Setting          | Values                                                                                                                                                                                           | Default        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| **Statistic**    | K/D, RP change, wins/losses, W/L streak, win rate, kills, deaths, kills per match, matches, headshot %, current rank, peak rank, current RP, peak RP, most played attacker, most played defender | K/D            |
| **Period**       | 6h, 12h, 24h, Today, 7 days, 30 days, Current season                                                                                                                                             | 24 hours       |
| **Playlist**     | Flex, Solo/Duo, Legend, Any Ranked, Quick match, Unranked, All playlists                                                                                                                         | Flex           |
| **Rotate every** | Seconds between the faces a key cycles through (3–60): the boards on Any Ranked and the operator statistics                                                                                      | 5 s            |
| **Display**      | Value only, Label + value, Gauge ring; for Current rank and Peak rank: Icon only, Icon + rank + RP, Icon + rank name, Icon + RP points                                                           | Label + value  |
| **Gauge range**  | Last 7 days, last 30 days, current season, all time, or custom minimum / maximum                                                                                                                 | Last 7 days    |
| **Background**   | Any colour, or **Default** for the dark gradient                                                                                                                                                 | Default        |
| **Refresh**      | “Use plugin default” or 1/5/15/30/60 minutes                                                                                                                                                     | Plugin default |

Settings are persisted by Stream Deck as soon as they change.

**Current rank** and **Peak rank** turn the statistic key into a rank key: the bundled rank icon is
always drawn at the top centre of the key, scaled to leave room for text, and the season's rank name
and/or its RP (`Gold II` / `3,612 RP`; for **Peak rank** the season's peak RP) are drawn at the bottom
centre. Every run shrinks to fit the key, so the text is never clipped at the key edge and never
scrolls. An unplaced player or a missing badge shows the unranked artwork. The key's **Title** is cleared
for every rank option: the plugin owns that field for rank keys, so text typed into the Title field is
removed. These two statistics read the current season's record, so the period does not apply to them;
the **Display** menu picks the text under the icon — **Icon only**, **Icon + rank + RP** (default),
**Icon + rank name** or **Icon + RP points** — and the **Playlist** picks the rank board — **Flex** reads
`ranked_season_records`, **Solo/Duo** reads `ranked_solo_season_records`, **Legend** reads
`legend_season_records`, and every other playlist shows the Flex rank. **Any Ranked** has no single board
of its own, so the key collects every board the player has a record on and flips through them the way
the info bar does, repainting on the key's **Rotate every** interval (default 5 s, minimum 3 s) without
another request; each board's face names its board (`FLEX`, `S/D`) before the RP on the bottom
line. When no board is placed the key stays on the first one and says `No Rank`.

**Current RP** and **Peak RP** show those same two season records as a number instead of the badge: the
key paints the points (`3,612`) with `SEASON` opposite and the board's name under it (`RANKED`,
`S/D`, `LEGEND`, `ANY RANKED`), and a player without a record sees `—` / `No rank`. They ignore the
period for the same reason as the rank badges, while the display style still applies (value only or
label + value — they cannot be a gauge ring), and the playlist picks the board in exactly the same way.
With **Any Ranked** both keys rotate the same boards on the key's **Rotate every** beat, and the caption
names the playlist on screen (`FLEX`, `S/D`, `LEGEND`) instead of `ANY RANKED`, so the number is never
ambiguous.

**Most played attacker** and **Most played defender** read the per-operator record of the current season on the
selected playlist. The operator with the most rounds played on that side is shown by their bundled operator
icon at the top centre of the key. K/D (`K/D 0.83`), winrate (`Winrate 53.3%`, round wins divided by rounds
played) and rounds played (`Rounds 45`) are shown one at a time and cycle every **Rotate every** seconds, with
the playlist label on the bottom line (`FLEX`, `S/D`, `LEGEND`). The **Playlist** picks the board exactly as
for the rank keys. With **Any Ranked** the key reads the Flex, Solo/Duo and Legend playlists and runs the same
K/D → winrate → rounds cycle for each playlist with a record, without another request; **All playlists** still
adds each board's rounds together. These two statistics read the current season, so the period does not apply.
A player with no rounds on that side sees `No operator`. Every run shrinks to fit the key.

**Rotate every** applies to every statistic that selects **Any Ranked**, not only the rank keys: K/D, RP
change, wins/losses, streak, win rate, kills, deaths, KPM, matches and headshot % each show one board at a
time and flip to the next on that interval. A board the statistic has no data for in the window is skipped,
the way an unplaced rank is, and the caption names the playlist on screen (`24H · FLEX`, `24H · S/D`,
`24H · LEGEND`) so a value is never mistaken for a merged total. A **Gauge ring** has no caption line, so
there the playlist takes the ring's top-right corner instead (`FLEX`, `S/D`, `LEGEND`), and the board is
named even though the period is not printed. The flips reuse the data the key already
holds, so they cost no request; the interval only appears in the inspector while Any Ranked is selected.
With one board left the key simply stays on it.

**On click** picks what a click does: refresh the key (the default) or step to the next value of one
setting — **Statistic**, **Time range**, **Playlist** or **Display style** — in the plugin's documented
order (`K/D → RP change → …`, `24h → Today → …`). Stepping repaints from the cached data, so it costs no
request; only a step into the ring may need the range's match history the first time, and that answer is
cached afterwards. Presses give no success feedback; only a failed refresh raises the red alert badge.
For **Statistic** the order is yours: the inspector lists every statistic with up/down arrows, and that
order is what **Next statistic** walks through (unmoved statistics follow in the documented order).

**Gauge ring** replaces the plain value with a ring: a circle with a gap at the bottom (about a quarter
of the circumference), the value in the middle and the ends printed under the opening. Every statistic
that is a single number can be a ring — **K/D**, **RP change**, **Win %**, **Kills**, **Deaths**, **KPM**,
**Matches** and **HS %**. A wins/losses record, the W/L streak (its sign is the message) and the two rank
statistics have no single value to place, so they keep their normal face and the style cycle skips the ring
for them instead of repeating a step.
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
memory for half an hour. **Graphic → Current rank** shows the bundled badge of the rank from the player's
current season record (the same artwork and cache as the info bar); an unplaced player or a failed
profile request shows the unranked badge. If the avatar or the rank cannot be resolved at all, the site
logo is used.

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

| Setting             | Values                                                                            | Default        |
| ------------------- | --------------------------------------------------------------------------------- | -------------- |
| **Playlist**        | All playlists, Flex, Solo/Duo, Legend, Any Ranked, Quick match or Unranked        | Flex           |
| **Bottom line**     | Checkboxes for K/D, Winrate and RP gained/lost, each with its own period          | K/D            |
| **Periods**         | Current season, Today, 6h, 12h, 24h, 7 days, 30 days per statistic                | Current season |
| **Rotate every**    | Seconds between the boards on Any Ranked and between the ticked statistics (3–60) | 5 s            |
| **Background**      | Any colour                                                                        | `#19191A`      |
| **Text colour**     | Any colour, used for both text lines                                              | `#FFFFFF`      |
| **Accent**          | Rank tier colour (Copper…Champion) or a custom colour                             | Tier colour    |
| **Show rank icon**  | On / off; stays on with any statistic line and the text expands when it is hidden | On             |
| **Alignment**       | Left / centre / right                                                             | Left           |
| **Name offset X/Y** | Moves the text block in pixels; clamped inside the bar                            | 0 / 0          |
| **Refresh**         | “Use plugin default” or 1/5/15/30/60 minutes                                      | Plugin default |

Ranks come from the profile's season record for `constants.slugs.current_season` on the board the
**Playlist** selects: `ranked_season_records` for Flex, `ranked_solo_season_records` for Solo/Duo and
`legend_season_records` for Legend. Any Ranked holds every rank the player has and alternates them on the
bar (Flex first) every **Rotate every** seconds — 5 s by default, 3 s minimum, 60 s maximum — repainting
from cached data without a request; a board the player has no record on is skipped, and with no placed
board the bar keeps showing `No Rank`. Display names and tiers come from
`GET /v2/config`. An unplaced player shows `No Rank` and “Place this
season”. The info bar is not pressable, so errors and setup states are rendered as text on the bar.

The top line always shows the rank name. The bottom line is a checkbox list of statistics: **K/D**
(`K/D 1.42 | Season`), **Winrate** (`Winrate 60.0% | 7D`) and **RP gained/lost** (`RP Gained: +150 | 7D`,
`RP Lost: -120 | 24H`); each line names the period it uses. Each ticked statistic has its own **Period** —
for example RP gained/lost over the last 24 hours or 7 days while K/D uses the current season. They read
the **Playlist** chosen above, like the statistic keys; RP gained/lost shows `RP N/A` on a playlist that does
not move rank points, and a window without matches shows `—`. Other
playlists show the Flex rank. With two or more ticked, the bottom line cycles through them every
**Rotate every** seconds while the top line stays on the rank name. On **Any Ranked** the bar alternates
the ranked boards with each board's own rank and statistic values, without another request; with more
than one statistic ticked it shows every ticked statistic of each board in turn. The **Show rank icon**
toggle is independent of the statistic lines, so the icon stays visible with any combination. Without a
ticked statistic the rank name grows: with a statistic line the rows are 21 px and 15 px, and the rank
name alone fills the bar at 30 px.

Every colour has a **Default** button, the name offset has **Reset position**, and the accent offers
**Plugin default** (the plugin-wide accent), **Rank tier colour** and a custom colour.

Because Stream Deck only accepts a layout _path_, the info bar layout is generated from the settings and
written once per distinct combination into `layouts/dynamic/` inside the plugin folder. That is what
makes the pixel offsets, the growing name and the second line possible. If the folder cannot be written,
the plugin falls back to the static `layouts/rank-*.json` files.

### Last match (`R6 Last Match` key)

Shows the most recent match of the selected playlist, straight from
`GET /v2/profiles/{id}/matches?limit=1`:

| Field                        | Value shown                                               |
| ---------------------------- | --------------------------------------------------------- |
| **Result**                   | `WIN`, `LOSS`, `DRAW`, `ABANDON`                          |
| **Score**                    | Round score, e.g. `4:2` (the only round field)            |
| **K/D/A**                    | `8/5/2`                                                   |
| **K/D**                      | Two decimals (kill count without deaths)                  |
| **Kills / deaths / assists** | Counts                                                    |
| **HS**                       | Headshot count                                            |
| **RP**                       | `+87` / `-23` / `—`, from the match's own ladder          |
| **Map / Mode**               | Display names                                             |
| **Duration**                 | Elapsed time between `started_at` and `ended_at` (`m:ss`) |

- **Playlist** selects which queue the match comes from: all playlists, Flex, Solo/Duo, Legend, any
  ranked, quick match or unranked. The key only shows a match from the selected board — a Flex key
  never paints a Solo/Duo match — and the RP field names that board (`FLEX`, `SOLO/DUO`, `LEGEND`).
- **RP change** is read from the ladder the match was played on, because each board publishes its own
  session object: `ranked_session` for Flex, **`ranked_solo_session`** for Solo/Duo, and
  `legend_session` for Legend Division. A match outside a ranked ladder (Quick Match, Unranked, Arcade) has no RP and shows `—`.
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

| Statistic                           | Calculation                                                                                                                    | Notes                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **K/D**                             | `kills / deaths` from `GET /v2/profiles/{id}/summary`                                                                          | Two decimals. With **zero deaths**, Stats.CC's own convention applies and the kill count is shown (`17`, not `17.00`).                                                                                                                                                                                                 |
| **RP change**                       | `rank_points_delta` from the same summary response                                                                             | This is the rank points gained or lost across ranked/Legend sessions that **started in the window**, as computed by Stats.CC. Nothing is reconstructed from local snapshots.                                                                                                                                           |
| **Wins / losses**                   | `wins` and `losses` from the summary                                                                                           | Rendered as `12W / 8L`.                                                                                                                                                                                                                                                                                                |
| **W/L streak**                      | `streak` from the summary                                                                                                      | The run the window ends on: `W3` for three wins in a row, `L2` for two losses or abandons, `0` without one. Green for wins, red for losses.                                                                                                                                                                            |
| **Win rate**                        | `wins / matches * 100`                                                                                                         | `matches` counts wins, losses, abandons and draws, matching Stats.CC's own `wr` definition. One decimal.                                                                                                                                                                                                               |
| **Kills**                           | `kills` from the summary                                                                                                       | Kills of opponents.                                                                                                                                                                                                                                                                                                    |
| **Deaths**                          | `deaths` from the summary                                                                                                      | Deaths by any cause.                                                                                                                                                                                                                                                                                                   |
| **KPM**                             | `kills / matches` from the summary                                                                                             | Average kills per match, two decimals. Abandons and draws count as matches, exactly as they do for win rate.                                                                                                                                                                                                           |
| **Matches played**                  | `matches` from the summary                                                                                                     | Wins, losses, abandons and draws.                                                                                                                                                                                                                                                                                      |
| **Headshot %**                      | `sum(player_summary.headshots) / sum(player_summary.kills) * 100` over matches in the window                                   | Needs the match history: see [limitations](#known-limitations). Cancelled and voided matches are excluded.                                                                                                                                                                                                             |
| **Most played attacker / defender** | `GET /v2/profiles/{id}/operators` for the current season and playlist; the operator with the most `rounds_played` on that side | `attacker` and `defender` come from `config.operators`; ties prefer more round wins, then kills. Any Ranked reads each ranked playlist (Flex, Solo/Duo, Legend) and cycles the keys through each playlist's K/D, winrate and rounds played every **Rotate every** seconds, with the playlist label on the bottom line. |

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

- **Flex** sends `playlist=<ranked playlist slug from config>` (`ranked`).
- **Solo/Duo** sends `playlist=ranked-solo`, the board added with Operation Vital Signal (Y11S4).
  A config that predates the split has no such playlist, and the filter then falls back to Ranked.
- **Legend** sends `playlist=legend-division`, the solo-queue ladder above Champion; its season records live
  in `legend_season_records` and its matches publish `legend_session` points.
- **Any Ranked** is a plugin-side filter: the API has no combined playlist (`playlist=ranked,ranked-solo`
  answers `404 unknown_playlist`), so the plugin queries every ranked board — Flex, Solo/Duo and Legend —
  and a statistic key rotates them on its **Rotate every** interval. The last-match key picks the newest
  match across the boards, and merged summary counters (with the streak taken from the board of the most
  recent match, since Stats.CC only reports a run within one board) remain available where a single
  combined figure is wanted.
- **Quick match** and **Unranked** send their own slugs; **All playlists** sends no playlist parameter.

Since Y11S4 Ranked keeps two independent boards, `ranked` (Flex) and `ranked-solo` (Solo/Duo), and the
Legend Division adds a third ladder in `legend-division`, each with its own rank points, streak and pile
of matches. Selecting the playlist is what switches a key between them, and the rank statistics follow the
same choice.

If a playlist's board does not track rank points (for example Quick Match), the RP Change key shows
`N/A` / “Not ranked” instead of a misleading `0`. The check reads `leaderboard.stats` from the config
response.

### Key rendering

Keys are drawn as 144×144 SVGs. The metric label sits in the top-left corner with the period opposite it,
the value fills the centre — shrinking to its minimum instead of overflowing — and the caption closes the
face underneath. With the gauge style the value moves inside a ring that has a gap at the bottom, and
that ring's minimum and maximum are printed under the opening.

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

## Design language

The interface follows [DESIGN.md](../DESIGN.md) (Stats CC Dark): near-black surfaces, thin borders
instead of shadows, white and muted-grey text, and gold (`#D9BA87`) reserved for the primary action,
the accent indicator and emphasis. Typography is Roboto with a system fallback, compact 12–13 px body
text in the inspector and display type on the keys, with tracked uppercase labels for section headers.

| Token          | Value     | Where                                                                     |
| -------------- | --------- | ------------------------------------------------------------------------- |
| `neutral`      | `#19191A` | Key and inspector background, info bar background                         |
| `surface`      | `#232324` | Inspector cards, inputs, key gradient top                                 |
| `surface-elev` | `#2F2F31` | Buttons, gauge track                                                      |
| `border`       | `#374151` | Card outlines, key border, input outlines                                 |
| `on-surface`   | `#FFFFFF` | Values, primary text                                                      |
| `muted`        | `#BFBFBF` | Labels, captions, secondary copy                                          |
| `primary`      | `#D9BA87` | Primary button, accent indicator, default key accent, info bar accent bar |
| `error`        | `#D95C5C` | Failed refreshes, invalid values, loss streak                             |

Success feedback uses a muted green (`#A9CBA6`) rather than a saturated hue, so value direction stays
readable without competing with the gold. Radii follow the system: 6 px for controls, 8 px for cards,
12 px for the key artwork. Motion is one curve and three durations (120/180/260 ms): hover and focus
fades, a short reveal when a setting opens its section, a 4 px card entrance, and a pressed-state nudge.
Everything honours `prefers-reduced-motion` and no motion is required to read a value.

## Stats.CC API notes

- Base URL: `https://api.stats.cc/siege` (see [the API reference](https://r6.stats.cc/docs)).
- Requests are anonymous: the plugin has no API-key setting and sends no credential. Stats.CC serves
  these routes anonymously for the browser-extension ecosystem, with a shared quota.
  `GET /v2/config` is cached for 15 minutes.
- Endpoints used: `GET /v2/config`, `GET /v2/profiles/search`, `GET /v2/profiles/{id}`,
  `GET /v2/profiles/{id}/summary`, `GET /v2/profiles/{id}/matches`.
- Types in `src/api/types.ts` follow the published OpenAPI document (v3.32.0). Responses are validated
  structurally; a shape change produces a clear error instead of broken math.
- Operation Vital Signal (Y11S4, season slug `vital-signal`) split Ranked on 1 December 2026: the config
  publishes a `ranked-solo` playlist next to `ranked`, and a profile carries `ranked_solo_season_records`
  next to `ranked_season_records`. The plugin reads both; the second field is optional, so a profile
  cached before the split still renders.
- The Legend Division is a separate playlist (`legend-division`, leaderboard `top_of_the_ladder` with
  `position` and `rp`), not a ninth rank: a player's ladder rank stays Champion, and the division keeps
  its own `legend_season_records` entry (points, peak points, regional position) and `legend_session`
  points on each match.
- Diagnostics: the `x-request-id` response header (or the error body's `request_id`) is retained on
  API errors so a failing request can be identified when reporting an issue.
- Rate limits: `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` and `Retry-After` are read
  from every response. The application quota window is also captured from `x-quota-limit`,
  `x-quota-remaining` and `x-quota-reset`. A `429` is retried only when it asks for a wait of 2 seconds
  or less; otherwise the key shows the wait and the next refresh is scheduled for it (capped at one
  hour). The shared client applies short rate-limit cooldowns to queued requests, so other keys do
  not immediately repeat a request that just received `429 rate_limited`; quota-exhausted responses are
  surfaced rather than blocking every key until a daily or monthly reset. Network failures, timeouts
  (including response-body reads) and `5xx` responses are retried once with a short backoff. The shared
  client limits concurrent HTTP requests to four.
- Match history is keyset paginated with `before` and 20 matches per page. It continues until the
  requested time window is covered or the 10-page safety cap is reached.
- The in-memory cache deduplicates identical in-flight reads. Invalidating a profile prevents older
  in-flight responses from repopulating the cache or clearing a newer request.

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

The offline suite covers the API client (auth, scopes, 429 handling, retries, timeouts, invalid JSON,
pagination, request concurrency), cache invalidation races, period resolution and DST handling, metric
calculations, match filtering/aggregation, rendering, settings normalisation, the statistics service and
the Stream Deck actions. HTTP is mocked with fixtures derived from the Stats.CC OpenAPI document.

An opt-in live smoke suite checks the current config and the sample profiles Heenull.FLM and SkittIz.
Run it with `STATS_CC_LIVE=1`. Anonymous requests are currently accepted; optionally set
`STATS_CC_API_KEY` to an application key with `profiles` and `matches` scopes if you have one. A
sandbox key must also have both sample profiles listed in its test-profile allowlist:

```bash
STATS_CC_LIVE=1 npm run test:live
```

The live suite is not part of the default offline tests or CI.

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

Every action calls the same `StatisticsService`, which resolves the period and playlist from
`/v2/config` and reads `/summary` for the aggregates or `/matches` for match-based metrics. Those reads go
through the shared `MemoryCache` and `StatsApiClient` to `api.stats.cc`; the cache TTL follows the
shortest refresh interval across all active keys. The answer is turned into a number by
`computeMetric()`, into a view model by `buildKeyView()` and into an image by `buildKeySvg()` before the
action calls `setImage()`. The info bar action runs `getCurrentRank()` and `buildRankFeedback()`, then
calls `setFeedbackLayout()` and `setFeedback()`.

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
  [R6 Stats browser extension](https://github.com/Guliveer/r6-stats-extension); the Legend Division badge
  (`v7-legend-division.webp`) comes from Stats.CC's public rank CDN (`static.stats.cc`). Operator icons
  (`imgs/operators/*.svg`) come from the MIT-licensed
  [r6operators](https://github.com/zerobertoo/r6operators) set; its license is included beside the icons.
  No artwork is fetched at runtime.
