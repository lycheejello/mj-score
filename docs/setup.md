# Setup and table rules (draft)

Content for a future **Setup 開局** page in the app. Not built yet.

This is the standard Taiwanese 16-tile procedure (the game this app scores:
16 tiles in hand, 17 with the winning tile). Groups differ on many of these
details, so every line marked **Confirm** is a guess at how MJ Crew plays and
needs a yes or a correction before it goes in the app.

## Directions at a glance

```
                West 西
                (across)

  North 北                    South 南
  (your left)                 (your right)

                East 東
            (dealer, you)
```

Three rules cover almost every "which way?" question:

- **Turns go counterclockwise.** The next player is the one on your right:
  東 → 南 → 西 → 北.
- **Dice are counted counterclockwise, starting from the dealer as 1.**
- **Tiles come off the wall clockwise.** Facing a wall as its owner, tiles
  are taken moving right to left.

## 1. Tiles

144 tiles: 1 to 9 of 萬, 筒 and 條 (four of each), four each of 東 南 西 北
中 發 白, and 8 flowers (春 夏 秋 冬 梅 蘭 菊 竹). Count them before the first
game of the night. A missing tile breaks the wall count below.

## 2. Seating

Shuffle one each of 東 南 西 北 face down. Each player draws one. 東 picks any
seat, 南 sits on 東's right, 西 across, 北 on 東's left. **Confirm**

## 3. First dealer 起莊

The player who drew 東 is the first dealer. **Confirm**

A common variant uses two rolls: 東 rolls three dice and counts
counterclockwise from themselves. The player it lands on rolls again and
counts from themselves, and that roll picks the first dealer.

## 4. Building the wall

Each player builds a wall 18 stacks long and 2 tiles high (36 tiles) in front
of them, and the four walls are pushed together into a square.

## 5. Breaking the wall 開門

The dealer rolls three dice (a total of 3 to 18) and counts counterclockwise
from themselves to find whose wall is broken:

| Dice total | Wall |
| --- | --- |
| 5, 9, 13, 17 | Dealer's own |
| 6, 10, 14, 18 | Right (南) |
| 3, 7, 11, 15 | Across (西) |
| 4, 8, 12, 16 | Left (北) |

On that wall, count the same number of stacks **from the right end** (as its
owner sees it) and break there.

The stacks to the left of the break are where dealing starts. The counted
stacks to the right of the break are the **tail 牌尾**, the end of the wall,
used later for replacement draws.

*Example:* the dice total 10. The wall is 南's. Count 10 stacks in from the
right end of 南's wall and break. The dealer takes the next 2 stacks to the
left.

## 6. Dealing

Starting with the dealer and going counterclockwise, each player takes 2
stacks (4 tiles) at a time, for 4 rounds, so everyone has 16. The dealer then
takes 1 more tile, for 17, and opens by discarding. **Confirm** how the dealer
takes the extra tile (the next tile, or a "jump" to a later stack).

## 7. Flowers 補花

After the deal, starting with the dealer and going counterclockwise, each
player lays their flowers face up and draws a replacement for each one from
the tail. Repeat until nobody has a flower in hand. A flower drawn during play
is laid out and replaced from the tail straight away.

## 8. Wild tile 寶

Take the tile from the back of the wall (the tail end) and flip it face up.
The wild is the **next tile after it**:

- **Number tiles** go up one in the same suit: a flipped 5萬 makes 6萬 wild.
  A flipped 9 makes the 1 of that suit wild. **Confirm** the 9 → 1 wrap.
- **Winds** go 東 → 南 → 西 → 北 → 東.
- **Dragons** go 中 → 發 → 白 → 中.
- **A flipped flower** goes in the middle with the discards, and you flip the
  next tile from the back instead.

All four copies of the wild tile are wilds, and a wild can also be played as
itself (寶歸位). Played as itself, it counts as that tile for every rule: a
wild 東 played as 東 is a wind for 五門齊.

**白 takes the place of the wild's face.** With 6萬 wild, the four 6萬 are
wilds, so a 白 plays as an ordinary 6萬. When the flipped tile is a wind or
dragon, 白 stays 白. If 發 is flipped, 白 itself is the wild.

## 9. Play

On your turn, draw one tile from the wall (clockwise, continuing from the
break), then discard one. On any discard, players can claim it out of turn:

- **吃 chow**: only from the player on your left (the one who just played
  before you).
- **碰 pung / 槓 kong**: from anyone.
- **Priority**: 胡 beats 碰 and 槓, which beat 吃.
- **Two players 胡 on the same tile**: the one next in turn order wins
  (截胡), or both win (一炮多響). **Confirm**

## 10. Kongs 槓

An exposed kong (claimed discard, or a fourth tile added to your own exposed
pung) or a concealed kong (all four drawn yourself). Either way, draw a
replacement from the tail. A 4th tile added to your exposed pung can be robbed
by a player who wins on it (搶槓).

## 11. End of a hand

A hand ends when someone wins (胡), or when the wall runs down to the last 16
tiles (8 stacks), which are never drawn. That is a draw game 流局.

## 12. Dealer rotation and rounds

If the dealer wins, or the hand is a draw, the dealer stays and the streak
goes up (連莊, the 連一拉一 count in the app). Otherwise the deal passes to
the right. When the deal has gone all the way round the table, the round wind
moves on (東風圈 → 南風圈 → 西風圈 → 北風圈). **Confirm** whether you play by
rounds at all, and whether the round or seat wind changes any scoring.

## 13. Paying

A hand's value is the base 底 (5 by default in the app) plus its fan. The
discarder pays a win off a discard, and all three pay a self-draw.

The dealer's fan (庄家, plus 連莊 for a streak) goes on every payment the
dealer is part of, as winner or as payer:

| Hand | Who pays the dealer fan |
| --- | --- |
| Dealer wins | Every payer |
| Dealer discarded the winning tile | The dealer |
| Non-dealer self-draws | Only the dealer, of the three payers |
| Non-dealer wins off another non-dealer | Nobody |

**Confirm** the money per point, and any minimum fan needed to win.

## 14. Penalties

- **相公**: a player found with the wrong number of tiles can't win for the
  rest of the hand.
- **詐胡**: declaring a win that isn't one. Usually the player pays everyone.

**Confirm** both and the amounts.

## Open questions for MJ Crew

Every **Confirm** above, plus:

1. "白 stays 白 if a special is drawn": this draft reads "special" as any wind
   or dragon. Is that right, or only some of them?
2. Should anything else be on this page? (Table etiquette, how many hands in a
   night, settling up.)

## How it could look in the app

- A **Setup** button beside **View Rules**, opening a screen with these
  sections, written in English and 中文.
- Optionally a **wall helper**: enter the dice total and it shows whose wall
  to break, how many stacks to count, and where the tail is. That covers the
  step people most often get wrong at the table.
