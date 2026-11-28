# Zi Muo 自摸

A mobile-first PWA for scoring 17-tile Taiwanese mahjong hands. Runs entirely in the browser with no build step or server required.

## Usage

Open `index.html` directly in a browser, or serve the folder with any static server:

```
npx serve .
# or
python -m http.server
```

**📲 Add to Home Screen** (in the header) installs it as an app with its own icon, full screen and usable offline. In Chrome, Edge and Samsung Internet it opens the browser's install dialog. On iPhone and iPad, and in Firefox, it shows the steps instead (Share, then Add to Home Screen), since those browsers let only the user add a page. The button hides once the app runs from the home screen, and on a desktop browser that has not offered an install.

## How to score a hand

1. **Set the wild tile 寶** (optional): tap the **Wild tile** button at the top and pick the wild, which is the tile flipped from the back of the wall plus one (see [docs/setup.md](docs/setup.md)). Each placed wild gets a 寶? button to mark what it stands in for; leave it, or pick the wild's own face (the button then reads 寶歸位), when the wild plays itself. When the wild is a number tile, 白 (z7) takes the place of its natural face as an ordinary tile, so it never counts as a wild (no 摸寶 or 寶歸位); when the wild is a wind or dragon, 白 stays an ordinary 白.

2. **Fill the melds** — tap an empty meld slot to activate it (gold highlight), then tap tiles in the palette to fill it. Tap the same slot again, or the empty grid area, to deselect. The slot auto-deselects once it's full (3 tiles for sequence, 4 for kang, 2 for pair); a 3-tile pung stays active in case you want to grow it to a kang, and tapping any other tile then starts the next empty meld with it. The app auto-detects the meld type (順 sequence / 刻 pung / 槓 kang). Toggle 🙈/👁 on each meld to mark it concealed or exposed (the pair has no toggle, since no rule reads it). A kang's 4th tile does not count toward the 17-tile total. Removing a tile with × keeps the ★ and the 寶 choices on the tiles they were on.

   For **十三幺**, put the tiles in any slots: the app recognises the 13 orphans, the pair and the free meld wherever they sit. For **尼故尼故**, turn it on under Special Wins and put the 17 tiles in any slots.

3. **Mark the winning tile** — tap any placed tile to star it (★). This is required before calculating.

4. **Self-draw and dealer**: tap 自摸 for a self-draw. Under **Dealer 庄家**, pick whether the dealer is the winner, the discarder, or someone else. Following the Taiwanese rule, the dealer's fan (庄家 plus 連莊) goes on every payment the dealer is part of. On a non-dealer self-draw the top of the results shows two amounts: what each non-dealer pays, and what the dealer pays, with the dealer fan that makes the difference. The breakdown lists only what everyone pays.

5. **Base points 底**: added to every hand, 5 unless you change it with the stepper. A changed value is remembered on the device and survives Clear and Start Over. The default is the `fan` value of the `base` row in the CSV.

6. **Special Wins** (collapsible panel): win type, instant-win bonuses, flower specials and seven pairs.

7. **Calculate →** — shows total fan and a full rule-by-rule breakdown. It needs all 17 tiles, every meld a sequence, pung or kang and the pair two of a kind (十三幺 and 尼故尼故 aside), and says what is missing otherwise. The live score under the melds appears once the hand is complete. For 十三幺 and 尼故尼故 the rules that read melds, the pair or the wait do not apply; 十三幺 also drops 五門齊.

8. **⧉ Copy text** (results screen): copies the hand and its score as plain text, with the app version. Tiles are written as ids, `*` marks the winning tile, and a tile played as something else is written as `a>b`: `z1>m7` is a wild 東 played as 7萬, and `z7>m2` is 白 standing in for 2萬. The last line before the total also records the base points (`base: 5`) for whoever reads it; pasting the text back uses the device's own 底. Paste it into a bug report or a chat instead of a screenshot.

Use **🎲 Sample** to load a preset hand and jump straight to calculating. **Clear**, **Start Over** and Sample put every condition back to its default, Special Wins included, and keep only 底.

The hand you are entering is saved on the device after every change, so closing the app or an update reloading it brings the hand back. Clear empties it.

**📋 Paste hand** (at the right of the wild tile bar) loads a hand written as text, the reverse of ⧉ Copy text. It replaces the current hand. A full Copy text pastes as is, and so does a shorter hand like this one:

```
wild: m7
1 暗  m5 m6 m7
2 明  z1 z1 z1
3 暗  p4 p5 p6
4 暗  b2 b2 b2 b2
5 暗  m7>p3 p4 *p5
pair  z5 z5
flowers: f1, f6
won: self-draw · dealer: the winner (streak 1)
```

One meld per line, `*` on the winning tile, tiles separated by spaces or commas. Tiles can also be written as the app labels them (`B4`, `M4`, `C4` for circles) or in Chinese (`4餅`, `4筒`, `四萬`, `7條`, `7索`, `東`, `白`). Write `明` for an exposed meld (`暗` or nothing is concealed) and `a>b` for a wild played as something else. The meld numbers and the 順/刻/槓 labels are optional, since the app works out the type from the tiles. Anything the text leaves out goes back to its default: no wild, no flowers, a discard win, the dealer not involved. If the text has a mistake (a tile id that does not exist, five of one tile, two winning tiles), the sheet lists it by line and nothing loads. The parser is `js/hand-text.js`.

**Setup 開局** (beside View Rules) covers the table procedure: seating, breaking the wall, dealing, the wild tile, play and paying. Its wall helper takes the dice total and shows whose wall to break and where. The same text is in [docs/setup.md](docs/setup.md).

## Scoring rules

Rules are loaded at runtime from `data/scoring.csv`. Each row is one rule:

| Column | Description |
|--------|-------------|
| `id` | Unique key used in code |
| `category` | Display grouping |
| `chinese` | Chinese name |
| `pinyin` | Romanisation |
| `description_en` | English description |
| `fan` | Base fan value |
| `condition_type` | `auto` / `manual` / `count` |
| `notes` | Extra notes, e.g. `fan_per=2` |

**condition_type values:**
- `auto` — detected from the hand structure (tile pattern, suit composition, etc.)
- `manual` — set by the user via a toggle or select in the Win Conditions panel
- `count` — fan × a count (e.g. each kang, each flower)

To adjust or add rules, edit `data/scoring.csv`. Auto-detected rules also need a corresponding entry in the `detectors` map in `js/scoring.js`.

## File structure

```
index.html          app shell and all screens
manifest.json       PWA manifest (name, icons)
sw.js               service worker (network first, cache as the offline fallback)
_headers            Cloudflare Pages headers: every file revalidated on each load
icons/
  icon.svg          source artwork for the PNG app icons
css/
  styles.css        mobile-first styles
js/
  version.js        APP_VERSION, bumped every release
  tiles.js          tile definitions and lookup table
  csv-parser.js     CSV → array of objects
  hand-text.js      reads the Copy text format back in (📋 Paste hand)
  scoring.js        scoring engine and rule detectors
  app.js            UI, state, and event handling
  install.js        📲 Add to Home Screen button and its steps sheet
data/
  scoring.csv       configurable scoring table (61 rules)
```

## Tile IDs

| Suit | IDs |
|------|-----|
| Bamboo 竹 | `b1`–`b9` |
| Character 萬 | `m1`–`m9` |
| Circle 餅 | `p1`–`p9` |
| Winds/Dragons 字 | `z1` 東 `z2` 南 `z3` 西 `z4` 北 `z5` 中 `z6` 發 `z7` 白 |
| Flowers 花 | `f1`–`f8` |

## Notes

- This app is built for the 17-tile Taiwanese variant (5 melds × 3 tiles + 1 pair × 2 tiles).
- 十三幺 (Thirteen Orphans) is supported in the 17-tile form: 13 orphan tile types + a pair + any valid meld.
- Mutual exclusions (e.g. 清一色 supersedes 混一色) are enforced in `js/scoring.js`.
