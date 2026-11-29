// ── Scoring Engine ────────────────────────────────────────────────────────────
//
// Input: hand object produced by app.js
// {
//   melds: [ { tiles:[id,...], type:'sequence'|'pung'|'kang', concealed:bool,
//              won:bool }, ... ],
//   pair:  [ id, id ],
//   (tiles are as played, wilds already resolved; won marks the meld that
//    holds the winning tile)
//   flowers: [id, ...],
//   conditions: { dealerBonus, dealerStreak, wonFrom, menQing, allFrontType,
//                 winType, instantWin, wildcards, moBao, baoGuiWei,
//                 flowerCount, flowerSpecial, niGu, basePoints }
// }
//
// dealerBonus follows the Taiwanese rule: the dealer's fan (庄家 + 連莊) is
// added to every payment the dealer is part of, as winner or as payer.
//   'all'         the dealer won, or the dealer discarded the winning tile
//   'dealer_only' a non-dealer self-drew, so only the dealer's share carries it
//   'none'        a non-dealer won off another non-dealer's discard
//
// Returns: { total, dealerPays, rows: [{...rule, fanEarned, dealerOnly}] }
//   total       what each payer pays (every payer, unless dealerPays is set)
//   dealerPays  the dealer's larger share when dealerBonus is 'dealer_only',
//               otherwise null

// ── Helpers ───────────────────────────────────────────────────────────────────

function tileObj(id) { return TILE_BY_ID[id]; }
function suit(id)    { return tileObj(id)?.suit; }
function val(id)     { return tileObj(id)?.value; }

function allTiles(hand) {
  return [...hand.melds.flatMap(m => m.tiles), ...hand.pair];
}

function meldSuit(meld) { return suit(meld.tiles[0]); }

function isHonor(id) { return suit(id) === 'z'; }
function isTerminal(id) { return !isHonor(id) && (val(id) === 1 || val(id) === 9); }
function isSimple(id) { return !isHonor(id) && !isTerminal(id); }

// All suits present in entire hand (melds + pair)
function suitsInHand(hand) {
  return new Set(allTiles(hand).map(id => suit(id)));
}

function allSameSuit(hand) {
  const suits = suitsInHand(hand);
  return suits.size === 1 && !suits.has('z');
}

function allOneSuitPlusHonors(hand) {
  const suits = suitsInHand(hand);
  const nonZ = [...suits].filter(s => s !== 'z');
  return nonZ.length === 1 && suits.has('z');
}

// 暗刻: concealed pungs and concealed kangs. A pung finished by a discard was
// made from another player's tile, so on a discard win it counts as exposed.
function concealedPungCount(hand) {
  const offDiscard = hand.conditions.wonFrom !== 'self';
  return hand.melds.filter(m =>
    m.tiles.length > 0 && m.concealed && m.type !== 'sequence' && !(m.won && offDiscard)
  ).length;
}

// 四歸 (four return): all four copies of one tile held without declaring them a
// kang, split over the melds and the pair. 444 + 345 is two groups (四歸一),
// 123 + 123 + 33 is three (四歸二), 123 + 123 + 234 + 345 is four (四歸三).
// A declared kang is not split, so it is left out. Tiles are read as played, so
// a wild playing the tile counts as one of its copies.
// Returns, for each tile with four or more copies, how many groups they sit in.
function siGuiSpreads(hand) {
  const groups = [...hand.melds.filter(m => m.type !== 'kang').map(m => m.tiles), hand.pair];
  const copies = {};
  const spread = {};
  for (const tiles of groups) {
    for (const id of tiles) copies[id] = (copies[id] || 0) + 1;
    for (const id of new Set(tiles)) spread[id] = (spread[id] || 0) + 1;
  }
  return Object.keys(copies).filter(id => copies[id] >= 4).map(id => spread[id]);
}

// ── Auto Detectors ────────────────────────────────────────────────────────────

const detectors = {

  // Pair
  pair_258(hand) {
    // Number tiles only: honors carry internal values too (南 = 2, 中 = 5)
    if (isHonor(hand.pair[0])) return false;
    return [2, 5, 8].includes(val(hand.pair[0]));
  },

  // Flowers
  flower_none(hand) {
    return hand.flowers.length === 0 && hand.conditions.flowerCount === 0;
  },

  // 1/9 Patterns
  lao_shao(hand) {
    // 111+999 or 123+789 of same suit, appearing together
    const melds = hand.melds;
    const suitGroups = {};
    for (const m of melds) {
      const s = meldSuit(m);
      if (s === 'z') continue;
      if (!suitGroups[s]) suitGroups[s] = [];
      suitGroups[s].push(m);
    }
    for (const [, grp] of Object.entries(suitGroups)) {
      // First three sorted values, so a kong of 1s still reads as 1,1,1
      const keys = grp.map(m => m.tiles.map(val).sort((a,b) => a-b).slice(0, 3).join());
      const count = (k) => keys.filter(x => x === k).length;
      if (count('1,1,1') && count('9,9,9')) return true;
      // An 一條龍 (123+456+789) already pays for its 123 and 789, so they don't
      // count again here. A second 123 and 789 in the same suit still would.
      let n123 = count('1,2,3');
      let n789 = count('7,8,9');
      if (n123 && n789 && count('4,5,6')) { n123--; n789--; }
      if (n123 && n789) return true;
    }
    return false;
  },

  duan_yao(hand) {
    return allTiles(hand).every(id => isSimple(id));
  },

  yi_tiao_long(hand) {
    // 123 + 456 + 789 in one suit
    const suits = ['b', 'm', 'p'];
    for (const s of suits) {
      const seqs = hand.melds.filter(m => m.type === 'sequence' && meldSuit(m) === s);
      if (seqs.length < 3) continue;
      const valSets = seqs.map(m => m.tiles.map(val).sort((a,b)=>a-b));
      const has123 = valSets.some(v => v.join() === '1,2,3');
      const has456 = valSets.some(v => v.join() === '4,5,6');
      const has789 = valSets.some(v => v.join() === '7,8,9');
      if (has123 && has456 && has789) return true;
    }
    return false;
  },

  hun_yao(hand) {
    // Only 1/9 terminals and honors (pungs or 123/789 sequences)
    const allowed = (m) => {
      const vs = m.tiles.map(val);
      const s = meldSuit(m);
      if (s === 'z') return true;
      if (m.type !== 'sequence') return vs.every(v => v === 1 || v === 9);
      const sorted = [...vs].sort((a,b)=>a-b);
      return (sorted.join() === '1,2,3' || sorted.join() === '7,8,9');
    };
    if (!hand.melds.every(allowed)) return false;
    const pv = val(hand.pair[0]);
    const ps = suit(hand.pair[0]);
    return ps === 'z' || pv === 1 || pv === 9;
  },

  quan_dai_yao(hand) {
    // Every meld/pair contains a 1 or 9 (no honors)
    if (suitsInHand(hand).has('z')) return false;
    const meldHas19 = (m) => m.tiles.some(id => val(id) === 1 || val(id) === 9);
    if (!hand.melds.every(meldHas19)) return false;
    return val(hand.pair[0]) === 1 || val(hand.pair[0]) === 9;
  },

  quan_yao(hand) {
    // All pungs of 1s and 9s, no sequences, no honors
    if (suitsInHand(hand).has('z')) return false;
    const onlyTermPung = (m) =>
      m.type !== 'sequence' && m.tiles.every(id => val(id) === 1 || val(id) === 9);
    if (!hand.melds.every(onlyTermPung)) return false;
    const pv = val(hand.pair[0]);
    return pv === 1 || pv === 9;
  },

  // Winds/Dragons
  zi_pung(hand) {
    // Returns COUNT (number of honor pungs), handled as count
    return hand.melds.filter(m => m.type !== 'sequence' && meldSuit(m) === 'z').length;
  },

  wu_zi(hand) {
    return !suitsInHand(hand).has('z');
  },

  wu_zi_wu_hua(hand) {
    return !suitsInHand(hand).has('z') &&
           hand.flowers.length === 0 &&
           hand.conditions.flowerCount === 0;
  },

  xiao_san_yuan(hand) {
    const dragonIds = ['z5','z6','z7'];
    const pungIds = hand.melds
      .filter(m => m.type !== 'sequence' && meldSuit(m) === 'z')
      .map(m => m.tiles[0]);
    const dragonPungs = pungIds.filter(id => dragonIds.includes(id)).length;
    const pairIsDragon = dragonIds.includes(hand.pair[0]);
    return dragonPungs === 2 && pairIsDragon;
  },

  da_san_yuan(hand) {
    const dragonIds = new Set(['z5','z6','z7']);
    const pungIds = hand.melds
      .filter(m => m.type !== 'sequence')
      .map(m => m.tiles[0]);
    const dragonPungs = new Set(pungIds.filter(id => dragonIds.has(id)));
    return dragonPungs.size === 3;
  },

  xiao_san_feng(hand) {
    const windIds = ['z1','z2','z3','z4'];
    const pungIds = hand.melds
      .filter(m => m.type !== 'sequence' && meldSuit(m) === 'z')
      .map(m => m.tiles[0]);
    const windPungs = pungIds.filter(id => windIds.includes(id)).length;
    const pairIsWind = windIds.includes(hand.pair[0]);
    return windPungs === 2 && pairIsWind;
  },

  da_san_feng(hand) {
    const windIds = new Set(['z1','z2','z3','z4']);
    const pungIds = hand.melds
      .filter(m => m.type !== 'sequence')
      .map(m => m.tiles[0]);
    const windPungs = new Set(pungIds.filter(id => windIds.has(id)));
    return windPungs.size === 3;
  },

  xiao_si_xi(hand) {
    const windIds = new Set(['z1','z2','z3','z4']);
    const pungIds = hand.melds
      .filter(m => m.type !== 'sequence')
      .map(m => m.tiles[0]);
    const windPungs = new Set(pungIds.filter(id => windIds.has(id)));
    const pairIsWind = windIds.has(hand.pair[0]);
    return windPungs.size === 3 && pairIsWind;
  },

  da_si_xi(hand) {
    const windIds = new Set(['z1','z2','z3','z4']);
    const pungIds = hand.melds
      .filter(m => m.type !== 'sequence')
      .map(m => m.tiles[0]);
    const windPungs = new Set(pungIds.filter(id => windIds.has(id)));
    return windPungs.size === 4;
  },

  // Pung
  xiao_ping(hand) {
    const allSeq = hand.melds.every(m => m.type === 'sequence');
    const hasFlowers = hand.flowers.length > 0 || hand.conditions.flowerCount > 0;
    return allSeq && hasFlowers;
  },

  da_ping(hand) {
    return hand.melds.every(m => m.type === 'sequence') &&
           hand.flowers.length === 0 &&
           hand.conditions.flowerCount === 0;
  },

  er_an_ke(hand) { return concealedPungCount(hand) === 2; },
  san_an_ke(hand) { return concealedPungCount(hand) === 3; },
  si_an_ke(hand)  { return concealedPungCount(hand) === 4; },
  wu_an_ke(hand)  { return concealedPungCount(hand) === 5; },

  peng_peng_hu(hand) {
    return hand.melds.every(m => m.type !== 'sequence');
  },

  // 四歸: all four copies of one tile split over 2, 3 or 4 groups. Each returns
  // how many tiles qualify at its level, so a tile pays one level only.
  si_gui_yi(hand)  { return siGuiSpreads(hand).filter(n => n === 2).length; },
  si_gui_er(hand)  { return siGuiSpreads(hand).filter(n => n === 3).length; },
  si_gui_san(hand) { return siGuiSpreads(hand).filter(n => n === 4).length; },

  // Repeated Patterns
  yi_ban_gao(hand) {
    // 2 identical sequences in same suit
    const seqKey = m => meldSuit(m) + m.tiles.map(val).sort((a,b)=>a-b).join();
    const keys = hand.melds.filter(m => m.type === 'sequence').map(seqKey);
    const seen = {}; let count = 0;
    for (const k of keys) {
      seen[k] = (seen[k] || 0) + 1;
      if (seen[k] === 2) count++;
    }
    return count;
  },

  wei_ba(hand) {
    // Three numbers in a row in one suit, two of them pungs and one the pair,
    // with the pair in any place: 111+222+33, 11+222+333 or 111+22+333
    const ps = suit(hand.pair[0]);
    if (!ps || ps === 'z') return false;
    const pv = val(hand.pair[0]);
    const pungVals = hand.melds
      .filter(m => m.type !== 'sequence' && meldSuit(m) === ps)
      .map(m => val(m.tiles[0]));
    for (const a of pungVals) {
      for (const b of pungVals) {
        if (a >= b) continue;
        const run = [a, b, pv].sort((x, y) => x - y);
        if (run[1] === run[0] + 1 && run[2] === run[1] + 1) return true;
      }
    }
    return false;
  },

  san_xiang_feng(hand) {
    // Same sequence in 3 suits OR same pung in 3 suits OR 3 consecutive pungs in 1 suit
    const numSuits = ['b','m','p'];
    // Same seq in 3 suits
    const seqGroups = {};
    for (const m of hand.melds.filter(m => m.type === 'sequence')) {
      const key = m.tiles.map(val).sort((a,b)=>a-b).join();
      if (!seqGroups[key]) seqGroups[key] = new Set();
      seqGroups[key].add(meldSuit(m));
    }
    for (const [, suits] of Object.entries(seqGroups)) {
      if (suits.size === 3) return true;
    }
    // Same pung in 3 suits
    const pungGroups = {};
    for (const m of hand.melds.filter(m => m.type !== 'sequence' && meldSuit(m) !== 'z')) {
      const key = val(m.tiles[0]);
      if (!pungGroups[key]) pungGroups[key] = new Set();
      pungGroups[key].add(meldSuit(m));
    }
    for (const [, suits] of Object.entries(pungGroups)) {
      if (suits.size === 3) return true;
    }
    // 3 consecutive pungs in 1 suit
    for (const s of numSuits) {
      const pVals = hand.melds
        .filter(m => m.type !== 'sequence' && meldSuit(m) === s)
        .map(m => val(m.tiles[0])).sort((a,b)=>a-b);
      for (let i = 0; i + 2 < pVals.length; i++) {
        if (pVals[i+1] === pVals[i]+1 && pVals[i+2] === pVals[i]+2) return true;
      }
    }
    return false;
  },

  shuang_long_bao(hand) {
    // 2 pairs of identical sequences: 123+123+456+456
    const seqKey = m => meldSuit(m) + m.tiles.map(val).sort((a,b)=>a-b).join();
    const keys = hand.melds.filter(m => m.type === 'sequence').map(seqKey);
    const seen = {};
    for (const k of keys) seen[k] = (seen[k] || 0) + 1;
    const pairs = Object.values(seen).filter(c => c >= 2).length;
    return pairs >= 2;
  },

  // Special Hands
  wu_men_qi(hand) {
    // Winds (z1-z4) and dragons (z5-z7) are separate categories — both share suit 'z'
    const ids = allTiles(hand);
    const has = pred => ids.some(pred);
    return has(id => suit(id) === 'b')
        && has(id => suit(id) === 'm')
        && has(id => suit(id) === 'p')
        && has(id => suit(id) === 'z' && val(id) <= 4)
        && has(id => suit(id) === 'z' && val(id) >= 5);
  },

  hun_yi_se(hand) {
    return allOneSuitPlusHonors(hand);
  },

  qing_yi_se(hand) {
    return allSameSuit(hand);
  },

  // Special Hands
  shi_san_yao(hand) {
    // 17-tile variant: one each of the 13 orphan tiles must all appear in the hand.
    // The pair is one orphan duplicate; the remaining 3 tiles are the free meld.
    const orphans = ['b1','b9','m1','m9','p1','p9','z1','z2','z3','z4','z5','z6','z7'];
    const allIds  = [...hand.melds.flatMap(m => m.tiles), ...hand.pair];
    const covered = new Set(allIds.filter(id => orphans.includes(id)));
    return covered.size === 13;
  },

  // Wildcards — only relevant when a wild tile is chosen for this game
  wu_bao(hand) {
    return !!hand.conditions.hasWildTile && hand.conditions.wildcards === 0;
  },

  si_bao(hand) {
    return !!hand.conditions.hasWildTile && hand.conditions.wildcards >= 4;
  }
};

// Rules that read the meld structure, the pair or the wait
const MELD_SHAPE_RULES = [
  'pair_258', 'lao_shao', 'yi_tiao_long', 'hun_yao', 'quan_dai_yao', 'quan_yao',
  'zi_pung', 'xiao_san_yuan', 'da_san_yuan', 'xiao_san_feng', 'da_san_feng',
  'xiao_si_xi', 'da_si_xi', 'yi_du', 'dui_peng', 'du_du', 'xiao_ping', 'da_ping',
  'er_an_ke', 'san_an_ke', 'si_an_ke', 'wu_an_ke', 'peng_peng_hu', 'ming_gang',
  'an_gang', 'si_gui_yi', 'si_gui_er', 'si_gui_san', 'yi_ban_gao', 'wei_ba',
  'san_xiang_feng', 'shuang_long_bao', 'ban_qiu', 'quan_qiu',
];

// ── Main Score Calculator ─────────────────────────────────────────────────────

let _rules = null;

async function loadRules() {
  if (_rules) return _rules;
  const res = await fetch('./data/scoring.csv');
  const text = await res.text();
  _rules = parseCSV(text);
  return _rules;
}

function calculateScore(hand, rules) {
  // Strip empty meld slots so detectors only see assigned melds
  hand = { ...hand, melds: hand.melds.filter(m => m.tiles.length > 0) };
  const c = hand.conditions;
  const rows = [];
  const dealerIn = c.dealerBonus === 'all' || c.dealerBonus === 'dealer_only';
  const DEALER_RULES = new Set(['dealer', 'dealer_streak']);

  // Track which rules fired to apply exclusions
  const fired = new Set();

  // Evaluate each rule
  for (const rule of rules) {
    const { id, condition_type, fan: fanStr, notes } = rule;
    const fanBase = Number(fanStr) || 0;
    let fanEarned = 0;

    if (condition_type === 'auto') {
      const detector = detectors[id];
      if (!detector) continue;
      const result = detector(hand);
      if (typeof result === 'number') {
        fanEarned = result * fanBase;
      } else if (result) {
        fanEarned = fanBase;
      }
      if (fanEarned > 0) fired.add(id);

    } else if (condition_type === 'manual') {
      // Manual conditions mapped from hand.conditions
      const manualMap = {
        flower_7steal:   c.flowerSpecial === 'flower_7steal',
        flower_8win:     c.flowerSpecial === 'flower_8win',
        dealer:          dealerIn,
        zi_mo:           c.wonFrom === 'self' && !c.menQing,
        men_qing_zi_mo:  c.wonFrom === 'self' && c.menQing,
        yi_du:           c.waitType === 'yi_du',
        dui_peng:        c.waitType === 'dui_peng',
        du_du:           c.waitType === 'du_du',
        qiang_gang:      c.winType === 'qiang_gang',
        gang_shang_gang: c.winType === 'gang_shang_gang',
        ban_qiu:         c.allFrontType === 'ban_qiu',
        quan_qiu:        c.allFrontType === 'quan_qiu',
        tian_ting:       c.instantWin === 'tian_ting',
        tian_hu:         c.instantWin === 'tian_hu',
        di_hu:           c.instantWin === 'di_hu',
        ni_gu_ni_gu:     c.niGu,
        mo_bao:          c.moBao      && !!c.hasWildTile,
        bao_gui_wei:     c.baoGuiWei  && !!c.hasWildTile
      };
      if (manualMap[id]) {
        fanEarned = fanBase;
        fired.add(id);
      }

    } else if (condition_type === 'count') {
      const fanPer = Number((notes.match(/fan_per=(\d+)/) || [])[1] || 1);
      let cnt = 0;
      if (id === 'base')          cnt = c.basePoints;
      if (id === 'flower_each')   cnt = c.flowerCount;
      if (id === 'dealer_streak') cnt = dealerIn ? c.dealerStreak : 0;
      if (id === 'ming_gang')     cnt = hand.melds.filter(m => m.type === 'kang' && !m.concealed).length;
      if (id === 'an_gang')       cnt = hand.melds.filter(m => m.type === 'kang' && m.concealed).length;
      if (id === 'yi_bao')        cnt = c.wildcards;
      fanEarned = cnt * fanPer;
      if (fanEarned > 0) fired.add(id);
    }

    const dealerOnly = c.dealerBonus === 'dealer_only' && DEALER_RULES.has(id);
    rows.push({ ...rule, fanEarned, dealerOnly });
  }

  // ── Mutual Exclusions ────────────────────────────────────────────────────
  // Apply after first pass — zero out superseded rules

  function suppress(id) {
    const row = rows.find(r => r.id === id);
    if (row) row.fanEarned = 0;
  }

  // 清一色 supersedes 混一色
  if (fired.has('qing_yi_se')) suppress('hun_yi_se');

  // 全幺 supersedes 全帶幺 and 混幺
  if (fired.has('quan_yao')) { suppress('quan_dai_yao'); suppress('hun_yao'); }

  // 全帶幺 supersedes 混幺
  if (fired.has('quan_dai_yao')) suppress('hun_yao');

  // 大三元 supersedes 小三元
  if (fired.has('da_san_yuan')) suppress('xiao_san_yuan');

  // 大四喜 supersedes 小四喜, 大三風, 小三風
  if (fired.has('da_si_xi')) { suppress('xiao_si_xi'); suppress('da_san_feng'); suppress('xiao_san_feng'); }

  // 小四喜 supersedes 大三風, 小三風
  if (fired.has('xiao_si_xi')) { suppress('da_san_feng'); suppress('xiao_san_feng'); }

  // 大三風 supersedes 小三風
  if (fired.has('da_san_feng')) suppress('xiao_san_feng');

  // 大平 supersedes 小平 (da_ping already requires no flowers, xiao_ping requires flowers — mutually exclusive by logic, but enforce)
  if (fired.has('da_ping')) suppress('xiao_ping');

  // 五暗楷 supersedes lower an_ke counts
  if (fired.has('wu_an_ke')) { suppress('si_an_ke'); suppress('san_an_ke'); suppress('er_an_ke'); }
  else if (fired.has('si_an_ke')) { suppress('san_an_ke'); suppress('er_an_ke'); }
  else if (fired.has('san_an_ke')) suppress('er_an_ke');

  // 四寶 supersedes 一寶 count
  if (fired.has('si_bao')) suppress('yi_bao');

  // 雙龍抱 is two 一般高 already (123+123 and 456+456), so they don't pay again
  if (fired.has('shuang_long_bao')) suppress('yi_ban_gao');

  // 無字無花 supersedes 無字 and 無花
  if (fired.has('wu_zi_wu_hua')) { suppress('wu_zi'); suppress('flower_none'); }

  // 門清自摸 supersedes 自摸
  if (fired.has('men_qing_zi_mo')) suppress('zi_mo');

  // zi_pung (字) is per-pung via auto detector returning count — fanEarned already reflects that
  // No suppression needed there.

  // 十三幺 and 尼故尼故 are not built from melds, so the rules that read the
  // melds, the pair or the wait do not apply to them. 十三幺 also drops 五門齊,
  // since every 十三幺 has all five. Rules about the tiles as a whole (清一色,
  // 斷幺, 無字, ...) and about the win (自摸, flowers, dealer, wilds) still count.
  if (fired.has('shi_san_yao') || fired.has('ni_gu_ni_gu')) MELD_SHAPE_RULES.forEach(suppress);
  if (fired.has('shi_san_yao')) suppress('wu_men_qi');

  const sum = (rs) => rs.reduce((n, r) => n + r.fanEarned, 0);
  const total = sum(rows.filter(r => !r.dealerOnly));
  const dealerExtra = sum(rows.filter(r => r.dealerOnly));
  return { total, dealerPays: dealerExtra > 0 ? total + dealerExtra : null, rows };
}
