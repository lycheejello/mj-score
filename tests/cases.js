// ── Saved Hands ───────────────────────────────────────────────────────────────
// Every hand here is loaded into the app and checked by tests/index.html.
// Add one for each scoring bug fixed: paste the hand (a full ⧉ Copy text
// pastes as is), then write down what it must score.
//
//   name     what the case checks
//   hand     hand text, as 📋 Paste reads it
//   steps    taps instead of (or after) a hand: "slot 2" or "slot pair" picks a
//            slot (which opens its pop-up), a tile id taps it in the palette,
//            "pick m5" taps it in the pop-up, "concealed" or "exposed" answers
//            the pop-up's question, "x 1 2" removes meld 1's 2nd tile,
//            "star 1 3" stars meld 1's 3rd tile, "nigu on" or "nigu off" ticks
//            尼故尼故 under Special Wins
//   prefs    options this case turns on: { autoWild, autoMelds }
//   total    what each payer pays
//   rules    every rule that pays, as "id fan"; any other rule paying fails
//   has      rules that must pay, when the rest don't matter (lacks: must not)
//   errors   Calculate must refuse with these messages (any part of each)
//   melds    the slots afterwards (six, or eight with 尼故尼故), tiles as
//            written in the slot ('' empty)
//   active   the picked slot afterwards (1 to 6, or null)
//   winning  the starred tile afterwards, e.g. 'm3 in slot 1'
//   subs     every wild pick afterwards, as 'meld-tile>tile' (the pair is 6)

const CASES = [
  // ── Everyday hands ──
  {
    name: 'A basic discard win (the 基本 sample)',
    hand: `
1 exposed  m2 m3 m4
2 exposed  p6 p7 p8
3 exposed  z1 z1 z1
4  m6 m7 m8
5  p2 p3 p4
pair  b5 *b5`,
    total: 10,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
    ],
  },

  // ── Wilds ──
  {
    name: '寶歸位: a wild left on 寶? plays itself (v35)',
    hand: `
wild: m7
1  m1 m2 m3
2  m7 m8 m9
3  p4 p5 p6
4  b2 b3 b4
5  z1 z1 z1
pair  z5 *z5
won: self-draw`,
    total: 26,
    rules: [
      'base 5',
      'flower_none 1',
      'lao_shao 2',
      'zi_pung 1',
      'men_qing_zi_mo 3',
      'du_du 2',
      'wu_men_qi 10',
      'yi_bao 1',
      'bao_gui_wei 1',
    ],
  },
  {
    name: '寶歸位: a wild picked as its own face (v35)',
    hand: `
wild: m7
1  m1 m2 m3
2  m7>m7 m8 m9
3  p4 p5 p6
4  b2 b3 b4
5  z1 z1 z1
pair  z5 *z5
won: self-draw`,
    total: 26,
    rules: [
      'base 5',
      'flower_none 1',
      'lao_shao 2',
      'zi_pung 1',
      'men_qing_zi_mo 3',
      'du_du 2',
      'wu_men_qi 10',
      'yi_bao 1',
      'bao_gui_wei 1',
    ],
  },
  {
    name: '摸寶: self-drawing a wild',
    hand: `
wild: m7
1  m1 m2 m3
2  m4 *m7>m5 m6
3  p4 p5 p6
4  b2 b3 b4
5  z1 z1 z1
pair  z5 z5
won: self-draw`,
    total: 23,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'men_qing_zi_mo 3',
      'yi_du 1',
      'wu_men_qi 10',
      'yi_bao 1',
      'mo_bao 1',
    ],
  },
  {
    name: '摸寶 needs a self-draw: a wild won off a discard (v37)',
    hand: `
wild: m7
1  m1 m2 m3
2  m4 *m7>m5 m6
3  p4 p5 p6
4  b2 b3 b4
5  z1 z1 z1
pair  z5 z5
won: discard`,
    total: 19,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
      'wu_men_qi 10',
      'yi_bao 1',
    ],
  },

  // ── 四歸 ──
  {
    name: '四歸一: 444 + 345 (v36)',
    hand: `
1  p4 p4 p4
2  p3 p4 p5
3  m1 m2 m3
4  b6 b7 b8
5  z2 z2 z2
pair  m9 *m9`,
    total: 14,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
      'er_an_ke 3',
      'si_gui_yi 2',
    ],
  },
  {
    name: '四歸二: 123 + 123 + 33 (v36)',
    hand: `
1  b1 b2 b3
2  b1 b2 b3
3  m4 m5 m6
4  p7 p8 p9
5  z3 z3 z3
pair  b3 *b3`,
    total: 16,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
      'si_gui_er 5',
      'yi_ban_gao 3',
    ],
  },
  {
    name: '四歸三: 123 + 123 + 234 + 345 (v36)',
    hand: `
1  b1 b2 b3
2  b1 b2 b3
3  b2 b3 b4
4  b3 b4 b5
5  z4 z4 z4
pair  m8 *m8`,
    total: 23,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
      'si_gui_san 10',
      'yi_ban_gao 3',
    ],
  },
  {
    name: '四歸 skips a declared kang',
    hand: `
1  p5 p5 p5 p5
2  p6 p7 p8
3  m1 m2 m3
4  b6 b7 b8
5  z2 z2 z2
pair  m9 *m9`,
    total: 14,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
      'er_an_ke 3',
      'an_gang 2',
    ],
  },
  {
    name: '四歸: a wild playing the tile is a copy (C4)',
    hand: `
wild: p1
1  m5 m5 m5
2  m4 p1>m5 m6
3  b1 b2 b3
4  p7 p8 p9
5  z6 z6 z6
pair  b9 *b9`,
    total: 15,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
      'er_an_ke 3',
      'si_gui_yi 2',
      'yi_bao 1',
    ],
  },
  {
    name: '四歸: 白 standing in for the wild is a copy (v36)',
    hand: `
wild: p1
1  z7 z7 z7
2  z7 p2 p3
3  m1 m2 m3
4  b4 b5 b6
5  z1 z1 z1
pair  m9 *m9`,
    total: 15,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
      'er_an_ke 3',
      'si_gui_yi 2',
      'wu_bao 1',
    ],
  },

  // ── Special hands ──
  {
    name: '十三幺 in any slots, without 大平 or 五門齊 (v37)',
    hand: `
1  b1 b9 m1
2  m9 p1 p9
3  z1 z2 z3
4  z4 z5 z6
5  m2 m3 *m4
pair  z7 z7`,
    total: 46,
    rules: [
      'base 5',
      'flower_none 1',
      'shi_san_yao 40',
    ],
  },
  {
    name: '十三幺 that does not finish gets one clear message (v37)',
    hand: `
1  b1 b9 m1
2  m9 p1 p9
3  z1 z2 z3
4  z4 z5 z6
5  m2 m3 *m5
pair  z7 z7`,
    errors: ['十三幺 needs one more orphan'],
  },
  {
    name: '尼故尼故: 7 pairs and a pung (R4)',
    hand: `
1  m1 m1 m2
2  m2 m3 m3
3  p4 p4 p5
4  p5 b6 b6
5  b7 b7 z1
pair  z1 *z1
niGu`,
    total: 31,
    rules: [
      'base 5',
      'flower_none 1',
      'ni_gu_ni_gu 25',
    ],
  },
  {
    name: '尼故尼故 is checked: 6 pairs, a pung and a single is refused (R4)',
    hand: `
1  m1 m1 m2
2  m2 m3 m3
3  p4 p4 p5
4  p5 b6 b6
5  b7 b7 z2
pair  z1 *z1
niGu`,
    errors: ['尼故尼故 needs 7 pairs and a pung'],
  },

  // ── 暗刻 (R1) ──
  {
    name: '暗刻: a pung finished by a discard is exposed (R1)',
    hand: `
1  m2 m2 m2
2  p5 p5 *p5
3  b8 b8 b8
4  m4 m5 m6
5  b1 b2 b3
pair  z6 z6
won: discard`,
    total: 10,
    rules: [
      'base 5',
      'flower_none 1',
      'dui_peng 1',
      'er_an_ke 3',
    ],
  },
  {
    name: '暗刻: the same pung self-drawn stays concealed (R1)',
    hand: `
1  m2 m2 m2
2  p5 p5 *p5
3  b8 b8 b8
4  m4 m5 m6
5  b1 b2 b3
pair  z6 z6
won: self-draw`,
    total: 20,
    rules: [
      'base 5',
      'flower_none 1',
      'men_qing_zi_mo 3',
      'dui_peng 1',
      'san_an_ke 10',
    ],
  },
  {
    name: '暗刻: a concealed kang counts (R1 note)',
    hand: `
1  m2 m2 m2 m2
2  p5 p5 p5
3  b4 b5 b6
4  m4 m5 m6
5  b1 b2 b3
pair  z6 *z6
won: discard`,
    total: 13,
    rules: [
      'base 5',
      'flower_none 1',
      'du_du 2',
      'er_an_ke 3',
      'an_gang 2',
    ],
  },

  // ── 雙龍抱 (R2) ──
  {
    name: '雙龍抱 does not pay 一般高 again (R2)',
    hand: `
1  m1 m2 m3
2  m1 m2 m3
3  p4 p5 p6
4  p4 p5 p6
5  b7 b8 *b9
pair  z2 z2`,
    total: 36,
    rules: [
      'base 5',
      'flower_none 1',
      'da_ping 10',
      'shuang_long_bao 20',
    ],
  },

  // ── The wait (R3) ──
  {
    name: '一獨: none on a plain two-sided wait, 456 + 45 winning on 6 (R3)',
    hand: `
1  p4 p5 p6
2  p4 p5 *p6
3  m1 m2 m3
4  b7 b8 b9
5  z5 z5 z5
pair  m8 m8`,
    total: 11,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'yi_ban_gao 3',
    ],
  },
  {
    name: '一獨: 12345 winning on 3, ★ on the 3 of 345',
    hand: `
1  m1 m2 m3
2  *m3 m4 m5
3  p2 p3 p4
4  b6 b7 b8
5  z3 z3 z3
pair  p9 p9`,
    total: 8,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
    ],
  },
  {
    name: '一獨: 12345 winning on 3, ★ on the 3 of 123',
    hand: `
1  m1 m2 *m3
2  m3 m4 m5
3  p2 p3 p4
4  b6 b7 b8
5  z3 z3 z3
pair  p9 p9`,
    total: 8,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
    ],
  },
  {
    name: '獨獨: a middle wait that only one tile finishes',
    hand: `
1  m4 *m5 m6
2  p1 p2 p3
3  b7 b8 b9
4  z1 z1 z1
5  z2 z2 z2
pair  b3 b3`,
    total: 13,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 2',
      'du_du 2',
      'er_an_ke 3',
    ],
  },
  {
    name: '一獨: a pair wait with another out, 1234 waiting on 1 or 4',
    hand: `
1  m1 m2 m3
2  p4 p5 p6
3  b1 b2 b3
4  z1 z1 z1
5  z7 z7 z7
pair  m4 *m4`,
    total: 22,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 2',
      'yi_du 1',
      'er_an_ke 3',
      'wu_men_qi 10',
    ],
  },
  {
    name: '一獨: a middle wait with a wild in it',
    hand: `
wild: b9
1  m4 *m5 b9>m6
2  p1 p2 p3
3  b6 b7 b8
4  z1 z1 z1
5  z2 z2 z2
pair  b3 b3`,
    total: 13,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 2',
      'yi_du 1',
      'er_an_ke 3',
      'yi_bao 1',
    ],
  },

  // ── 尾巴 (R5) ──
  {
    name: '尾巴: 111 + 222 + 33',
    hand: `
1  b1 b1 b1
2  b2 b2 b2
3  m4 m5 m6
4  p7 p8 p9
5  z4 z4 z4
pair  b3 *b3`,
    total: 23,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
      'san_an_ke 10',
      'wei_ba 5',
    ],
  },
  {
    name: '尾巴: 11 + 222 + 333, the pair below (R5)',
    hand: `
1  b2 b2 b2
2  b3 b3 b3
3  m4 m5 m6
4  p7 p8 p9
5  z4 z4 z4
pair  b1 *b1`,
    total: 23,
    rules: [
      'base 5',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
      'san_an_ke 10',
      'wei_ba 5',
    ],
  },
  {
    name: '尾巴: 111 + 22 + 333, the pair between (R5)',
    hand: `
1  b1 b1 b1
2  b3 b3 b3
3  m4 m5 m6
4  p7 p8 p9
5  z4 z4 z4
pair  b2 *b2`,
    total: 24,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'yi_du 1',
      'san_an_ke 10',
      'wei_ba 5',
    ],
  },

  // ── Paste and Copy text (C7) ──
  {
    name: 'Paste uses the 底 in the text (C7)',
    hand: `
1  m2 m3 m4
2  p6 p7 p8
3  z1 z1 z1
4  m6 m7 m8
5  p2 p3 p4
pair  b5 *b5
won: discard; base: 10`,
    total: 15,
    rules: [
      'base 10',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
    ],
  },
  {
    name: 'Older Copy text with 暗, 明 and · still pastes',
    hand: `
MJ Scorer v37 · MJ Crew
wild: none
1 明 順  m2 m3 m4
2 明 順  p6 p7 p8
3 明 刻  z1 z1 z1
4 暗 順  m6 m7 m8
5 暗 順  p2 p3 p4
pair     b5 *b5
flowers: none
won: self-draw · dealer: the winner (streak 1) · base: 5
total: 99 fan
  key: ignored`,
    total: 14,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'dealer 1',
      'dealer_streak 2',
      'zi_mo 1',
      'du_du 2',
    ],
  },

  // ── Pick wilds for me (F1) ──
  {
    name: 'Pick wilds: a 寶 between 5萬 and 7萬 plays 6萬 (F1)',
    prefs: { autoWild: true },
    hand: `
wild: p9
1  m5 p9 m7
2  b1 b2 b3
3  p1 p2 p3
4  z1 z1 z1
5  m2 m3 m4
pair  b5 *b5`,
    subs: ['1-2>m6'],
    total: 11,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'zi_pung 1',
      'du_du 2',
      'yi_bao 1',
    ],
  },
  {
    name: 'Pick wilds: the pick that scores best, 4萬 for 一條龍 (F1)',
    prefs: { autoWild: true },
    hand: `
wild: p9
1  m1 m2 m3
2  m5 m6 p9
3  m7 m8 m9
4  z2 z2 z2
5  b4 b5 b6
pair  p5 *p5`,
    subs: ['2-3>m4'],
    total: 21,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'yi_tiao_long 10',
      'zi_pung 1',
      'du_du 2',
      'yi_bao 1',
    ],
  },
  {
    name: 'Pick wilds off: the same 寶 plays itself and the meld is refused',
    hand: `
wild: p9
1  m5 p9 m7
2  b1 b2 b3
3  p1 p2 p3
4  z1 z1 z1
5  m2 m3 m4
pair  b5 *b5`,
    errors: ['Meld 1 is not a sequence'],
  },
  {
    name: 'Pick wilds: a player pick is kept (F1)',
    prefs: { autoWild: true },
    hand: `
wild: p9
1  m1 m2 m3
2  m5 m6 p9>m7
3  m7 m8 m9
4  z2 z2 z2
5  b4 b5 b6
pair  p5 *p5`,
    subs: ['2-3>m7'],
    total: 13,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'lao_shao 2',
      'zi_pung 1',
      'du_du 2',
      'yi_bao 1',
    ],
  },

  // ── The pop-up picker (PR 3) ──
  {
    name: 'Pop-up: a meld entered there leaves its 寶 to Pick wilds (v39)',
    prefs: { autoWild: true },
    hand: `
wild: p9
1  m1 m2 m3
2  m7 m8 m9
3  z2 z2 z2
4  b4 b5 b6
pair  p5 *p5`,
    steps: ['slot 5', 'pick m5', 'pick m6', 'pick p9', 'concealed'],
    subs: ['5-3>m4'],
    total: 21,
    rules: [
      'base 5',
      'pair_258 1',
      'flower_none 1',
      'yi_tiao_long 10',
      'zi_pung 1',
      'du_du 2',
      'yi_bao 1',
    ],
  },
  {
    name: '尼故尼故 ticked on and off again keeps an exposed meld exposed (v39)',
    hand: `
1 exposed  z1 z1 z1
2  m2 m3 m4
3  p4 p5 p6
4  b6 b7 b8
5  m6 m7 *m8
pair  p9 p9
won: self-draw`,
    steps: ['nigu on', 'nigu off'],
    melds: ['z1 z1 z1', 'm2 m3 m4', 'p4 p5 p6', 'b6 b7 b8', 'm6 m7 m8', 'p9 p9'],
    has: ['zi_mo'],
    lacks: ['men_qing_zi_mo'],
  },

  // ── Find the melds for me (F3) ──
  {
    name: 'Find the melds: 17 tiles in any order are sorted (F3)',
    prefs: { autoMelds: true },
    hand: `
1  m1 m4 m7
2  m2 m5 m8
3  m3 m6 m9
4  b2 b2 b2
5  p3 p4 p5
pair  z1 *z1`,
    melds: ['b2 b2 b2', 'm1 m2 m3', 'm4 m5 m6', 'm7 m8 m9', 'p3 p4 p5', 'z1 z1'],
    winning: 'z1 in slot 6',
    total: 18,
    rules: [
      'base 5',
      'flower_none 1',
      'yi_tiao_long 10',
      'du_du 2',
    ],
  },
  {
    name: 'Find the melds: an exposed meld stays in its slot (F3)',
    prefs: { autoMelds: true },
    hand: `
1  m1 m4 m7
2  m2 m5 m8
3 exposed  z5 z5 z5
4  m3 m6 m9
5  p3 p4 p5
pair  z1 *z1`,
    melds: ['m1 m2 m3', 'm4 m5 m6', 'z5 z5 z5', 'm7 m8 m9', 'p3 p4 p5', 'z1 z1'],
    total: 19,
    rules: [
      'base 5',
      'flower_none 1',
      'yi_tiao_long 10',
      'zi_pung 1',
      'du_du 2',
    ],
  },
  {
    name: 'Find the melds: taps with no slot picked fill the melds in order (F3)',
    prefs: { autoMelds: true },
    steps: ['m1', 'm2', 'm3', 'm4'],
    melds: ['m1 m2 m3', 'm4'],
    active: null,
  },
  {
    name: 'Find the melds and pick wilds together (F1, F3)',
    prefs: { autoWild: true, autoMelds: true },
    hand: `
wild: p9
1  m1 p9 m7
2  m2 m5 m8
3  m3 m6 m9
4  b2 b2 b2
5  p3 p4 p5
pair  z1 *z1`,
    melds: ['b2 b2 b2', 'm1 m2 m3', 'p9 m5 m6', 'm7 m8 m9', 'p3 p4 p5', 'z1 z1'],
    total: 19,
    rules: [
      'base 5',
      'flower_none 1',
      'yi_tiao_long 10',
      'du_du 2',
      'yi_bao 1',
    ],
  },

  // ── Entering tiles ──
  {
    name: 'A different tile after a finished pung starts the next meld (v37)',
    steps: ['slot 1', 'z1', 'z1', 'z1', 'm1'],
    melds: ['z1 z1 z1', 'm1'],
    active: 2,
  },
  {
    name: 'A full meld jumps to the next empty one (F2)',
    steps: ['slot 1', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6'],
    melds: ['m1 m2 m3', 'm4 m5 m6'],
    active: 3,
  },
  {
    name: 'A pung grows to a kang, then the next tile starts meld 2',
    steps: ['slot 1', 'z1', 'z1', 'z1', 'z1', 'm1'],
    melds: ['z1 z1 z1 z1', 'm1'],
  },
  {
    name: 'Removing a tile keeps the ★ on its tile (v37)',
    steps: ['slot 1', 'm1', 'm2', 'm3', 'star 1 3', 'x 1 1'],
    melds: ['m2 m3'],
    winning: 'm3 in slot 1',
  },
];
