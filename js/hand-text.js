// ── Hand Text ─────────────────────────────────────────────────────────────────
// Reads a hand written in the ⧉ Copy text format (handToText in app.js) back
// into a plain object, so 📋 Paste can load a hand from a chat, a bug report or
// a photo read by the mj-photo skill. Pure: no DOM and no app state, so it can
// be tested on its own.
//
// What it reads, one item per line, in any order:
//   wild: m7                           or  wild: none
//   1 concealed sequence  m5 m6 *m7    a meld: tiles, * on the winning tile,
//   2 exposed pung  z1 z1 z1           exposed (or open) for an exposed meld;
//                                      concealed, or nothing, is concealed
//   pair  z5 z5                        the pair (a line of 2 tiles also counts)
//   m7>p3                              a wild played as p3; z7>m7 is 白 in the wild's place
//   flowers: f1, f6                    or  flowers: none
//   won: self-draw; dealer: the winner (streak 2); base: 5
// Copy text writes only ASCII, so a hand can be typed back on any keyboard.
// Meld numbers and the sequence/pung/kang labels are optional; the app works
// the type out again from the tiles. base: is the 底 to score this hand with.
// Everything from a "total:" line on is ignored, so a full Copy text pastes as
// is. Lines with no tile ids in them (a title, a remark) are skipped.
//
// Older Copy text wrote 暗/明 and 順/刻/槓, and those still read. Tiles can also
// be written the way the app labels them (B4, M4, C4 for circles, any case),
// or in Chinese (4餅, 4筒, 四萬, 7條, 7索, 東, 白). Tiles may be separated by
// spaces or commas.

const HAND_TEXT_MELD_LABELS = new Set([
  '暗', '順', '刻', '槓', '?', '？',
  'concealed', 'closed', 'hidden', 'sequence', 'seq', 'chow', 'run', 'pung', 'pong', 'kang', 'kong', 'gang',
]);
const HAND_TEXT_EXPOSED     = new Set(['明', 'exposed', 'open']);
const HAND_TEXT_TILE_SHAPE  = /^\*?[bmpczf]\d+(>\S*)?$/i;  // looks like a tile, valid or not
const HAND_TEXT_COND_KEYS   = /^(won|dealer|wintype|instant|flowerspecial|nigu|base)\b/i;
const HAND_TEXT_SUITS       = { b: 'b', m: 'm', p: 'p', c: 'p', z: 'z' };
const HAND_TEXT_CN_SUITS    = { '萬': 'm', '万': 'm', '筒': 'p', '餅': 'p', '饼': 'p', '條': 'b', '条': 'b', '索': 'b' };
const HAND_TEXT_CN_NUMBERS  = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '伍': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const HAND_TEXT_CN_HONORS   = { '東': 'z1', '东': 'z1', '南': 'z2', '西': 'z3', '北': 'z4', '中': 'z5', '發': 'z6', '发': 'z6', '白': 'z7' };

// One tile written any of the accepted ways, as its id (m4), or null
function tileIdFromText(s) {
  let m = /^([bmpcz])([1-9])$/i.exec(s);
  if (m) {
    const id = HAND_TEXT_SUITS[m[1].toLowerCase()] + m[2];
    return id[0] === 'z' && Number(m[2]) > 7 ? null : id;
  }
  m = /^([1-9一二三四五伍六七八九])([萬万筒餅饼條条索])$/.exec(s);
  if (m) return HAND_TEXT_CN_SUITS[m[2]] + (HAND_TEXT_CN_NUMBERS[m[1]] || m[1]);
  return HAND_TEXT_CN_HONORS[s] || null;
}

// A tile token: optional * (winning tile), the tile, optional >tile (what a wild plays as)
function parseTileToken(tok) {
  const m = /^(\*)?([^*>]+)(?:>(.+))?$/.exec(tok);
  if (!m) return null;
  const id = tileIdFromText(m[2]);
  const sub = m[3] === undefined ? null : tileIdFromText(m[3]);
  if (!id || (m[3] !== undefined && !sub)) return null;
  return { star: !!m[1], id, sub };
}

// Some copy paths (a share sheet, a link, a phone's clipboard sync) hand the
// text over URL-encoded, so a paste arrives as "wild:%20p7%0A1%20%E6%9A%97...".
// Hand text never contains %20 or %0A itself, so seeing either means decode.
function decodeEncodedHandText(text) {
  if (!/%(20|0a)/i.test(text)) return text;
  // Decode run by run, so one stray % does not stop the rest from decoding
  return text.replace(/\+/g, ' ').replace(/(%[0-9a-f]{2})+/gi, run => {
    try { return decodeURIComponent(run); } catch { return run; }
  });
}

function parseHandText(text, options = {}) {
  const errors = [];
  const melds = [];       // { tiles, concealed, subs, win, line }
  let pair = null;
  let wildTileId = null;
  let flowers = [];
  const conditions = {};

  const lines = decodeEncodedHandText(String(text || '')).split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const where = `Line ${n + 1}`;
    // Chat apps and code blocks add bullets, backticks and odd spaces
    const line = lines[n].replace(/[` 　]/g, ' ').replace(/^\s*[-•>]\s+/, '').trim();
    if (!line) continue;

    if (/^total\s*:/i.test(line)) break;           // the score part of a Copy text
    if (/^(mj scorer|zi muo|key\s*:)/i.test(line)) continue;

    const keyed = line.match(/^(wild|flowers?)\s*:\s*(.*)$/i);
    if (keyed) {
      const key = keyed[1].toLowerCase();
      const rest = keyed[2].trim();
      if (key === 'wild') {
        wildTileId = parseWildValue(rest, where, errors);
      } else {
        flowers = parseFlowerValue(rest, where, errors);
      }
      continue;
    }

    if (HAND_TEXT_COND_KEYS.test(line)) {
      parseConditions(line, where, conditions, errors, options);
      continue;
    }

    const tokens = line.split(/[\s,，、]+/).filter(Boolean);
    if (!tokens.some(t => parseTileToken(t) || HAND_TEXT_TILE_SHAPE.test(t))) continue;  // not a hand line

    const meld = { tiles: [], concealed: true, subs: {}, win: null, line: n + 1 };
    let isPair = false;
    for (const tok of tokens) {
      if (/^(pair|對|將)$/i.test(tok)) { isPair = true; continue; }
      if (/^\d+[.:)]?$/.test(tok) && meld.tiles.length === 0) continue;  // meld number
      if (HAND_TEXT_EXPOSED.has(tok.toLowerCase())) { meld.concealed = false; continue; }
      if (HAND_TEXT_MELD_LABELS.has(tok.toLowerCase())) continue;

      const parsed = parseTileToken(tok);
      if (!parsed) {
        errors.push(/^\*?f\d/i.test(tok)
          ? `${where}: flowers go on the "flowers:" line, not in a meld (${tok})`
          : `${where}: "${tok}" is not a tile id (b1 to b9, m1 to m9, p1 to p9 or C1 to C9, z1 to z7)`);
        continue;
      }
      const { star, id, sub } = parsed;
      const ti = meld.tiles.length;
      meld.tiles.push(id);
      if (star) {
        if (meld.win !== null) errors.push(`${where}: more than one tile is marked * (winning tile)`);
        meld.win = ti;
      }
      if (sub) meld.subs[ti] = sub;
    }
    if (meld.tiles.length === 0) continue;

    // An unlabelled 2-tile line is the pair, if the pair is not written yet
    if (!isPair && meld.tiles.length === 2 && !pair && !melds.some(x => x.implicitPair)) {
      isPair = true;
      meld.implicitPair = true;
    }
    if (isPair) {
      if (pair && pair.implicitPair && !meld.implicitPair) {
        // A line labelled pair wins over an unlabelled 2-tile line read as the
        // pair earlier: that one goes back in as a meld, in its own place
        melds.push(pair);
        melds.sort((a, b) => a.line - b.line);
        pair = meld;
      } else if (pair) {
        errors.push(`${where}: a second pair (a hand has one pair)`);
      } else {
        pair = meld;
      }
    } else {
      melds.push(meld);
    }
  }

  // ── Checks that need the whole hand ──
  if (melds.length > 5) errors.push(`${melds.length} melds: a hand has 5 melds and a pair`);
  for (const [i, meld] of melds.slice(0, 5).entries()) {
    if (meld.tiles.length > 4) errors.push(`Line ${meld.line}: meld ${i + 1} has ${meld.tiles.length} tiles (at most 4, for a kang)`);
  }
  if (pair && pair.tiles.length > 2) errors.push(`Line ${pair.line}: the pair has ${pair.tiles.length} tiles`);

  const allGroups = [...melds, ...(pair ? [pair] : [])];
  const counts = {};
  for (const g of allGroups) for (const id of g.tiles) counts[id] = (counts[id] || 0) + 1;
  for (const [id, c] of Object.entries(counts)) {
    if (c > 4) errors.push(`${c} × ${id}: a set has only 4 of each tile`);
  }

  const winners = allGroups.filter(g => g.win !== null);
  if (winners.length > 1) errors.push('More than one tile is marked * (winning tile)');

  // A wild written a>b: a must be the wild, or 白 standing in for the wild's face
  const baiStands = !!wildTileId && TILE_BY_ID[wildTileId].suit !== 'z';
  for (const g of allGroups) {
    for (const [ti, sub] of Object.entries(g.subs)) {
      const id = g.tiles[ti];
      if (!wildTileId) {
        errors.push(`Line ${g.line}: ${id}>${sub} needs a "wild:" line saying which tile is wild`);
      } else if (id === 'z7' && baiStands) {
        if (sub !== wildTileId) errors.push(`Line ${g.line}: 白 stands in for the wild's face (${wildTileId}), so it is z7>${wildTileId}, not z7>${sub}`);
        delete g.subs[ti];                         // automatic, nothing to store
      } else if (id !== wildTileId) {
        errors.push(`Line ${g.line}: ${id} is not the wild (${wildTileId}), so it cannot play as ${sub}`);
      } else if (sub === 'z7' && baiStands) {
        errors.push(`Line ${g.line}: a wild cannot play as 白 while 白 stands in for ${wildTileId}`);
      } else if (sub === id) {
        delete g.subs[ti];                         // a wild played as itself (寶歸位)
      }
    }
  }

  // A 4-tile meld has to be a kang once the wilds are played
  const resolve = (g, ti) => {
    const id = g.tiles[ti];
    if (id === 'z7' && baiStands) return wildTileId;
    return g.subs[ti] || id;
  };
  for (const [i, meld] of melds.slice(0, 5).entries()) {
    if (meld.tiles.length !== 4) continue;
    const r = meld.tiles.map((_, ti) => resolve(meld, ti));
    if (!r.every(id => id === r[0])) errors.push(`Line ${meld.line}: meld ${i + 1} has 4 tiles but they are not 4 of a kind (a kang)`);
  }

  let winningTile = null;
  if (winners.length === 1) {
    const g = winners[0];
    winningTile = `${g === pair ? 5 : melds.indexOf(g)}-${g.win}`;
  }

  const strip = g => ({ tiles: g.tiles, concealed: g.concealed, subs: g.subs });
  return {
    errors,
    hand: {
      wildTileId,
      melds: melds.slice(0, 5).map(strip),
      pair: pair ? strip(pair) : null,
      winningTile,
      flowers,
      conditions,
    },
  };
}

function parseWildValue(rest, where, errors) {
  if (!rest || /^(?:none\b|no\b|-+$)/i.test(rest)) return null;
  const word = rest.split(/\s+/)[0];
  const id = tileIdFromText(word);
  if (id) return id;
  errors.push(`${where}: wild "${word}" is not a tile id (b1 to b9, m1 to m9, p1 to p9 or C1 to C9, z1 to z7)`);
  return null;
}

function parseFlowerValue(rest, where, errors) {
  if (!rest || /^(?:none\b|no\b|-+$)/i.test(rest)) return [];
  const found = [];
  for (const tok of rest.match(/\bf\d+\b/gi) || []) {
    const id = tok.toLowerCase();
    if (!/^f[1-8]$/.test(id)) { errors.push(`${where}: "${tok}" is not a flower (f1 to f8)`); continue; }
    if (!found.includes(id)) found.push(id);
  }
  if (found.length === 0) errors.push(`${where}: no flower ids found (f1 to f8, or "none")`);
  return found;
}

// "won: self-draw; dealer: the winner (streak 2); winType: qiang_gang; niGu; base: 5"
// (older Copy text joined them with ·)
function parseConditions(line, where, conditions, errors, options) {
  for (const part of line.split(/\s*[·|;]\s*/)) {
    const m = part.match(/^(\w+)\s*:?\s*(.*)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    const v = value.toLowerCase();

    if (key === 'won') {
      if (/^(self|self-draw|自摸)/.test(v)) conditions.wonFrom = 'self';
      else if (/^(discard|other)/.test(v)) conditions.wonFrom = 'other';
      else errors.push(`${where}: won "${value}" should be self-draw or discard`);
    } else if (key === 'dealer') {
      if (/winner/.test(v)) conditions.dealerRole = 'winner';
      else if (/discarder/.test(v)) conditions.dealerRole = 'discarder';
      else if (/payer|not involved|other|none/.test(v)) conditions.dealerRole = 'other';
      else errors.push(`${where}: dealer "${value}" should be the winner, the discarder or other`);
      const streak = v.match(/streak\s*(\d+)/);
      if (streak) conditions.dealerStreak = Math.min(20, Number(streak[1]));
    } else if (key === 'wintype') {
      setChoice(conditions, 'winType', value, options.winTypes, where, errors);
    } else if (key === 'instant') {
      setChoice(conditions, 'instantWin', value, options.instantWins, where, errors);
    } else if (key === 'flowerspecial') {
      setChoice(conditions, 'flowerSpecial', value, options.flowerSpecials, where, errors);
    } else if (key === 'nigu') {
      conditions.niGu = !/^(false|no|0)$/.test(v);
    } else if (key === 'base') {
      const n = Number(v);
      if (/^\d+$/.test(v) && n <= 99) conditions.basePoints = n;
      else errors.push(`${where}: base "${value}" should be a number from 0 to 99`);
    }
  }
}

function setChoice(conditions, key, value, allowed, where, errors) {
  if (allowed && !allowed.includes(value)) {
    errors.push(`${where}: ${key} "${value}" is not one of ${allowed.join(', ')}`);
    return;
  }
  conditions[key] = value;
}
