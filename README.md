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

1. **Set the wild tile 寶** (optional): tap the **Wild tile 寶** box at the top and pick the wild, which is the tile flipped from the back of the wall plus one (see [docs/setup.md](docs/setup.md)). **No wild this game** under the tiles, or the × on the wild, clears it. Each placed wild gets a 寶? button to mark what it stands in for; leave it, or pick the wild's own face (the button then reads 寶歸位), when the wild plays itself. With **Pick wilds for me** on (see Options), a wild left on 寶? plays as the tile that scores best instead, and its button shows the pick with a dashed border and "auto"; tap it to choose yourself, or **Let the app pick** to hand it back. When the wild is a number tile, 白 (z7) takes the place of its natural face as an ordinary tile, so it never counts as a wild (no 摸寶 or 寶歸位); when the wild is a wind or dragon, 白 stays an ordinary 白.

2. **Fill the melds**: tap an empty meld slot and a pop-up opens with the tiles in four rows (竹, 萬, 餅, 字). Tap tiles to add them; a tile that cannot finish the meld is grayed out (**All tiles** shows every tile again), and × takes a tile back out. A finished meld asks **Concealed 暗** or **Exposed 明**, then the pop-up moves on to the next empty slot. A 3-tile pung offers **Keep as 3 (刻)**, or tap the 4th tile for a kang. After the last slot it opens the flowers. A wild entered in the pop-up stays on 寶?, the same as from the palette.

   **Done** (or Escape) closes the pop-up and leaves the slot picked (gold highlight), so the palette below fills it too. Tap the empty grid area to deselect. Once a slot is full (3 tiles for a sequence, 4 for a kang, 2 for the pair) the next empty slot is picked, so a hand goes in without tapping each slot; a 3-tile pung stays active in case you want to grow it to a kang, and tapping any other tile then starts the next empty meld with it. With **Find the melds for me** on, you need not pick a slot at all: see Options. The app auto-detects the meld type (順 sequence / 刻 pung / 槓 kang). Toggle 🙈/👁 on each meld to change concealed or exposed later (the pair has no toggle, since no rule reads it). A kang's 4th tile does not count toward the 17-tile total. Removing a tile with × keeps the ★ and the 寶 choices on the tiles they were on.

   For **十三幺**, put the tiles in any slots: the app recognises the 13 orphans, the pair and the free meld wherever they sit. For **尼故尼故** (7 pairs and a pung), turn it on under Special Wins: the grid becomes 1 pung slot and 7 pair slots, and tiles already placed move into them in order. Turning it off again with the same tiles puts the melds back as they were, exposed ones included; after a change the tiles are packed 3 to a meld. Calculate checks the shape on all 17 tiles, so the slot a tile sits in does not matter. Four of a kind counts as two of the pairs, in two pair slots; 尼故尼故 cannot be turned on while a slot holds a kang.

   **Flowers 花**: the box after the pair opens the flowers. Tap each one you hold, then **Done**, or **No flowers**. It opens by itself once all 17 tiles are in and no flower is picked. The 花 row of the palette works too.

3. **Mark the winning tile**: tap any placed tile to star it (★). Or leave it: **Calculate →** without a ★ shows the hand in a pop-up to tap the winning tile there. After **← Back** from the results, Calculate asks for the ★ again only if the tiles changed.

4. **Self-draw and dealer**: tap 自摸 for a self-draw. Under **Dealer 庄家**, pick whether the dealer is the winner, the discarder, or someone else. Following the Taiwanese rule, the dealer's fan (庄家 plus 連莊) goes on every payment the dealer is part of. On a non-dealer self-draw the top of the results shows two amounts: what each non-dealer pays, and what the dealer pays, with the dealer fan that makes the difference. The breakdown lists only what everyone pays.

5. **Base points 底**: added to every hand, 5 unless you change it with the stepper. A changed value is remembered on the device and survives Clear and Start Over. The default is the `fan` value of the `base` row in the CSV.

6. **Special Wins** (collapsible panel): win type, instant-win bonuses, flower specials and seven pairs.

7. **Calculate →** shows total fan and a full rule-by-rule breakdown. It needs all 17 tiles, every meld a sequence, pung or kang and the pair two of a kind (十三幺 and 尼故尼故 aside), and says what is missing otherwise. The live score under the melds shows the full score once the hand is complete. Until then it shows a running score marked "so far", with only what the win itself pays (底, flowers, 自摸, dealer, win type, instant wins), since tile rules such as 清一色 may not hold once the hand is finished. For 十三幺 and 尼故尼故 the rules that read melds, the pair or the wait do not apply; 十三幺 also drops 五門齊.

8. **⧉ Copy text** (results screen): copies the hand and its score as plain ASCII text, with the app version, so it can be typed back on any keyboard. Tiles are written as ids, `*` marks the winning tile, and a tile played as something else is written as `a>b`: `z1>m7` is a wild 東 played as 7萬, and `z7>m2` is 白 standing in for 2萬. Rules are listed by id with their pinyin. The last line before the total records the base points (`base: 5`), and pasting the text back scores that hand with it. Paste it into a bug report or a chat instead of a screenshot.

Use **🎲 Sample** to load a preset hand and jump straight to calculating. **Clear**, **Start Over** and Sample put every condition back to its default, Special Wins included, and keep only 底.

The hand you are entering is saved on the device after every change, so closing the app or an update reloading it brings the hand back. Clear empties it.

**📋 Paste hand** (at the right of the wild tile bar) loads a hand written as text, the reverse of ⧉ Copy text. It replaces the current hand. A full Copy text pastes as is, and so does a shorter hand like this one:

```
wild: m7
1  m5 m6 m7
2 exposed  z1 z1 z1
3  p4 p5 p6
4  b2 b2 b2 b2
5  m7>p3 p4 *p5
pair  z5 z5
flowers: f1, f6
won: self-draw; dealer: the winner (streak 1); base: 5
```

One meld per line, `*` on the winning tile, tiles separated by spaces or commas. Tiles can also be written as the app labels them (`B4`, `M4`, `C4` for circles) or in Chinese (`4餅`, `4筒`, `四萬`, `7條`, `7索`, `東`, `白`). Write `exposed` (or `open`) for an exposed meld (`concealed` or nothing is concealed) and `a>b` for a wild played as something else. The meld numbers and the sequence/pung/kang labels are optional, since the app works out the type from the tiles. `base:` scores this hand with that 底 without changing the device's own; Clear goes back to the device's. Older Copy text, with `暗`/`明`, `順`/`刻`/`槓` and `·`, still pastes. Anything the text leaves out goes back to its default: no wild, no flowers, a discard win, the dealer not involved, the device's 底. If the text has a mistake (a tile id that does not exist, five of one tile, two winning tiles), the sheet lists it by line and nothing loads. The parser is `js/hand-text.js`.

**Options** (below the live score) holds two settings kept on the device, both off until turned on:

- **Pick wilds for me**: a wild left on 寶? plays as the tile that scores best. While the hand goes in, each meld gets a pick that makes it a meld; once all 17 tiles are in, every mix of picks is scored and the best kept. A wild you set yourself stays as you set it. 尼故尼故 wilds are picked by hand.
- **Find the melds for me**: tap the 17 tiles in any order. With no slot picked they fill the melds 3 at a time, then the pair. Once all 17 are in, the concealed tiles are sorted into the melds and pair that score best, and the ★ moves to whichever copy of the winning tile scores best. Exposed melds (👁) and kangs stay where you entered them, so enter those in their own slot first. A hand that already scores as well as anything else is left alone.

**Setup 開局** (beside View Rules) covers the table procedure: seating, breaking the wall, dealing, the wild tile, play and paying. Its wall helper takes the dice total and shows whose wall to break and where. The same text is in [docs/setup.md](docs/setup.md).

## House rules

How the app reads the rules that tables play differently (decided November 2026):

- **暗刻** counts concealed pungs and concealed kangs. A pung finished by a discard counts as exposed, so it is not one of them.
- **雙龍抱** (123+123+456+456) does not also pay its two 一般高.
- **The wait** (`detectWaitType` in `js/app.js`): 對碰 when the winning tile finishes a pung. 獨獨 when it finishes a single-tile shape (the middle of a run, the 3 of 123, the 7 of 789, or the pair) and no other tile would have won. 一獨 for the same shape when other tiles would also have won (12345 winning on 3, whichever 3 carries the ★), or when a wild plays inside the winning meld. A plain two-sided wait (456 + 45 winning on 6) scores nothing.
- **尾巴**: three numbers in a row in one suit, two as pungs and one as the pair, with the pair in any place (111+222+33, 11+222+333, 111+22+333).
- **四歸** counts every copy as played, a wild playing the tile included. A declared kang is not split, so it does not count.
- **一寶 and 寶歸位**: a wild played as itself pays both.
- **尼故尼故** is 7 pairs and a pung (17 tiles).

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

## Tests

`tests/cases.js` holds saved hands, each with the score it must get. Serve the folder and open `tests/index.html`: it loads every hand into the app (opened with `?test`, so nothing on the device is read or changed), scores it, and lists each as PASS or FAIL. Every scored hand is also copied as text and pasted back, which must be plain ASCII and give the same score. Run it before each release, and add a case for each scoring bug fixed: paste the hand, then write down the total and the rules that must pay.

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
  arrange.js        splits tiles into melds: the wait, and Find the melds for me
  scoring.js        scoring engine and rule detectors
  app.js            UI, state, and event handling
  install.js        📲 Add to Home Screen button and its steps sheet
data/
  scoring.csv       configurable scoring table (61 rules)
tests/
  index.html        runs the saved hands against the app
  cases.js          the saved hands and the score each must get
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
