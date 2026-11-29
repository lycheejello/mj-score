// ── Arrange ───────────────────────────────────────────────────────────────────
// Pure helpers that split tiles into melds and a pair. The wait check uses
// them to find every tile a hand was waiting on, and "Find the melds for me"
// uses them to sort 17 tiles entered in any order. No DOM and no app state.

const TILE_ORDER = [
  ...['b', 'm', 'p'].flatMap(s => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(v => s + v)),
  'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7',
];
const TILE_INDEX = Object.fromEntries(TILE_ORDER.map((id, i) => [id, i]));

// A sequence can start at index i when i, i+1 and i+2 are one number suit
function seqStartOk(i) { return i >= 0 && i < 27 && i % 9 <= 6; }

function tileCounts(ids) {
  const counts = new Array(TILE_ORDER.length).fill(0);
  for (const id of ids) counts[TILE_INDEX[id]]++;
  return counts;
}

// Every way to split tiles into `melds` melds (pungs and sequences, no kangs)
// and one pair. `jokers` is how many wilds may play as anything. Each result
// is a list of groups (the pair last), and each group a list of
// { id, joker }: id is the tile it plays as, or null in a group made only of
// jokers, which can play as any meld or pair (the caller picks).
// Stops after `limit` results.
function splitHand(ids, jokers, melds, limit = 400) {
  const counts = tileCounts(ids);
  const results = [];
  const seen = new Set();
  const groups = [];
  let pair = null;

  const real = i => ({ id: TILE_ORDER[i], joker: false });
  const joker = i => ({ id: i === null ? null : TILE_ORDER[i], joker: true });

  function finish(j, m) {
    // Only jokers are left: they make the remaining melds and the pair
    if (j !== m * 3 + (pair ? 0 : 2)) return;
    const rest = [];
    for (let k = 0; k < m; k++) rest.push([joker(null), joker(null), joker(null)]);
    const all = [...groups, ...rest, pair || [joker(null), joker(null)]];
    const key = all.map(g => g.map(t => (t.joker ? '?' : '') + t.id).join(' ')).sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    results.push(all.map(g => g.map(t => ({ ...t }))));
  }

  // Each step uses the lowest real tile left, so a split is not found twice
  // in another order. Tiles above it may come from jokers instead.
  function rec(j, m) {
    if (results.length >= limit) return;
    const i = counts.findIndex(c => c > 0);
    if (i === -1) { finish(j, m); return; }

    const tryGroup = (group, used, jUsed, isPair) => {
      for (const k of used) counts[k]--;
      if (isPair) pair = group; else groups.push(group);
      rec(j - jUsed, isPair ? m : m - 1);
      if (isPair) pair = null; else groups.pop();
      for (const k of used) counts[k]++;
    };

    if (m > 0) {
      // Pung: 3 real, or real tiles topped up with jokers
      for (let r = Math.min(3, counts[i]); r >= 1; r--) {
        const jUsed = 3 - r;
        if (jUsed > j) continue;
        const group = [...Array(r).fill(0).map(() => real(i)), ...Array(jUsed).fill(0).map(() => joker(i))];
        tryGroup(group, Array(r).fill(i), jUsed, false);
      }
      // Sequences holding tile i as their lowest real tile: positions below i
      // must be jokers, positions above may be real or jokers
      for (let start = i - 2; start <= i; start++) {
        if (!seqStartOk(start) || Math.floor(start / 9) !== Math.floor(i / 9)) continue;
        const below = i - start;
        if (below > j) continue;
        const above = [i + 1, i + 2].filter(k => k <= start + 2);
        // Each position above: real when there is one, or a joker
        const choices = above.map(k => (counts[k] > 0 ? [true, false] : [false]));
        const combos = choices.reduce((acc, ch) => acc.flatMap(a => ch.map(c => [...a, c])), [[]]);
        for (const combo of combos) {
          const jUsed = below + combo.filter(c => !c).length;
          if (jUsed > j) continue;
          const group = [];
          const used = [i];
          for (let k = start; k < i; k++) group.push(joker(k));
          group.push(real(i));
          above.forEach((k, n) => {
            if (combo[n]) { group.push(real(k)); used.push(k); } else group.push(joker(k));
          });
          tryGroup(group, used, jUsed, false);
        }
      }
    }
    if (!pair) {
      if (counts[i] >= 2) tryGroup([real(i), real(i)], [i, i], 0, true);
      if (j >= 1) tryGroup([real(i), joker(i)], [i], 1, true);
    }
  }

  rec(jokers, melds);
  return results;
}

function canSplit(ids, melds) {
  return splitHand(ids, 0, melds, 1).length > 0;
}

// The tiles that would finish a hand: `ids` are the concealed tiles held
// before the winning tile, to be split into `melds` melds and a pair. A tile
// already held four times is not counted, since no copy is left to draw.
const _waitCache = new Map();
function waitingTiles(ids, melds) {
  const key = [...ids].sort().join(' ') + '/' + melds;
  if (_waitCache.has(key)) return _waitCache.get(key);
  const counts = tileCounts(ids);
  const outs = TILE_ORDER.filter((t, i) => counts[i] < 4 && canSplit([...ids, t], melds));
  if (_waitCache.size > 300) _waitCache.clear();
  _waitCache.set(key, outs);
  return outs;
}

// What a group made only of jokers can play as
function jokerMeldShapes() {
  const shapes = TILE_ORDER.map(id => [id, id, id]);
  for (let i = 0; i < 27; i++) if (seqStartOk(i)) shapes.push([TILE_ORDER[i], TILE_ORDER[i + 1], TILE_ORDER[i + 2]]);
  return shapes;
}
function jokerPairShapes() { return TILE_ORDER.map(id => [id, id]); }

// Every valid group of n tiles: pairs (2), pungs and sequences (3), kangs (4)
function groupShapes(n) {
  if (n === 2) return jokerPairShapes();
  if (n === 3) return jokerMeldShapes();
  if (n === 4) return TILE_ORDER.map(id => [id, id, id, id]);
  return [];
}
