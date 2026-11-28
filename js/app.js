// ── App State ─────────────────────────────────────────────────────────────────

const state = {
  // Tiles live directly in meld slots
  melds: [
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'pair',     concealed: true }  // index 5 = pair slot
  ],

  activeMeldIndex: null,      // index of the meld currently being filled (0-5), or null
  winningTile: null,          // 'meldIndex-tileIndex' of the winning tile
  selectedFlowers: new Set(), // flower tile ids currently toggled on
  wildTileId: null,           // which tile is the wildcard this game
  wildcardSubs: {},           // 'meldIndex-tileIndex' → substitute tile id

  conditions: {
    dealerRole: 'other',  // who the dealer is: 'winner' | 'discarder' | 'other'
    dealerStreak: 0,
    wonFrom: 'other', // 'self' | 'other' — self-draw vs won from opponent's discard
    winType: 'normal',
    instantWin: 'none',
    wildcards: 0,
    moBao: false,
    baoGuiWei: false,
    flowerCount: 0,
    flowerSpecial: 'none',
    niGu: false,
    basePoints: 0               // 底, set in init()
  },

  rules: [],
  ruleSet: 'tw'
};

// ── Helpers ───────────────────────────────────────────────────────────────────

// Count how many of each tile id are currently placed in melds
function getUsedCounts() {
  const counts = {};
  for (const meld of state.melds) {
    for (const id of meld.tiles) {
      counts[id] = (counts[id] || 0) + 1;
    }
  }
  return counts;
}

function getTotalTilesPlaced() {
  // The 4th tile of a kang is an extra draw — doesn't count toward 17
  return state.melds.reduce((sum, m, i) => {
    const count = (i < 5) ? Math.min(m.tiles.length, 3) : m.tiles.length;
    return sum + count;
  }, 0);
}

// 白 takes the place of the wild's natural face when the wild is a number tile
// (the four real copies of that face are the wilds). When the flipped tile is
// a wind or dragon the wild is an honor too, and 白 stays an ordinary 白; if the
// wild is 白 itself, the 白s are the wilds.
function baiStandsIn() {
  return !!state.wildTileId && TILE_BY_ID[state.wildTileId].suit !== 'z';
}

// Resolve wildcard tiles to their substitutes before validation:
//   z7 (白)   → wild tile, when baiStandsIn()
//   wild tile → sub if set, otherwise itself (stands for itself)
function resolveWilds(tiles, meldIndex) {
  return tiles.map((id, ti) => {
    if (id === 'z7' && baiStandsIn()) return state.wildTileId;
    if (state.wildTileId && id === state.wildTileId) {
      return state.wildcardSubs[`${meldIndex}-${ti}`] || id;
    }
    return id;
  });
}

// Which tiles of a meld are wilds standing in for another tile. A wild played
// as itself and a stand-in 白 are ordinary copies of their tile, so they are false.
function wildSubFlags(tiles, meldIndex) {
  const resolved = resolveWilds(tiles, meldIndex);
  return tiles.map((id, i) => id === state.wildTileId && resolved[i] !== id);
}

// Take one tile out of a meld. The tiles after it move up one place, and the
// ★ and the 寶 choices on them move with them, so nothing jumps to another tile.
function removeTileAt(meldIndex, ti) {
  const shift = (key) => {
    const [mi, i] = key.split('-').map(Number);
    if (mi !== meldIndex || i < ti) return key;
    return i === ti ? null : `${mi}-${i - 1}`;
  };
  if (state.winningTile) state.winningTile = shift(state.winningTile);
  const subs = {};
  for (const [key, sub] of Object.entries(state.wildcardSubs)) {
    const moved = shift(key);
    if (moved) subs[moved] = sub;
  }
  state.wildcardSubs = subs;
  state.melds[meldIndex].tiles.splice(ti, 1);
}

// The starred winning tile, if the ★ points at a tile that is still there
function winningTileExists() {
  if (!state.winningTile) return false;
  const [mi, ti] = state.winningTile.split('-').map(Number);
  return state.melds[mi]?.tiles[ti] !== undefined;
}

// Detect 摸寶: a self-draw whose winning tile is a copy of the wild tile.
// A stand-in 白 is an ordinary tile (the wild's natural face), not a wild, so it never counts.
function detectMoBao() {
  if (!state.wildTileId || !state.winningTile) return false;
  if (state.conditions.wonFrom !== 'self') return false;
  const [mi, ti] = state.winningTile.split('-').map(Number);
  return state.melds[mi]?.tiles[ti] === state.wildTileId;
}

// Detect 寶歸位: a copy of the wild tile played as itself. That is a wild with
// no substitute set, or one whose 寶? picker was set to the wild's own face.
// A stand-in 白 doesn't count, for the same reason as in detectMoBao.
function detectBaoGuiWei() {
  if (!state.wildTileId) return false;
  for (let mi = 0; mi < state.melds.length; mi++) {
    const tiles = state.melds[mi].tiles;
    for (let ti = 0; ti < tiles.length; ti++) {
      if (tiles[ti] !== state.wildTileId) continue;
      const sub = state.wildcardSubs[`${mi}-${ti}`];
      if (!sub || sub === state.wildTileId) return true;
    }
  }
  return false;
}

// Count wildcard tiles (z7 + wild tile) and sync to conditions panel
function updateWildcardCount() {
  const count = state.wildTileId
    ? state.melds.reduce((n, m) => n + m.tiles.filter(id => id === state.wildTileId).length, 0)
    : 0;
  state.conditions.wildcards = count;
  const badge = document.getElementById('wild-count-badge');
  if (count > 0) {
    badge.textContent = `${count} 寶`;
    badge.style.display = '';
  } else {
    badge.style.display = 'none';
  }
}

// ── Wildcard Picker ───────────────────────────────────────────────────────────

let _wildPickerKey = null;

// Open picker to set the game-level wild tile
function openWildTilePicker() {
  _wildPickerKey = null;
  const grid = document.getElementById('wild-picker-grid');
  document.getElementById('wild-picker-title').textContent = 'Which tile is wild? (the flipped tile + 1)';
  grid.innerHTML = '';
  for (const tile of ALL_REGULAR_TILES) {
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-${tile.suit}${state.wildTileId === tile.id ? ' selected-palette' : ''}`;
    btn.innerHTML = `<span class="tile-face">${tile.face}</span>`;
    btn.addEventListener('click', () => {
      setWildTile(tile.id);
      closeWildPicker();
    });
    grid.appendChild(btn);
  }
  document.getElementById('wild-picker').style.display = '';
}

// Open picker to set what a specific wildcard substitutes for
function openWildPicker(key) {
  _wildPickerKey = key;
  const current = state.wildcardSubs[key];
  document.getElementById('wild-picker-title').textContent = '寶 stands for…';
  const grid = document.getElementById('wild-picker-grid');
  grid.innerHTML = '';
  for (const tile of ALL_REGULAR_TILES) {
    if (tile.id === 'z7' && baiStandsIn()) continue;  // a stand-in 白 is not a valid sub
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-${tile.suit}${current === tile.id ? ' selected-palette' : ''}`;
    btn.innerHTML = `<span class="tile-face">${tile.face}</span>`;
    btn.addEventListener('click', () => {
      setWildSub(_wildPickerKey, tile.id);
      closeWildPicker();
    });
    grid.appendChild(btn);
  }
  document.getElementById('wild-picker').style.display = '';
}

function closeWildPicker() {
  document.getElementById('wild-picker').style.display = 'none';
  _wildPickerKey = null;
}

function setWildTile(tileId) {
  state.wildTileId = (state.wildTileId === tileId) ? null : tileId;
  state.wildcardSubs = {};  // reset subs when wild tile changes
  renderWildTileBtn();
  for (let i = 0; i < 6; i++) { updateMeldType(i); renderMeldSlot(i); }
  updateWildcardCount();
  updateLiveScore();
}

function setWildSub(key, subId) {
  state.wildcardSubs[key] = subId;
  const mi = Number(key.split('-')[0]);
  updateMeldType(mi);
  renderMeldSlot(mi);
  updateLiveScore();
}

function renderWildTileBtn() {
  const btn = document.getElementById('wild-tile-btn');
  if (!btn) return;
  if (state.wildTileId) {
    const tile = TILE_BY_ID[state.wildTileId];
    btn.innerHTML = `<span class="tile-face" style="font-size:1.1rem">${tile.face}</span> <span style="font-size:0.75rem">${tile.label}</span>`;
    btn.classList.add('active');
  } else {
    btn.textContent = '—';
    btn.classList.remove('active');
  }
}

// Infer meld type from the tiles placed in a slot.
// Returns 'sequence' | 'pung' | 'kang' | null (invalid/incomplete)
function detectMeldType(tiles) {
  if (tiles.length < 3) return null;
  const [a, b, c] = tiles;
  if (tiles.length === 4) return (a === b && b === c && c === tiles[3]) ? 'kang' : null;
  if (a === b && b === c) return 'pung';
  const suits = tiles.map(id => TILE_BY_ID[id]?.suit);
  const vals  = tiles.map(id => TILE_BY_ID[id]?.value).sort((x, y) => x - y);
  if (suits.every(s => s === suits[0] && s !== 'z') &&
      vals[1] === vals[0] + 1 && vals[2] === vals[1] + 1) return 'sequence';
  return null;
}

// After tiles change, update state.melds[i].type and the badge label
function updateMeldType(meldIndex) {
  if (meldIndex === 5) { state.melds[5].type = 'pair'; return; }
  const meld = state.melds[meldIndex];
  const detected = detectMeldType(resolveWilds(meld.tiles, meldIndex));
  meld.type = detected || 'sequence';

  const badge = document.querySelector(`.meld-type-badge[data-meld="${meldIndex}"]`);
  if (!badge) return;
  const labels = { sequence: '順', pung: '刻', kang: '槓' };
  badge.textContent = meld.tiles.length >= 3 ? (labels[detected] || '?') : '';
  badge.dataset.valid = (detected !== null || meld.tiles.length < 3) ? '1' : '0';
}

// Derive the wait shape from the starred winning tile.
// Returns 'yi_du', 'dui_peng', 'du_du', or 'normal'.
// yi_du fires either when a wild substitutes inside a single-out wait (downgrades du_du)
// or when the winning tile duplicates a tile placed elsewhere in the hand (multi-out long-chain case).
function detectWaitType() {
  if (!state.winningTile) return 'normal';
  const [mi, ti] = state.winningTile.split('-').map(Number);
  const meld = state.melds[mi];

  // Only a real wild playing as something else counts. A stand-in 白 is an ordinary tile.
  const meldUsesWildSub = (m, idx) => wildSubFlags(m.tiles, idx).some(Boolean);

  // Pair slot → single-out by definition
  if (mi === 5) {
    if (!meld || meld.tiles.length < 2) return 'normal';
    return meldUsesWildSub(meld, 5) ? 'yi_du' : 'du_du';
  }

  if (!meld || meld.tiles.length < 3) return 'normal';
  const resolved = resolveWilds(meld.tiles, mi);
  const detected = detectMeldType(resolved);
  if (!detected) return 'normal';

  // Any pung-completion (incl. shanpon) → dui_peng. Wild presence doesn't change this.
  if (detected === 'pung' || detected === 'kang') return 'dui_peng';

  if (detected === 'sequence') {
    const winVal = TILE_BY_ID[resolved[ti]]?.value;
    const vals = resolved.map(id => TILE_BY_ID[id]?.value).sort((a, b) => a - b);
    if (winVal == null || vals.length !== 3) return 'normal';

    const isSingleOut =
      (winVal === vals[1]) ||                       // kanchan (middle)
      (winVal === 7 && vals[2] === 9) ||            // 789 penchan
      (winVal === 3 && vals[0] === 1);              // 123 penchan
    if (isSingleOut) {
      return meldUsesWildSub(meld, mi) ? 'yi_du' : 'du_du';
    }

    // Multi-out (ryanmen): yi_du fires if winning tile id appears elsewhere in hand
    const winResolvedId = resolved[ti];
    for (let i = 0; i < state.melds.length; i++) {
      if (i === mi) continue;
      const otherResolved = resolveWilds(state.melds[i].tiles, i);
      if (otherResolved.includes(winResolvedId)) return 'yi_du';
    }
    return 'normal';
  }

  return 'normal';
}

function maxForSlot(meldIndex) {
  if (meldIndex === 5) return 2;
  // A 3-tile pung can grow to a 4-tile kang; sequences cap at 3. Read the tiles
  // as played, so a pung with a 寶 in it can still become a kang.
  const tiles = state.melds[meldIndex].tiles;
  if (tiles.length === 3) {
    const [a, b, c] = resolveWilds(tiles, meldIndex);
    return (a === b && b === c) ? 4 : 3;
  }
  return 4;
}

// Whether a tile tapped in the palette belongs in this slot. A finished pung
// takes only a 4th of its own tile (or a wild, which can play as it) to become
// a kang; any other tile is meant for the next meld.
function slotTakesTile(meldIndex, tileId) {
  const tiles = state.melds[meldIndex].tiles;
  if (meldIndex === 5 || tiles.length !== 3) return true;
  const [a] = resolveWilds(tiles, meldIndex);
  if (tileId === state.wildTileId) return true;
  const played = tileId === 'z7' && baiStandsIn() ? state.wildTileId : tileId;
  return played === a;
}

// ── Hand Check ────────────────────────────────────────────────────────────────
// Whether the placed tiles make a hand that can be scored. Calculate and the
// live score both use it, so neither scores a half-entered or broken hand.
// 十三幺 and 尼故尼故 are not built from melds: their tiles can sit in any slots.
// Returns { errors: [...], special: 'shi_san_yao' | 'ni_gu' | null }.

const ORPHAN_IDS = ['b1','b9','m1','m9','p1','p9','z1','z2','z3','z4','z5','z6','z7'];

// 十三幺 in the 17-tile game: one of each of the 13 orphans, one more orphan
// to pair with, and a meld from the tiles left over.
function isThirteenOrphans(tiles) {
  const rest = [...tiles];
  for (const id of ORPHAN_IDS) {
    const i = rest.indexOf(id);
    if (i === -1) return false;
    rest.splice(i, 1);
  }
  return rest.some((id, i) =>
    ORPHAN_IDS.includes(id) && detectMeldType(rest.filter((_, j) => j !== i)) !== null
  );
}

function checkHand() {
  const errors = [];
  const placed = getTotalTilesPlaced();
  if (placed !== 17) errors.push(`The hand has ${placed} of its 17 tiles.`);

  const played = state.melds.flatMap((m, i) => resolveWilds(m.tiles, i));
  const special = isThirteenOrphans(played) ? 'shi_san_yao'
                : state.conditions.niGu ? 'ni_gu' : null;
  if (special) return { errors, special };

  // All 13 orphans but not a 十三幺: say so once, not "not a meld" for every slot
  if (ORPHAN_IDS.every(id => played.includes(id))) {
    errors.push('十三幺 needs one more orphan to pair with and a meld from the other 3 tiles.');
    return { errors, special };
  }

  for (let i = 0; i < 5; i++) {
    const m = state.melds[i];
    if (m.tiles.length > 0 && detectMeldType(resolveWilds(m.tiles, i)) === null) {
      errors.push(`Meld ${i + 1} is not a sequence, pung or kang.`);
    }
  }
  const pair = resolveWilds(state.melds[5].tiles, 5);
  if (pair.length === 2 && pair[0] !== pair[1]) errors.push('The pair needs two of the same tile.');
  return { errors, special };
}

function isSlotFull(meldIndex) {
  return state.melds[meldIndex].tiles.length >= maxForSlot(meldIndex);
}

function allSlotsFull() {
  return state.melds.every((_, i) => isSlotFull(i));
}

// ── Ruleset Switching ─────────────────────────────────────────────────────────
// To add a new ruleset: drop a CSV in data/, add one entry to each map below,
// and add a <button class="ruleset-btn" data-set="..."> in the ruleset bar.

const RULESETS = {
  'mj-crew': './data/scoring.csv',
};

const RULESET_LABELS = {
  'mj-crew': 'MJ Crew',
};

async function switchRuleset(set) {
  if (!RULESETS[set]) set = 'mj-crew';  // e.g. a device that saved a rule set since removed
  const file = RULESETS[set];
  state.ruleSet = set;
  try {
    const res = await fetch(file);
    state.rules = parseCSV(await res.text());
  } catch (e) {
    console.warn('Could not load', file, e);
  }
  localStorage.setItem('mj-ruleset', set);
  document.querySelectorAll('.ruleset-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.set === set)
  );
}

function renderRulesScreen() {
  const label = RULESET_LABELS[state.ruleSet] || state.ruleSet;
  document.getElementById('rules-screen-title').textContent = label + ' — Rules';

  const wrap = document.getElementById('rules-table-wrap');
  wrap.innerHTML = '';

  // Group rules by category
  const grouped = [];
  const seen = {};
  for (const rule of state.rules) {
    if (!seen[rule.category]) {
      seen[rule.category] = [];
      grouped.push({ category: rule.category, rules: seen[rule.category] });
    }
    seen[rule.category].push(rule);
  }

  for (const { category, rules } of grouped) {
    const section = document.createElement('div');
    section.className = 'rules-section';

    const header = document.createElement('div');
    header.className = 'rules-category-header';
    header.textContent = category;
    section.appendChild(header);

    const table = document.createElement('table');
    table.className = 'rules-ref-table';
    for (const rule of rules) {
      const tr = document.createElement('tr');
      const condBadge = rule.condition_type === 'auto'   ? '<span class="cond-badge auto">auto</span>'
                      : rule.condition_type === 'count'  ? '<span class="cond-badge count">count</span>'
                      : '<span class="cond-badge manual">manual</span>';
      tr.innerHTML = `
        <td class="rr-name">
          <span class="rr-zh">${rule.chinese}</span>
          <span class="rr-py">${rule.pinyin}</span>
        </td>
        <td class="rr-desc">${rule.description_en} ${condBadge}</td>
        <td class="rr-fan">${rule.fan}</td>
      `;
      table.appendChild(tr);
    }
    section.appendChild(table);
    wrap.appendChild(section);
  }
}

// ── Base Points 底 ────────────────────────────────────────────────────────────
// Added to every hand. The default is the fan value of the `base` rule in the
// CSV; once changed, the player's value is kept on this device and survives
// Clear and Start Over.

const BASE_POINTS_KEY = 'mj-base-points';

function defaultBasePoints() {
  const rule = state.rules.find(r => r.id === 'base');
  return rule ? Number(rule.fan) || 0 : 0;
}

function setBasePoints(n) {
  const clamped = Math.max(0, Math.min(99, Math.round(Number(n)) || 0));
  state.conditions.basePoints = clamped;
  document.getElementById('base-points').value = clamped;
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  document.querySelector('.version-label').textContent = APP_VERSION;
  await switchRuleset(localStorage.getItem('mj-ruleset') || 'mj-crew');
  const savedBase = localStorage.getItem(BASE_POINTS_KEY);
  setBasePoints(savedBase !== null ? Number(savedBase) : defaultBasePoints());
  buildPalette();
  buildMeldSlots();
  bindEvents();
  updatePaletteUI();
  updateSelectionHint();
  updateMeldDropTargets();
  restoreDraft();
}

// ── Hand in Progress ──────────────────────────────────────────────────────────
// Saved on the device after every change, so closing the app, iOS dropping it
// or an update reloading the page does not lose a half-entered hand. Clear
// empties it. Stored in loadHand's own shape, so restoring is one loadHand call.

const DRAFT_KEY = 'mj-hand-draft';

function saveDraft() {
  const empty = state.melds.every(m => m.tiles.length === 0) &&
                !state.wildTileId && state.selectedFlowers.size === 0;
  const slot = (i) => ({
    tiles: state.melds[i].tiles,
    concealed: state.melds[i].concealed,
    subs: Object.fromEntries(Object.entries(state.wildcardSubs)
      .filter(([key]) => key.startsWith(`${i}-`))
      .map(([key, sub]) => [key.split('-')[1], sub])),
  });
  const { wonFrom, dealerRole, dealerStreak, winType, instantWin, flowerSpecial, niGu } = state.conditions;
  try {
    if (empty) { localStorage.removeItem(DRAFT_KEY); return; }
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      wildTileId: state.wildTileId,
      melds: [0, 1, 2, 3, 4].map(slot),
      pair: slot(5),
      winningTile: state.winningTile,
      flowers: [...state.selectedFlowers],
      conditions: { wonFrom, dealerRole, dealerStreak, winType, instantWin, flowerSpecial, niGu },
    }));
  } catch (e) {
    // Storage full or blocked (some private modes): the app still works, just unsaved
  }
}

function restoreDraft() {
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch (e) { /* unreadable: start empty */ }
  if (!draft || !Array.isArray(draft.melds)) return;
  try {
    loadHand(draft);
  } catch (e) {
    clearAll();  // a draft from an older build that no longer loads
  }
}

// ── Setup screen: wall helper ─────────────────────────────────────────────────

const WALL_STACKS = 18;
// Dice count in turn order with the dealer as 1, so (total - 1) % 4 picks the wall.
// Play goes counterclockwise, so the next player (下家) sits on the dealer's right.
// Positions are relative to the dealer because the deal moves round the table.
const WALL_OWNERS = [
  { pos: 'bottom', zh: '莊家', name: "the dealer's own wall",      where: 'in front of the dealer' },
  { pos: 'right',  zh: '下家', name: "the next player's wall",     where: "on the dealer's right" },
  { pos: 'top',    zh: '對家', name: 'the wall across',             where: 'across from the dealer' },
  { pos: 'left',   zh: '上家', name: "the previous player's wall", where: "on the dealer's left" },
];

function clampDice(n) {
  return Math.max(3, Math.min(18, Math.round(Number(n)) || 3));
}

function renderWallHelper() {
  const input = document.getElementById('dice-total');
  const total = clampDice(input.value);
  input.value = total;
  const owner = WALL_OWNERS[(total - 1) % 4];
  const breakAt = WALL_STACKS - total;  // stacks left of the break

  // The wall left to right as its owner sees it; the rightmost `total` stacks are the tail
  let strip = '';
  for (let i = 0; i < WALL_STACKS; i++) {
    if (i === breakAt) strip += '<div class="wall-break"></div>';
    let cls = 'wall-stack';
    let label = '';
    if (i >= breakAt) { cls += ' tail'; label = WALL_STACKS - i; }
    else if (i >= breakAt - 2) cls += ' deal';
    strip += `<div class="${cls}">${label}</div>`;
  }

  const seat = (pos, zh) => `<div class="seat seat-${pos}${pos === owner.pos ? ' hit' : ''}">${zh}</div>`;
  const dealNote =
    breakAt >= 2 ? 'The dealer takes the 2 gold stacks just left of the break, and the deal carries on to the left.'
    : breakAt === 1 ? 'The dealer takes the last stack on this wall and the first stack of the next wall clockwise.'
    : 'The whole wall is the tail. The dealer starts at the right end of the next wall clockwise.';

  document.getElementById('wall-helper-out').innerHTML = `
    <div class="wall-helper-result">
      <div class="seat-map mini" aria-hidden="true">
        ${seat('top', '對')}${seat('left', '上')}${seat('right', '下')}${seat('bottom', '莊')}
      </div>
      <div class="wall-helper-text">
        <div class="wall-helper-big">Break ${owner.name}</div>
        ${owner.zh}, ${owner.where}. Count ${total} stacks in from its right end.
      </div>
    </div>
    <div class="wall-strip-labels"><span>left end</span><span>count from the right end</span></div>
    <div class="wall-strip" role="img" aria-label="${breakAt} stacks left of the break, ${total} in the tail">${strip}</div>
    <div class="wall-legend">
      <span><span class="key deal"></span>dealer's first stacks</span>
      <span><span class="key brk"></span>break</span>
      <span><span class="key tail"></span>tail 牌尾</span>
    </div>
    <p class="wall-note">${dealNote}</p>`;
}

// ── Screen Navigation ─────────────────────────────────────────────────────────

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo(0, 0);
}

// ── Palette ───────────────────────────────────────────────────────────────────

function buildPalette() {
  renderPaletteGroup('palette-bamboo', BAMBOO_TILES);
  renderPaletteGroup('palette-man',    MAN_TILES);
  renderPaletteGroup('palette-pin',    PIN_TILES);
  renderPaletteGroup('palette-honor',  HONOR_TILES);
  renderFlowerPalette();
}

function renderPaletteGroup(containerId, tiles) {
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  for (const tile of tiles) {
    el.appendChild(makePaletteBtn(tile));
  }
}

function makePaletteBtn(tile) {
  const btn = document.createElement('button');
  btn.className = `tile-btn suit-${tile.suit}`;
  btn.dataset.id = tile.id;
  btn.innerHTML = `
    <span class="tile-face">${tile.face}</span>
    <span class="tile-count-badge" id="badge-${tile.id}"></span>
  `;
  btn.addEventListener('click', () => onPaletteTileClick(tile));
  return btn;
}

function renderFlowerPalette() {
  const el = document.getElementById('palette-flower');
  el.innerHTML = '';
  for (const tile of FLOWER_TILES) {
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-${tile.suit}`;
    btn.dataset.id = tile.id;
    btn.innerHTML = `<span class="tile-face">${tile.face}</span>`;
    btn.addEventListener('click', () => onFlowerClick(tile.id, btn));
    el.appendChild(btn);
  }
}

function onFlowerClick(id, btn) {
  if (state.selectedFlowers.has(id)) {
    state.selectedFlowers.delete(id);
    btn.classList.remove('selected-palette');
  } else {
    state.selectedFlowers.add(id);
    btn.classList.add('selected-palette');
  }
  state.conditions.flowerCount = state.selectedFlowers.size;
  updateFlowerBadge();
  syncFlowerSpecialRow();
  updateLiveScore();
}

// The flower specials need 6 or more flowers. Below that the row hides, and
// its choice goes back to None so a hidden control never scores.
function syncFlowerSpecialRow() {
  const show = state.selectedFlowers.size >= 6;
  if (!show) state.conditions.flowerSpecial = 'none';
  document.getElementById('cond-flower-special').value = state.conditions.flowerSpecial;
  document.getElementById('flower-special-row').style.display = show ? '' : 'none';
}

function updateFlowerBadge() {
  const badge = document.getElementById('flower-count-badge');
  const n = state.selectedFlowers.size;
  if (n > 0) {
    badge.textContent = `${n} 花`;
    badge.style.display = '';
  } else {
    badge.style.display = 'none';
  }
}

function onPaletteTileClick(tile) {
  if (state.activeMeldIndex === null) return;
  let mi = state.activeMeldIndex;
  if (isSlotFull(mi)) return;

  const used = getUsedCounts();
  if ((used[tile.id] || 0) >= 4) return;

  // A different tile after a finished pung starts the next meld
  if (!slotTakesTile(mi, tile.id)) {
    const next = state.melds.findIndex(m => m.tiles.length === 0);
    if (next === -1) return;
    mi = next;
    state.activeMeldIndex = next;
  }

  state.melds[mi].tiles.push(tile.id);

  // Deselect the meld once it's full (3-tile pungs stay active in case user wants to grow to kang)
  if (isSlotFull(mi)) state.activeMeldIndex = null;

  updateMeldType(mi);
  renderMeldSlot(mi);
  updatePaletteUI();
  updateSelectionHint();
  updateMeldDropTargets();
  updateWildcardCount();
  updateLiveScore();
}

function updatePaletteUI() {
  const used = getUsedCounts();
  const allTileIds = [...ALL_REGULAR_TILES].map(t => t.id);

  for (const id of allTileIds) {
    const btn = document.querySelector(`.tile-btn[data-id="${id}"]`);
    const badge = document.getElementById(`badge-${id}`);
    if (!btn) continue;

    const cnt = used[id] || 0;
    const remaining = 4 - cnt;
    btn.classList.toggle('depleted', remaining <= 0);
    if (badge) badge.textContent = cnt > 0 ? `×${remaining}` : '';
  }

  // Dim palette when no meld is active so the user knows to pick a slot first
  document.querySelector('.palette-section')
    .classList.toggle('no-active-meld', state.activeMeldIndex === null);

  // Update progress pill
  const total = getTotalTilesPlaced();
  document.getElementById('progress-label').textContent = `${total} / 17`;
}

function updateSelectionHint() {
  const hint = document.getElementById('selection-hint');
  if (state.activeMeldIndex !== null) {
    const label = state.activeMeldIndex === 5 ? 'pair' : `meld ${state.activeMeldIndex + 1}`;
    hint.textContent = `Filling ${label} — tap tiles below to add`;
    hint.classList.add('has-selection');
  } else {
    hint.textContent = 'Tap a meld slot above, then tap tiles below to fill it';
    hint.classList.remove('has-selection');
  }
}

function updateMeldDropTargets() {
  for (let i = 0; i < 6; i++) {
    const slot = document.querySelector(`.meld-slot[data-meld-index="${i}"]`);
    if (!slot) continue;
    slot.classList.toggle('active-meld', state.activeMeldIndex === i);
    slot.classList.toggle('slot-full', isSlotFull(i));
  }
}

// ── Meld Slots ────────────────────────────────────────────────────────────────

function buildMeldSlots() {
  const grid = document.getElementById('melds-grid');
  grid.innerHTML = '';

  for (let i = 0; i < 6; i++) {
    const isPair = i === 5;
    const slot = document.createElement('div');
    slot.className = 'meld-slot';
    slot.dataset.meldIndex = i;

    slot.innerHTML = `
      <div class="meld-header">
        <span class="meld-title">${isPair ? 'Pair 對' : `Meld ${i + 1}`}</span>
        <div class="meld-controls">
          ${isPair ? '' : `<span class="meld-type-badge" data-meld="${i}"></span>`}
          ${isPair ? '' : `<button class="concealed-toggle is-concealed" data-meld="${i}">🙈</button>`}
        </div>
      </div>
      <div class="meld-tiles" data-meld="${i}">
        <span class="meld-empty-hint">${isPair ? 'tap 2 tiles' : 'tap tiles to place'}</span>
      </div>
    `;

    // Click the slot body to place a tile
    slot.addEventListener('click', (e) => {
      // Don't trigger if clicking controls
      if (e.target.closest('.meld-controls')) return;
      onMeldSlotClick(i);
    });

    // The pair has no toggle: 門清 and the 暗刻 rules read only melds 1 to 5
    slot.querySelector('.concealed-toggle')?.addEventListener('click', (e) => {
      e.stopPropagation();
      state.melds[i].concealed = !state.melds[i].concealed;
      e.target.textContent = state.melds[i].concealed ? '🙈' : '👁';
      e.target.classList.toggle('is-concealed', state.melds[i].concealed);
      updateLiveScore();
    });

    grid.appendChild(slot);
  }
}

function onMeldSlotClick(meldIndex) {
  // Toggle off if tapping the already-active slot
  if (state.activeMeldIndex === meldIndex) {
    state.activeMeldIndex = null;
  } else {
    if (isSlotFull(meldIndex)) return;
    state.activeMeldIndex = meldIndex;
  }
  updatePaletteUI();
  updateSelectionHint();
  updateMeldDropTargets();
}

function renderMeldSlot(meldIndex) {
  const meld = state.melds[meldIndex];
  const tilesEl = document.querySelector(`.meld-tiles[data-meld="${meldIndex}"]`);
  if (!tilesEl) return;
  tilesEl.innerHTML = '';

  if (meld.tiles.length === 0) {
    const hint = document.createElement('span');
    hint.className = 'meld-empty-hint';
    hint.textContent = meldIndex === 5 ? 'tap 2 tiles' : 'tap tiles to place';
    tilesEl.appendChild(hint);
    return;
  }

  for (let i = 0; i < meld.tiles.length; i++) {
    const tileId = meld.tiles[i];
    const key = `${meldIndex}-${i}`;
    const isWinning = state.winningTile === key;
    // A stand-in 白 auto-resolves to the wild tile; wild tile can stand for itself or a sub
    const isZ7     = tileId === 'z7' && baiStandsIn();
    const isWildTile = !!state.wildTileId && tileId === state.wildTileId;
    const isWild   = isZ7 || isWildTile;

    let displayTile, wildSub = null;
    if (isZ7) {
      displayTile = TILE_BY_ID[state.wildTileId];
    } else if (isWildTile) {
      wildSub = state.wildcardSubs[key] || null;
      displayTile = wildSub ? TILE_BY_ID[wildSub] : TILE_BY_ID[tileId];
    } else {
      displayTile = TILE_BY_ID[tileId];
    }

    const chip = document.createElement('div');
    chip.className = `tile-chip suit-${displayTile.suit}${isWinning ? ' is-winning' : ''}${isWild ? ' is-wild' : ''}`;
    chip.innerHTML = `
      <span class="chip-face">${displayTile.face}</span>
      <span class="chip-label">${displayTile.label}</span>
      ${isWinning ? '<span class="win-star">★</span>' : ''}
      ${isZ7 ? '<span class="wild-badge">白</span>' : ''}
      ${isWildTile && wildSub ? '<span class="wild-badge">寶</span>' : ''}
    `;

    // Tap chip to mark/unmark as winning tile
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      state.winningTile = (state.winningTile === key) ? null : key;
      for (let mi = 0; mi < 6; mi++) renderMeldSlot(mi);
      updateLiveScore();
    });

    const rm = document.createElement('button');
    rm.className = 'chip-remove';
    rm.textContent = '×';
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      removeTileAt(meldIndex, i);
      updateMeldType(meldIndex);
      renderMeldSlot(meldIndex);
      updatePaletteUI();
      updateMeldDropTargets();
      updateWildcardCount();
      updateLiveScore();
    });
    chip.appendChild(rm);
    tilesEl.appendChild(chip);
  }

  // Wild tile substitution buttons — rendered below chips, outside tap targets
  if (state.wildTileId) {
    const wildRow = document.createElement('div');
    wildRow.className = 'wild-sub-row';
    let hasWilds = false;
    for (let i = 0; i < meld.tiles.length; i++) {
      if (meld.tiles[i] !== state.wildTileId) continue;
      hasWilds = true;
      const key = `${meldIndex}-${i}`;
      const sub = state.wildcardSubs[key];
      const subTile = sub ? TILE_BY_ID[sub] : null;
      const btn = document.createElement('button');
      btn.className = `wild-sub-btn${sub ? ' has-sub' : ''}`;
      btn.textContent = !subTile ? '寶?' : sub === state.wildTileId ? '寶歸位' : `寶→${subTile.label}`;
      btn.addEventListener('click', (e) => { e.stopPropagation(); openWildPicker(key); });
      wildRow.appendChild(btn);
    }
    if (hasWilds) tilesEl.appendChild(wildRow);
  }
}

// ── Calculate & Results ───────────────────────────────────────────────────────

// The dealer fan that only the dealer pays on a non-dealer self-draw, e.g. "庄家 +1, 連一拉一 +2"
function dealerExtraText(rows, withIds = false) {
  return rows
    .filter(r => r.dealerOnly && r.fanEarned > 0)
    .map(r => `${r.chinese}${withIds ? ' ' + r.id : ''} +${r.fanEarned}`)
    .join(', ');
}

function calculateAndShow() {
  // Require winning tile
  if (!winningTileExists()) {
    alert('Tap a tile in your hand to mark the winning tile (★).');
    return;
  }
  const { errors } = checkHand();
  if (errors.length) {
    alert(errors.join('\n'));
    return;
  }

  const { total, dealerPays, rows } = calculateScore(buildLiveHand(), state.rules);

  // Total. A non-dealer self-draw splits it: the other two pay the plain total, and
  // the dealer pays it plus the dealer fan. That extra lives up here, not in the breakdown.
  document.getElementById('total-fan').textContent = total;
  document.getElementById('total-fan-label').textContent =
    dealerPays === null ? 'Total Fan 番' : 'Each non-dealer pays 番';
  const dealerPaysEl = document.getElementById('dealer-pays');
  dealerPaysEl.innerHTML = dealerPays === null ? '' :
    `Dealer 庄家 pays ${dealerPays}<span class="dealer-pays-why">${dealerExtraText(rows)}</span>`;
  dealerPaysEl.style.display = dealerPays === null ? 'none' : '';

  // Hand preview
  renderResultsPreview();

  // Breakdown table
  const tbody = document.getElementById('results-tbody');
  tbody.innerHTML = '';
  const showZero = document.getElementById('show-zero-rules').checked;
  for (const row of rows) {
    if (row.dealerOnly) continue;  // shown in the header as the dealer's extra
    const tr = document.createElement('tr');
    if (row.fanEarned === 0) tr.classList.add('zero-row', ...(showZero ? ['show'] : []));
    tr.innerHTML = `
      <td class="category-cell">${row.category}</td>
      <td>
        <div class="rule-name-zh">${row.chinese}</div>
        <div class="rule-name-en">${row.description_en}</div>
      </td>
      <td class="fan-value${row.fanEarned === 0 ? ' zero' : ''}">${row.fanEarned}</td>
    `;
    tbody.appendChild(tr);
  }

  showScreen('screen-results');
}

// ── Dev Presets ───────────────────────────────────────────────────────────────

const PRESETS = [
  {
    label: '清一色 All-bamboo',
    melds: [
      { tiles: ['b1','b2','b3'], concealed: true  },
      { tiles: ['b4','b5','b6'], concealed: true  },
      { tiles: ['b7','b8','b9'], concealed: true  },
      { tiles: ['b1','b1','b1'], concealed: true  },
      { tiles: ['b7','b7','b7'], concealed: true  },
      { tiles: ['b4','b4'],      concealed: true  },
    ],
    winningTile: '2-2',   // b9 in meld 3
    wonFrom: 'self',
    flowers: [],
  },
  {
    label: '大三元 Three dragons',
    melds: [
      { tiles: ['z5','z5','z5'], concealed: true  },   // 中
      { tiles: ['z6','z6','z6'], concealed: false },   // 發
      { tiles: ['z7','z7','z7'], concealed: false },   // 白
      { tiles: ['z1','z1','z1'], concealed: false },   // 東
      { tiles: ['z2','z2','z2'], concealed: true  },   // 南
      { tiles: ['z3','z3'],      concealed: true  },   // 西 pair
    ],
    winningTile: '0-2',   // last 中 in meld 1
    wonFrom: 'self',
    flowers: [],
  },
  {
    label: '一條龍 Full run',
    melds: [
      { tiles: ['m1','m2','m3'], concealed: true },
      { tiles: ['m4','m5','m6'], concealed: true },
      { tiles: ['m7','m8','m9'], concealed: true },
      { tiles: ['b1','b2','b3'], concealed: true },
      { tiles: ['b7','b8','b9'], concealed: true },
      { tiles: ['m5','m5'],      concealed: true },
    ],
    winningTile: '5-1',   // second m5 in pair
    wonFrom: 'self',
    flowers: [],
  },
  {
    label: '基本 Basic win (~3 fan)',
    melds: [
      { tiles: ['m2','m3','m4'], concealed: false },
      { tiles: ['p6','p7','p8'], concealed: false },
      { tiles: ['z1','z1','z1'], concealed: false },   // 東 exposed pung
      { tiles: ['m6','m7','m8'], concealed: true  },
      { tiles: ['p2','p3','p4'], concealed: true  },
      { tiles: ['b5','b5'],      concealed: true  },   // pair of 5 → pair_258
    ],
    winningTile: '5-1',   // second b5 in pair
    wonFrom: 'other',
    flowers: [],
  },
  {
    label: '小平 Xiao Ping + flower (~9 fan)',
    melds: [
      { tiles: ['m2','m3','m4'], concealed: true },
      { tiles: ['p5','p6','p7'], concealed: true },
      { tiles: ['b3','b4','b5'], concealed: true },
      { tiles: ['m6','m7','m8'], concealed: true },
      { tiles: ['p2','p3','p4'], concealed: true },
      { tiles: ['m5','m5'],      concealed: true },   // pair of 5 → pair_258
    ],
    winningTile: '5-1',   // second m5 in pair
    wonFrom: 'self',
    flowers: ['f1'],
  },
];

let _presetIndex = 0;

function loadPreset() {
  const preset = PRESETS[_presetIndex % PRESETS.length];
  _presetIndex++;
  loadHand({
    melds: preset.melds.slice(0, 5),
    pair: preset.melds[5],
    winningTile: preset.winningTile,
    flowers: preset.flowers,
    conditions: { wonFrom: preset.wonFrom },
  });
}

// A new hand starts from these. Base points 底 are left alone: they are the
// device's setting, kept across hands.
const HAND_CONDITION_DEFAULTS = {
  wonFrom: 'other', dealerRole: 'other', dealerStreak: 0,
  winType: 'normal', instantWin: 'none', flowerSpecial: 'none', niGu: false,
};

// Replace the whole hand: used by Clear, 🎲 Sample, 📋 Paste and the saved draft.
// hand: { wildTileId, melds: [{ tiles, concealed, subs }] (up to 5), pair,
//         winningTile ('meld-tile'), flowers, conditions (only the keys to set) }
// subs maps a tile's position in its meld to what that wild plays as. Anything
// the hand leaves out goes back to its default, never to what the last hand had.
function loadHand(hand) {
  state.activeMeldIndex = null;
  state.wildTileId = hand.wildTileId || null;
  state.wildcardSubs = {};
  state.winningTile = hand.winningTile || null;
  state.selectedFlowers = new Set(hand.flowers || []);
  state.conditions.flowerCount = state.selectedFlowers.size;
  Object.assign(state.conditions, HAND_CONDITION_DEFAULTS, hand.conditions || {});

  state.melds = [0, 1, 2, 3, 4, 5].map(i => {
    const src = i < 5 ? hand.melds?.[i] : hand.pair;
    for (const [ti, sub] of Object.entries(src?.subs || {})) state.wildcardSubs[`${i}-${ti}`] = sub;
    return {
      tiles: src ? [...src.tiles] : [],
      type: i === 5 ? 'pair' : 'sequence',  // set from the tiles by updateMeldType below
      concealed: src ? src.concealed !== false : true,
    };
  });

  buildMeldSlots();
  for (let i = 0; i < 6; i++) {
    updateMeldType(i);
    renderMeldSlot(i);
    const toggle = document.querySelector(`.concealed-toggle[data-meld="${i}"]`);
    if (toggle) {
      toggle.textContent = state.melds[i].concealed ? '🙈' : '👁';
      toggle.classList.toggle('is-concealed', state.melds[i].concealed);
    }
  }

  const c = state.conditions;
  document.getElementById('self-draw-btn').classList.toggle('active', c.wonFrom === 'self');
  document.getElementById('cond-dealer-streak').value = c.dealerStreak;
  renderDealerUI();
  document.getElementById('cond-win-type').value = c.winType;
  document.getElementById('cond-instant').value = c.instantWin;
  document.getElementById('cond-flower-special').value = c.flowerSpecial;
  document.getElementById('cond-ni-gu').checked = c.niGu;
  renderWildTileBtn();
  updateWildcardCount();

  renderFlowerPalette();
  state.selectedFlowers.forEach(fid => {
    const btn = document.querySelector(`#palette-flower .tile-btn[data-id="${fid}"]`);
    if (btn) btn.classList.add('selected-palette');
  });
  updateFlowerBadge();
  syncFlowerSpecialRow();

  updatePaletteUI();
  updateSelectionHint();
  updateMeldDropTargets();
  updateLiveScore();
}

// ── Paste a Hand ──────────────────────────────────────────────────────────────
// The reverse of ⧉ Copy text: paste a hand written as text and load it.
// The text format is described at the top of js/hand-text.js. A pasted hand
// replaces the whole hand; loadHand resets whatever the text leaves out.

function selectValues(id) {
  return [...document.getElementById(id).options].map(o => o.value);
}

function openPasteSheet() {
  document.getElementById('paste-errors').style.display = 'none';
  document.getElementById('paste-sheet').style.display = '';
  document.getElementById('paste-text').focus();
}

function closePasteSheet() {
  document.getElementById('paste-sheet').style.display = 'none';
}

function loadPastedHand() {
  const text = document.getElementById('paste-text').value;
  const { errors, hand } = parseHandText(text, {
    winTypes: selectValues('cond-win-type'),
    instantWins: selectValues('cond-instant'),
    flowerSpecials: selectValues('cond-flower-special'),
  });
  if (!errors.length && !hand.melds.length && !hand.pair) {
    errors.push('No tiles found. Paste text like the example, one meld per line.');
  }

  const list = document.getElementById('paste-errors');
  if (errors.length) {
    list.innerHTML = '';
    for (const e of errors) {
      const li = document.createElement('li');
      li.textContent = e;
      list.appendChild(li);
    }
    list.style.display = '';
    return;
  }

  loadHand(hand);
  document.getElementById('paste-text').value = '';
  closePasteSheet();
}

function renderResultsPreview() {
  const container = document.getElementById('results-hand-tiles');
  container.innerHTML = '';

  const [wtMeldIdx, wtTileIdx] = state.winningTile
    ? state.winningTile.split('-').map(Number)
    : [null, null];

  function makeChip(tileId, isWinning = false, key = null) {
    const isZ7      = tileId === 'z7' && baiStandsIn();
    const isWildTile = !!state.wildTileId && tileId === state.wildTileId;
    const isWild    = isZ7 || isWildTile;

    let tile, wildSub = null;
    if (isZ7) {
      tile = TILE_BY_ID[state.wildTileId];
    } else if (isWildTile) {
      wildSub = key ? (state.wildcardSubs[key] || null) : null;
      tile = wildSub ? TILE_BY_ID[wildSub] : TILE_BY_ID[tileId];
    } else {
      tile = TILE_BY_ID[tileId] || FLOWER_TILES.find(t => t.id === tileId);
    }
    if (!tile) return null;

    const chip = document.createElement('div');
    chip.className = `tile-chip suit-${tile.suit}${isWinning ? ' is-winning' : ''}${isWild ? ' is-wild' : ''}`;
    chip.innerHTML = `
      <span class="chip-face">${tile.face}</span>
      ${isWinning ? '<span class="win-star">★</span>' : ''}
      ${isZ7 ? '<span class="wild-badge">白</span>' : ''}
      ${isWildTile && wildSub ? '<span class="wild-badge">寶</span>' : ''}
    `;
    return chip;
  }

  function makeSection(labelText, meldEntries, extraClass = '') {
    if (meldEntries.length === 0) return null;
    const section = document.createElement('div');
    section.className = `preview-section${extraClass ? ' ' + extraClass : ''}`;
    const lbl = document.createElement('div');
    lbl.className = 'preview-section-label';
    lbl.textContent = labelText;
    section.appendChild(lbl);
    const row = document.createElement('div');
    row.className = 'preview-melds-row';
    for (const { meldIndex, meld } of meldEntries) {
      const group = document.createElement('div');
      group.className = 'preview-meld-group';
      for (let ti = 0; ti < meld.tiles.length; ti++) {
        const isWinning = meldIndex === wtMeldIdx && ti === wtTileIdx;
        const chip = makeChip(meld.tiles[ti], isWinning, `${meldIndex}-${ti}`);
        if (chip) group.appendChild(chip);
      }
      row.appendChild(group);
    }
    section.appendChild(row);
    return section;
  }

  // Separate exposed and concealed melds (indices 0–4)
  const exposedMelds = [];
  const concealedMelds = [];
  for (let i = 0; i < 5; i++) {
    const meld = state.melds[i];
    if (meld.tiles.length === 0) continue;
    (meld.concealed ? concealedMelds : exposedMelds).push({ meldIndex: i, meld });
  }
  // Pair always in concealed section
  if (state.melds[5].tiles.length > 0) {
    concealedMelds.push({ meldIndex: 5, meld: state.melds[5] });
  }

  const expSec = makeSection('明 Exposed', exposedMelds);
  const conSec = makeSection('暗 Concealed', concealedMelds);
  if (expSec) container.appendChild(expSec);
  if (conSec) container.appendChild(conSec);

  // Flowers section
  if (state.selectedFlowers.size > 0) {
    const section = document.createElement('div');
    section.className = 'preview-section';
    const lbl = document.createElement('div');
    lbl.className = 'preview-section-label';
    lbl.textContent = `花 Flowers (${state.selectedFlowers.size})`;
    section.appendChild(lbl);
    const row = document.createElement('div');
    row.className = 'preview-melds-row';
    for (const fid of state.selectedFlowers) {
      const chip = makeChip(fid);
      if (chip) row.appendChild(chip);
    }
    section.appendChild(row);
    container.appendChild(section);
  }
}

// Clear and Start Over: an empty hand, every condition back to its default
// (Special Wins included), and only the device's base points 底 kept.
function clearAll() {
  loadHand({});
}

// ── Copy as Text ──────────────────────────────────────────────────────────────
// A plain-text dump of the hand and its score, so a scoring question can be
// pasted into a chat instead of sent as a screenshot. Uses the tile ids the
// engine uses (b/m/p/z), so the hand can be replayed exactly.

function handToText() {
  const c = state.conditions;
  const [wtMi, wtTi] = state.winningTile ? state.winningTile.split('-').map(Number) : [];
  const resolvedName = (id) => `${id} ${tileName(id)}`;

  // Tiles that play as something else: a wild, or 白 standing in for the wild's face
  const isWild = (id) => !!state.wildTileId && (id === state.wildTileId || (id === 'z7' && baiStandsIn()));

  const typeLabel = { sequence: '順', pung: '刻', kang: '槓' };
  const lines = [`MJ Scorer ${APP_VERSION} · ${RULESET_LABELS[state.ruleSet] || state.ruleSet}`];
  lines.push(`wild: ${state.wildTileId ? resolvedName(state.wildTileId) : 'none'}`);

  for (let i = 0; i < 6; i++) {
    const m = state.melds[i];
    if (m.tiles.length === 0) continue;
    const resolved = resolveWilds(m.tiles, i);
    const tiles = m.tiles.map((id, ti) =>
      (i === wtMi && ti === wtTi ? '*' : '') + (isWild(id) ? `${id}>${resolved[ti]}` : id)
    ).join(' ');
    const head = i === 5 ? 'pair     ' : `${i + 1} ${m.concealed ? '暗' : '明'} ${typeLabel[m.type] || '?'}  `;
    lines.push(`${head}${tiles}`);
  }

  const flowers = [...state.selectedFlowers];
  lines.push(`flowers: ${flowers.length ? flowers.map(resolvedName).join(', ') : 'none'}`);

  const extras = [`won: ${c.wonFrom === 'self' ? 'self-draw' : 'discard'}`];
  const dealerIs = c.dealerRole === 'other'
    ? (c.wonFrom === 'self' ? 'a payer' : 'not involved')
    : `the ${c.dealerRole}`;
  extras.push(`dealer: ${dealerIs}` + (dealerBonus(c) !== 'none' ? ` (streak ${c.dealerStreak})` : ''));
  if (c.winType !== 'normal') extras.push(`winType: ${c.winType}`);
  if (c.instantWin !== 'none') extras.push(`instant: ${c.instantWin}`);
  if (c.flowerSpecial !== 'none') extras.push(`flowerSpecial: ${c.flowerSpecial}`);
  if (c.niGu) extras.push('niGu');
  extras.push(`base: ${c.basePoints}`);  // for the record; Paste keeps the device's own 底
  lines.push(extras.join(' · '));

  const { total, dealerPays, rows } = calculateScore(buildLiveHand(), state.rules);
  lines.push(`total: ${total} fan` +
    (dealerPays === null ? '' : ` each, dealer pays ${dealerPays} (${dealerExtraText(rows, true)})`));
  for (const r of rows) {
    if (r.fanEarned > 0 && !r.dealerOnly) lines.push(`  ${r.chinese} ${r.id} ${r.fanEarned}`);
  }
  lines.push('key: *winning tile, a>b a played as b (a wild, or 白 in the wild\'s place), 暗 concealed, 明 exposed');
  return lines.join('\n');
}

async function copyHandText() {
  const text = handToText();
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (e) {
    // Older iOS / insecure context: fall back to a hidden textarea
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
  }
  const btn = document.getElementById('copy-text-btn');
  btn.textContent = ok ? '✓ Copied' : '✕ Copy failed';
  clearTimeout(copyHandText._t);
  copyHandText._t = setTimeout(() => { btn.textContent = '⧉ Copy text'; }, 2000);
}

// ── Dealer 庄家 ───────────────────────────────────────────────────────────────
// Taiwanese rule: the dealer's fan (庄家 + 連莊) goes on every payment the
// dealer is part of. See the dealerBonus notes at the top of scoring.js.

function dealerBonus(c) {
  if (c.dealerRole === 'winner') return 'all';
  if (c.wonFrom === 'self') return 'dealer_only';  // the dealer is one of the three payers
  return c.dealerRole === 'discarder' ? 'all' : 'none';
}

// A self-draw has no discarder, so that option hides and falls back to Other.
// The streak only matters when the dealer is in the payment.
function renderDealerUI() {
  const c = state.conditions;
  const selfDraw = c.wonFrom === 'self';
  if (selfDraw && c.dealerRole === 'discarder') c.dealerRole = 'other';
  document.querySelectorAll('#dealer-role-btns .won-from-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.role === c.dealerRole);
    if (btn.dataset.role === 'discarder') btn.style.display = selfDraw ? 'none' : '';
  });
  document.getElementById('streak-row').style.display = dealerBonus(c) === 'none' ? 'none' : '';
}

// ── Live Score Preview ────────────────────────────────────────────────────────

function buildLiveHand() {
  const c = state.conditions;
  const filledMelds = state.melds.slice(0, 5).filter(m => m.tiles.length > 0);
  const menQing    = filledMelds.length > 0 && filledMelds.every(m => m.concealed);
  const allExposed = filledMelds.length > 0 && filledMelds.every(m => !m.concealed);
  const allFrontType = allExposed
    ? (c.wonFrom === 'self' ? 'ban_qiu' : 'quan_qiu') : 'none';
  return {
    melds: state.melds.slice(0, 5).map((m, i) => ({
      tiles: resolveWilds([...m.tiles], i), type: m.type, concealed: m.concealed,
      wild: wildSubFlags(m.tiles, i)
    })),
    pair: resolveWilds([...state.melds[5].tiles], 5),
    pairWild: wildSubFlags(state.melds[5].tiles, 5),
    flowers: [],
    conditions: { ...c, menQing, allFrontType, dealerBonus: dealerBonus(c), hasWildTile: !!state.wildTileId, moBao: detectMoBao(), baoGuiWei: detectBaoGuiWei(), waitType: detectWaitType() }
  };
}

// Every change to the hand ends with this call, so it also saves the draft.
function updateLiveScore() {
  saveDraft();
  const bar = document.getElementById('live-score-bar');
  if (!bar) return;
  // Only a complete, legal hand gets a score. A half-entered one would show
  // rules such as 清一色 that the finished hand may not have.
  if (checkHand().errors.length) { bar.style.display = 'none'; return; }
  try {
    const { total, dealerPays, rows } = calculateScore(buildLiveHand(), state.rules);
    const active = rows.filter(r => r.fanEarned > 0);
    if (active.length === 0) { bar.style.display = 'none'; return; }
    document.getElementById('live-fan-count').textContent = total;
    document.getElementById('live-dealer-pays').textContent =
      dealerPays === null ? '' : ` · dealer pays ${dealerPays}`;
    const chips = document.getElementById('live-score-chips');
    chips.innerHTML = '';
    for (const r of active) {
      if (r.dealerOnly) continue;  // already in the dealer amount
      const chip = document.createElement('span');
      chip.className = 'live-chip';
      chip.textContent = `${r.chinese} · ${r.pinyin} ${r.fanEarned}`;
      chips.appendChild(chip);
    }
    bar.style.display = '';
  } catch(e) {
    bar.style.display = 'none';
  }
}

// ── Event Bindings ────────────────────────────────────────────────────────────

function bindEvents() {
  document.getElementById('calc-btn').addEventListener('click', calculateAndShow);
  document.getElementById('clear-btn').addEventListener('click', clearAll);
  document.getElementById('sample-btn').addEventListener('click', loadPreset);

  // Paste a hand as text
  document.getElementById('paste-btn').addEventListener('click', openPasteSheet);
  document.getElementById('paste-cancel-btn').addEventListener('click', closePasteSheet);
  document.getElementById('paste-load-btn').addEventListener('click', loadPastedHand);
  document.getElementById('paste-sheet').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closePasteSheet();
  });
  document.getElementById('paste-text').addEventListener('input', (e) => {
    document.getElementById('paste-errors').style.display = 'none';
    // A URL-encoded paste (wild:%20p7%0A...) shows as plain hand text at once,
    // so it reads right before Load hand rather than looking broken
    const box = e.target;
    const decoded = decodeEncodedHandText(box.value);
    if (decoded !== box.value) box.value = decoded;
  });

  document.querySelectorAll('.ruleset-btn').forEach(btn =>
    btn.addEventListener('click', () => switchRuleset(btn.dataset.set))
  );

  document.getElementById('view-rules-btn').addEventListener('click', () => {
    renderRulesScreen();
    showScreen('screen-rules');
  });
  document.getElementById('rules-back-btn').addEventListener('click', () => showScreen('screen-main'));

  // Setup screen and its wall helper
  document.getElementById('setup-btn').addEventListener('click', () => {
    renderWallHelper();
    showScreen('screen-setup');
  });
  document.getElementById('setup-back-btn').addEventListener('click', () => showScreen('screen-main'));
  const diceInput = document.getElementById('dice-total');
  const stepDice = (d) => { diceInput.value = clampDice(Number(diceInput.value) + d); renderWallHelper(); };
  document.getElementById('dice-dec').addEventListener('click', () => stepDice(-1));
  document.getElementById('dice-inc').addEventListener('click', () => stepDice(1));
  diceInput.addEventListener('change', renderWallHelper);
  diceInput.addEventListener('input', () => {
    const n = Number(diceInput.value);
    if (n >= 3 && n <= 18) renderWallHelper();
  });

  document.getElementById('wild-tile-btn').addEventListener('click', openWildTilePicker);

  // Wild picker: close on backdrop click
  document.getElementById('wild-picker').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeWildPicker();
  });

  // Results screen
  document.getElementById('back-btn').addEventListener('click', () => showScreen('screen-main'));
  document.getElementById('copy-text-btn').addEventListener('click', copyHandText);
  document.getElementById('restart-btn').addEventListener('click', () => {
    clearAll();
    showScreen('screen-main');
  });

  // Deselect active meld on backdrop tap
  document.getElementById('melds-grid').addEventListener('click', (e) => {
    if (e.target.id === 'melds-grid') {
      state.activeMeldIndex = null;
      updatePaletteUI();
      updateSelectionHint();
      updateMeldDropTargets();
    }
  });

  // Win conditions
  document.querySelectorAll('#dealer-role-btns .won-from-btn').forEach(btn =>
    btn.addEventListener('click', () => {
      state.conditions.dealerRole = btn.dataset.role;
      renderDealerUI();
      updateLiveScore();
    })
  );
  const streakInput = document.getElementById('cond-dealer-streak');
  const setStreak = (n) => {
    const clamped = Math.max(0, Math.min(20, n));
    state.conditions.dealerStreak = clamped;
    streakInput.value = clamped;
    updateLiveScore();
  };
  streakInput.addEventListener('input', (e) => setStreak(Number(e.target.value) || 0));
  document.getElementById('streak-dec').addEventListener('click', () => setStreak(state.conditions.dealerStreak - 1));
  document.getElementById('streak-inc').addEventListener('click', () => setStreak(state.conditions.dealerStreak + 1));
  const userSetBase = (n) => {
    setBasePoints(n);
    localStorage.setItem(BASE_POINTS_KEY, state.conditions.basePoints);
    updateLiveScore();
  };
  document.getElementById('base-points').addEventListener('input', (e) => userSetBase(e.target.value));
  document.getElementById('base-dec').addEventListener('click', () => userSetBase(state.conditions.basePoints - 1));
  document.getElementById('base-inc').addEventListener('click', () => userSetBase(state.conditions.basePoints + 1));
  document.getElementById('self-draw-btn').addEventListener('click', () => {
    const isSelf = state.conditions.wonFrom === 'self';
    state.conditions.wonFrom = isSelf ? 'other' : 'self';
    document.getElementById('self-draw-btn').classList.toggle('active', !isSelf);
    renderDealerUI();
    updateLiveScore();
  });
  document.getElementById('cond-win-type').addEventListener('change', (e) => {
    state.conditions.winType = e.target.value;
    updateLiveScore();
  });
  document.getElementById('cond-instant').addEventListener('change', (e) => {
    state.conditions.instantWin = e.target.value;
    updateLiveScore();
  });
  document.getElementById('cond-flower-special').addEventListener('change', (e) => {
    state.conditions.flowerSpecial = e.target.value;
    updateLiveScore();
  });
  document.getElementById('cond-ni-gu').addEventListener('change', (e) => {
    state.conditions.niGu = e.target.checked;
    updateLiveScore();
  });
  document.getElementById('show-zero-rules').addEventListener('change', (e) => {
    document.querySelectorAll('.zero-row').forEach(r =>
      r.classList.toggle('show', e.target.checked)
    );
  });
}

// ── Boot ──────────────────────────────────────────────────────────────────────
init();
