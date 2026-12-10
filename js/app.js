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
  wildcardSubs: {},           // 'meldIndex-tileIndex' → substitute tile id (the player's pick)
  autoSubs: {},               // the same, picked by the app ("Pick wilds for me")

  // Device options, kept in localStorage (see Options below)
  prefs: { autoWild: false, autoMelds: false },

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

// tests/index.html opens the app with ?test: nothing is read from or saved to
// the device (no draft, no options, the CSV's own 底), so results are the same
// on every machine.
const TEST_MODE = new URLSearchParams(location.search).has('test');

function readStore(key) {
  if (TEST_MODE) return null;
  try { return localStorage.getItem(key); } catch (e) { return null; }
}
function writeStore(key, value) {
  if (TEST_MODE) return;
  try {
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
  } catch (e) { /* storage full or blocked: the app still works, just unsaved */ }
}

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

function isNiGuMode() {
  return !!state.conditions.niGu;
}

function isPairSlot(meldIndex) {
  return isNiGuMode() ? meldIndex >= 1 : meldIndex === 5;
}

function slotLabel(meldIndex) {
  if (isNiGuMode()) return meldIndex === 0 ? 'Pung 刻' : `Pair ${meldIndex} 對`;
  return meldIndex === 5 ? 'Pair 對' : `Meld ${meldIndex + 1}`;
}

function makeEmptySlots(niGu) {
  if (niGu) {
    return [
      { tiles: [], type: 'pung', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
      { tiles: [], type: 'pair', concealed: true },
    ];
  }
  return [
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'sequence', concealed: true },
    { tiles: [], type: 'pair',     concealed: true },
  ];
}

// The standard layout as it was when 尼故尼故 was turned on. Turning it off again
// with the same tiles puts that layout back, exposed melds and all, instead of
// packing the tiles 3 to a meld with every meld concealed.
let _layoutBeforeNiGu = null;

// Repack placed tiles when switching between standard (5 melds + 1 pair) and 尼故尼故 (1 pung + 7 pairs)
function repackMeldsForMode(niGu) {
  const flat = [];
  for (let mi = 0; mi < state.melds.length; mi++) {
    state.melds[mi].tiles.forEach((id, ti) => {
      const key = `${mi}-${ti}`;
      flat.push({
        id,
        sub: state.wildcardSubs[key] || null,
        win: state.winningTile === key,
      });
    });
  }
  const flatKey = JSON.stringify(flat);
  const saved = _layoutBeforeNiGu;
  _layoutBeforeNiGu = niGu ? { flatKey, snap: snapshotHand() } : null;
  if (!niGu && saved && saved.flatKey === flatKey) {
    restoreHand(saved.snap);
    state.activeMeldIndex = null;
    return;
  }
  const caps = niGu ? [3, 2, 2, 2, 2, 2, 2, 2] : [3, 3, 3, 3, 3, 2];
  const slots = makeEmptySlots(niGu);
  const newSubs = {};
  let newWin = null;
  let idx = 0;
  for (let s = 0; s < slots.length && idx < flat.length; s++) {
    for (let k = 0; k < caps[s] && idx < flat.length; k++) {
      const item = flat[idx++];
      slots[s].tiles.push(item.id);
      if (item.sub) newSubs[`${s}-${k}`] = item.sub;
      if (item.win) newWin = `${s}-${k}`;
    }
  }
  state.melds = slots;
  state.wildcardSubs = newSubs;
  state.autoSubs = {};
  state.winningTile = newWin;
  state.activeMeldIndex = null;
}

function getTotalTilesPlaced() {
  // The 4th tile of a kang is an extra draw — doesn't count toward 17
  return state.melds.reduce((sum, m, i) => {
    const count = isPairSlot(i) ? m.tiles.length : Math.min(m.tiles.length, 3);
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
//   wild tile → the player's pick, else the app's pick, else itself
// useAuto false leaves out the app's picks (used while working them out).
function resolveWilds(tiles, meldIndex, useAuto = true) {
  return tiles.map((id, ti) => {
    if (id === 'z7' && baiStandsIn()) return state.wildTileId;
    if (state.wildTileId && id === state.wildTileId) {
      const key = `${meldIndex}-${ti}`;
      return state.wildcardSubs[key] || (useAuto && state.autoSubs[key]) || id;
    }
    return id;
  });
}

// What the wild at key plays as, if anything chose: the player's pick first
function wildSubAt(key) {
  return state.wildcardSubs[key] || state.autoSubs[key] || null;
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
  const shiftAll = (map) => {
    const out = {};
    for (const [key, sub] of Object.entries(map)) {
      const moved = shift(key);
      if (moved) out[moved] = sub;
    }
    return out;
  };
  state.wildcardSubs = shiftAll(state.wildcardSubs);
  state.autoSubs = shiftAll(state.autoSubs);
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
// no substitute set, or one whose 寶? picker (or the app's pick) is the wild's own face.
// A stand-in 白 doesn't count, for the same reason as in detectMoBao.
function detectBaoGuiWei() {
  if (!state.wildTileId) return false;
  for (let mi = 0; mi < state.melds.length; mi++) {
    const tiles = state.melds[mi].tiles;
    for (let ti = 0; ti < tiles.length; ti++) {
      if (tiles[ti] !== state.wildTileId) continue;
      const sub = wildSubAt(`${mi}-${ti}`);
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
let _pickerMeldIndex = null;
let _pickerShowAllTiles = false;
// The tiles when the player went Back from the results. If they change before
// the next Calculate, the ★ is asked for again; a condition change alone (自摸,
// dealer, win type) goes straight to the results.
let _tilesAtBack = null;

function tilesSignature() {
  return JSON.stringify([state.wildTileId, state.melds.map(m => m.tiles)]);
}

function syncScrollLock() {
  const open = [...document.querySelectorAll('.wild-picker-overlay')]
    .some(el => el.style.display !== 'none');
  document.body.classList.toggle('modal-open', open);
}

function showWildPickerOverlay() {
  document.getElementById('wild-picker').style.display = '';
  syncScrollLock();
}

// Render tile buttons grouped into 4 rows: Bamboo, Man, Pin, and Honors (Winds + Dragons)
function renderPickerSuitRows(grid, makeBtn) {
  grid.innerHTML = '';
  grid.classList.remove('combo-list', 'flower-grid', 'winning-grid');
  grid.classList.add('suit-rows');
  const groups = [
    { suit: 'b', label: '竹', tiles: BAMBOO_TILES },
    { suit: 'm', label: '萬', tiles: MAN_TILES },
    { suit: 'p', label: '餅', tiles: PIN_TILES },
    { suit: 'z', label: '字', tiles: HONOR_TILES },
  ];
  for (const g of groups) {
    const row = document.createElement('div');
    row.className = 'wild-picker-row';
    const pip = document.createElement('span');
    pip.className = `suit-pip suit-${g.suit}`;
    pip.textContent = g.label;
    row.appendChild(pip);
    const tilesWrap = document.createElement('div');
    tilesWrap.className = 'wild-picker-row-tiles';
    for (const tile of g.tiles) {
      const btn = makeBtn(tile);
      if (!btn) continue;
      btn.dataset.id = tile.id;
      tilesWrap.appendChild(btn);
    }
    row.appendChild(tilesWrap);
    grid.appendChild(row);
  }
}

// Open picker to set the game-level wild tile
function openWildTilePicker() {
  _wildPickerKey = null;
  _pickerMeldIndex = null;
  _pickerShowAllTiles = false;
  document.getElementById('wild-picker-preview').style.display = 'none';
  const grid = document.getElementById('wild-picker-grid');
  document.getElementById('wild-picker-title').textContent = 'Which tile is wild? (the flipped tile + 1)';
  renderPickerSuitRows(grid, (tile) => {
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-${tile.suit}${state.wildTileId === tile.id ? ' selected-palette' : ''}`;
    btn.innerHTML = `<span class="tile-face">${tile.face}</span>`;
    btn.addEventListener('click', () => {
      setWildTile(tile.id);
      closeWildPicker();
    });
    return btn;
  });
  setWildPickerActions([{
    label: 'No wild this game',
    active: !state.wildTileId,
    onClick: () => { setWildTile(null); closeWildPicker(); },
  }]);
  showWildPickerOverlay();
}

// Set of tile IDs that can validly be added next to meldIndex without exceeding 4-copy limits.
// Returns null when no filtering should apply (empty slot, or only wilds placed so far).
function getAllowedNextTiles(meldIndex) {
  const meld = state.melds[meldIndex];
  const wildId = state.wildTileId;
  const nonWilds = meld.tiles.filter(id => !wildId || id !== wildId);
  const wildCount = meld.tiles.length - nonWilds.length;
  if (nonWilds.length === 0) return null;

  const used = getUsedCounts();
  const isPair = isPairSlot(meldIndex);
  const niGu = isNiGuMode();
  const toEff = (id) => (id === 'z7' && baiStandsIn()) ? wildId : id;
  const toActual = (id) => (baiStandsIn() && id === wildId) ? 'z7' : id;

  const existingCounts = {};
  for (const id of nonWilds) existingCounts[id] = (existingCounts[id] || 0) + 1;
  const wildAvail = wildId ? Math.max(0, 4 - (used[wildId] || 0)) : 0;

  const allowed = new Set();

  const tryTarget = (targetActualTiles) => {
    const targetCounts = {};
    for (const id of targetActualTiles) targetCounts[id] = (targetCounts[id] || 0) + 1;
    for (const [id, cnt] of Object.entries(existingCounts)) {
      if ((targetCounts[id] || 0) < cnt) return;
    }
    const missing = [];
    for (const [id, cnt] of Object.entries(targetCounts)) {
      const need = cnt - (existingCounts[id] || 0);
      for (let k = 0; k < need; k++) missing.push(id);
    }
    const remainingToFill = missing.length - wildCount;
    if (remainingToFill <= 0) return;

    const missingDistinct = [...new Set(missing)];
    let coverableReal = 0;
    const realAvail = {};
    for (const id of missingDistinct) {
      const need = missing.filter(x => x === id).length;
      const avail = Math.max(0, 4 - (used[id] || 0));
      realAvail[id] = avail;
      coverableReal += Math.min(need, avail);
    }
    if (coverableReal + wildAvail < remainingToFill) return;

    for (const id of missingDistinct) {
      if (realAvail[id] > 0) allowed.add(id);
    }
    if (wildId && wildAvail > 0) allowed.add(wildId);
  };

  if (isPair) {
    if (nonWilds.length === 1 && wildCount === 0) {
      tryTarget([nonWilds[0], nonWilds[0]]);
    }
    return allowed;
  }

  const effIds = nonWilds.map(toEff);
  const allSameEff = effIds.every(id => id === effIds[0]);

  // 3-tile straights (number suits only, standard mode only)
  if (!niGu && nonWilds.length <= 2 && meld.tiles.length < 3) {
    const effTiles = effIds.map(id => TILE_BY_ID[id]);
    const sameNumSuit = effTiles.every(t => t && t.suit !== 'z' && t.suit === effTiles[0].suit);
    const distinctVals = [...new Set(effTiles.map(t => t.value))].sort((a, b) => a - b);
    if (sameNumSuit && distinctVals.length === nonWilds.length) {
      const suit = effTiles[0].suit;
      const minV = distinctVals[0];
      const maxV = distinctVals[distinctVals.length - 1];
      for (let start = maxV - 2; start <= minV; start++) {
        if (start < 1 || start + 2 > 9) continue;
        tryTarget([
          toActual(`${suit}${start}`),
          toActual(`${suit}${start + 1}`),
          toActual(`${suit}${start + 2}`),
        ]);
      }
    }
  }

  // 3 of a kind (pung) & 4 of a kind (kang)
  if (allSameEff) {
    const a = nonWilds[0];
    if (meld.tiles.length < 3) tryTarget([a, a, a]);
    if (!niGu && meld.tiles.length < 4) tryTarget([a, a, a, a]);
  }

  return allowed;
}

function advanceOrClosePicker(fromMeldIndex) {
  const next = nextEmptySlot(fromMeldIndex);
  state.activeMeldIndex = next;
  updatePaletteUI();
  updateSelectionHint();
  updateMeldDropTargets();
  if (next !== null) {
    openMeldTilePicker(next);
  } else if (getTotalTilesPlaced() === 17 && state.selectedFlowers.size === 0) {
    openFlowerPicker();
  } else {
    closeWildPicker();
  }
}

function toggleFlowerById(id) {
  if (state.selectedFlowers.has(id)) {
    state.selectedFlowers.delete(id);
  } else {
    state.selectedFlowers.add(id);
  }
  state.conditions.flowerCount = state.selectedFlowers.size;
  const palBtn = document.querySelector(`#palette-flower .tile-btn[data-id="${id}"]`);
  if (palBtn) palBtn.classList.toggle('selected-palette', state.selectedFlowers.has(id));
  updateFlowerBadge();
  renderFlowerSlot();
  syncFlowerSpecialRow();
  updateLiveScore();
}

function openFlowerPicker() {
  _wildPickerKey = null;
  _pickerMeldIndex = null;
  _pickerShowAllTiles = false;
  const preview = document.getElementById('wild-picker-preview');
  preview.style.display = 'none';
  preview.classList.remove('is-large');
  document.getElementById('wild-picker-title').classList.remove('is-prominent');
  const n = state.selectedFlowers.size;
  document.getElementById('wild-picker-title').textContent = n > 0 ? `Flowers 花 (${n} selected)` : 'Flowers 花';

  const grid = document.getElementById('wild-picker-grid');
  grid.innerHTML = '';
  grid.classList.remove('combo-list', 'suit-rows', 'flower-grid', 'winning-grid');
  grid.classList.add('flower-grid');

  for (const tile of FLOWER_TILES) {
    const selected = state.selectedFlowers.has(tile.id);
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-f${selected ? ' selected-palette' : ''}`;
    btn.innerHTML = `<span class="tile-face">${tile.face}</span>`;
    btn.addEventListener('click', () => {
      toggleFlowerById(tile.id);
      openFlowerPicker();
    });
    grid.appendChild(btn);
  }

  setWildPickerActions([
    {
      label: 'No flowers',
      active: n === 0,
      onClick: () => {
        for (const fid of [...state.selectedFlowers]) toggleFlowerById(fid);
        closeWildPicker();
      },
    },
    {
      label: 'Done',
      active: n > 0,
      onClick: closeWildPicker,
    },
  ]);
  showWildPickerOverlay();
}

// Prompt the user to choose whether a completed meld (1–5) is concealed or exposed
function openConcealedPicker(meldIndex) {
  _wildPickerKey = null;
  _pickerMeldIndex = null;
  _pickerShowAllTiles = false;
  const meld = state.melds[meldIndex];

  document.getElementById('wild-picker-title').textContent = `Meld ${meldIndex + 1} — Concealed or Exposed?`;

  const preview = document.getElementById('wild-picker-preview');
  preview.innerHTML = '';
  preview.classList.add('is-large');
  preview.style.display = '';
  for (let ti = 0; ti < meld.tiles.length; ti++) {
    const tileId = meld.tiles[ti];
    const key = `${meldIndex}-${ti}`;
    const isZ7 = tileId === 'z7' && baiStandsIn();
    const isWildTile = !!state.wildTileId && tileId === state.wildTileId;
    const wildSub = isWildTile ? wildSubAt(key) : null;
    const displayTile = isZ7 ? TILE_BY_ID[state.wildTileId]
      : (isWildTile && wildSub) ? TILE_BY_ID[wildSub]
      : TILE_BY_ID[tileId];
    const chip = document.createElement('div');
    chip.className = `tile-chip suit-${displayTile.suit}${isWildTile || isZ7 ? ' is-wild' : ''}`;
    chip.innerHTML = `
      <span class="chip-face">${displayTile.face}</span>
      <span class="chip-label">${displayTile.label}</span>
      ${isZ7 ? '<span class="wild-badge">白</span>' : ''}
      ${isWildTile ? '<span class="wild-badge">寶</span>' : ''}
    `;
    const rm = document.createElement('button');
    rm.className = 'chip-remove';
    rm.textContent = '×';
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      removeTileAt(meldIndex, ti);
      state.activeMeldIndex = meldIndex;
      updateMeldType(meldIndex);
      renderMeldSlot(meldIndex);
      updatePaletteUI();
      updateSelectionHint();
      updateMeldDropTargets();
      updateWildcardCount();
      updateLiveScore();
      openMeldTilePicker(meldIndex);
    });
    chip.appendChild(rm);
    preview.appendChild(chip);
  }

  const grid = document.getElementById('wild-picker-grid');
  grid.innerHTML = '';
  grid.classList.remove('combo-list', 'suit-rows', 'flower-grid', 'winning-grid');

  const row = document.createElement('div');
  row.className = 'concealed-choice-row';

  const setConcealed = (isConcealed) => {
    state.melds[meldIndex].concealed = isConcealed;
    const toggle = document.querySelector(`.concealed-toggle[data-meld="${meldIndex}"]`);
    if (toggle) {
      toggle.textContent = isConcealed ? '🙈' : '👁';
      toggle.classList.toggle('is-concealed', isConcealed);
    }
    updateLiveScore();
    advanceOrClosePicker(meldIndex);
  };

  const choices = [
    { concealed: true,  icon: '🙈', title: 'Concealed 暗', sub: 'In hand' },
    { concealed: false, icon: '👁', title: 'Exposed 明',   sub: 'Claimed / face up' },
  ];
  for (const c of choices) {
    const btn = document.createElement('button');
    btn.className = 'concealed-choice-btn';
    btn.innerHTML = `
      <span class="concealed-choice-icon">${c.icon}</span>
      <span class="concealed-choice-title">${c.title}</span>
      <span class="concealed-choice-sub">${c.sub}</span>
    `;
    btn.addEventListener('click', () => setConcealed(c.concealed));
    row.appendChild(btn);
  }
  grid.appendChild(row);

  setWildPickerActions([{
    label: '✕ Clear meld',
    active: false,
    onClick: () => {
      while (state.melds[meldIndex].tiles.length > 0) removeTileAt(meldIndex, 0);
      state.activeMeldIndex = meldIndex;
      updateMeldType(meldIndex);
      renderMeldSlot(meldIndex);
      updatePaletteUI();
      updateSelectionHint();
      updateMeldDropTargets();
      updateWildcardCount();
      updateLiveScore();
      openMeldTilePicker(meldIndex);
    },
  }]);
  showWildPickerOverlay();
}

// Open picker to add tiles directly into a meld or pair slot
function openMeldTilePicker(meldIndex) {
  _wildPickerKey = null;
  _pickerMeldIndex = meldIndex;
  _pickerShowAllTiles = false;
  renderMeldTilePicker();
  showWildPickerOverlay();
}

function renderMeldTilePicker() {
  if (_pickerMeldIndex === null) return;
  const mi = _pickerMeldIndex;
  const meld = state.melds[mi];
  const isPair = isPairSlot(mi);
  const label = slotLabel(mi);
  const count = meld.tiles.length;
  const allowedSet = count > 0 ? getAllowedNextTiles(mi) : null;
  const canFilter = allowedSet !== null && allowedSet.size > 0;
  const isFiltering = canFilter && !_pickerShowAllTiles;
  const isOpenPung = !isPair && !isNiGuMode() && count === 3 && maxForSlot(mi) === 4;

  const titleEl = document.getElementById('wild-picker-title');
  if (isPair) {
    titleEl.textContent = `${label} (${count} / 2)`;
  } else if (isOpenPung) {
    titleEl.textContent = `${label} (3 / 3 · tap 4th for 槓 or Keep 刻)`;
  } else {
    titleEl.textContent = `${label} (${count} / ${count === 4 ? 4 : 3})`;
  }

  const preview = document.getElementById('wild-picker-preview');
  preview.innerHTML = '';
  preview.classList.remove('is-large');
  preview.style.display = '';
  if (count === 0) {
    const hint = document.createElement('span');
    hint.className = 'meld-empty-hint';
    hint.textContent = isPair ? 'Tap 2 tiles below' : 'Tap tiles below to add';
    preview.appendChild(hint);
  } else {
    for (let ti = 0; ti < count; ti++) {
      const tileId = meld.tiles[ti];
      const key = `${mi}-${ti}`;
      const isZ7 = tileId === 'z7' && baiStandsIn();
      const isWildTile = !!state.wildTileId && tileId === state.wildTileId;
      const wildSub = isWildTile ? wildSubAt(key) : null;
      const displayTile = isZ7 ? TILE_BY_ID[state.wildTileId]
        : (isWildTile && wildSub) ? TILE_BY_ID[wildSub]
        : TILE_BY_ID[tileId];
      const chip = document.createElement('div');
      chip.className = `tile-chip suit-${displayTile.suit}${isWildTile || isZ7 ? ' is-wild' : ''}`;
      chip.innerHTML = `
        <span class="chip-face">${displayTile.face}</span>
        <span class="chip-label">${displayTile.label}</span>
        ${isZ7 ? '<span class="wild-badge">白</span>' : ''}
        ${isWildTile ? '<span class="wild-badge">寶</span>' : ''}
      `;
      const rm = document.createElement('button');
      rm.className = 'chip-remove';
      rm.textContent = '×';
      rm.addEventListener('click', (e) => {
        e.stopPropagation();
        removeTileAt(mi, ti);
        if (state.melds[mi].tiles.length === 0) _pickerShowAllTiles = false;
        updateMeldType(mi);
        renderMeldSlot(mi);
        updatePaletteUI();
        updateMeldDropTargets();
        updateWildcardCount();
        updateLiveScore();
        renderMeldTilePicker();
      });
      chip.appendChild(rm);
      preview.appendChild(chip);
    }
  }

  const used = getUsedCounts();
  const grid = document.getElementById('wild-picker-grid');

  renderPickerSuitRows(grid, (tile) => {
    const cnt = used[tile.id] || 0;
    const remaining = 4 - cnt;
    const isWild = !!state.wildTileId && tile.id === state.wildTileId;
    const disallowed = remaining <= 0 || (isFiltering && !allowedSet.has(tile.id));
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-${tile.suit}${isWild ? ' is-wild' : ''}${disallowed ? ' depleted' : ''}`;
    btn.disabled = disallowed;
    btn.innerHTML = `
      <span class="tile-face">${tile.face}</span>
      <span class="tile-count-badge">${cnt > 0 ? `×${remaining}` : ''}</span>
      ${isWild ? '<span class="wild-badge">寶</span>' : ''}
    `;
    if (!disallowed) {
      btn.addEventListener('click', () => {
        // A wild stays on 寶? here, as it does from the palette: Pick wilds for
        // me (or the player, with the 寶? button) says what it plays as
        state.melds[mi].tiles.push(tile.id);
        const newLen = state.melds[mi].tiles.length;
        updateMeldType(mi);
        renderMeldSlot(mi);
        updatePaletteUI();
        updateSelectionHint();
        updateMeldDropTargets();
        updateWildcardCount();
        updateLiveScore();

        // Check if this slot is finished
        if (isPair && newLen >= 2) {
          advanceOrClosePicker(mi);
        } else if (!isPair && isNiGuMode() && newLen >= 3) {
          advanceOrClosePicker(mi);
        } else if (!isPair && newLen >= 4) {
          openConcealedPicker(mi);
        } else if (!isPair && newLen === 3) {
          const nextAllowed = getAllowedNextTiles(mi);
          if (isSlotFull(mi) || (nextAllowed && nextAllowed.size === 0)) {
            openConcealedPicker(mi);
          } else {
            renderMeldTilePicker();
          }
        } else {
          renderMeldTilePicker();
        }
      });
    }
    return btn;
  });

  const actions = [];
  if (isOpenPung) {
    actions.push({
      label: 'Keep as 3 (刻) →',
      active: true,
      onClick: () => openConcealedPicker(mi),
    });
  }
  if (canFilter) {
    actions.push({
      label: _pickerShowAllTiles ? 'Valid only' : 'All tiles',
      active: false,
      onClick: () => { _pickerShowAllTiles = !_pickerShowAllTiles; renderMeldTilePicker(); },
    });
  }
  actions.push({
    label: 'Done',
    active: false,
    onClick: closeWildPicker,
  });
  setWildPickerActions(actions);
}

// Buttons under the picker grid: [{ label, active, onClick }]
function setWildPickerActions(actions) {
  const row = document.getElementById('wild-picker-actions');
  row.innerHTML = '';
  for (const a of actions) {
    const btn = document.createElement('button');
    btn.className = `wild-picker-action${a.active ? ' active' : ''}`;
    btn.textContent = a.label;
    btn.addEventListener('click', a.onClick);
    row.appendChild(btn);
  }
  row.style.display = actions.length ? '' : 'none';
}

// Open picker to set what a specific wildcard substitutes for
function openWildPicker(key) {
  _wildPickerKey = key;
  _pickerMeldIndex = null;
  _pickerShowAllTiles = false;
  document.getElementById('wild-picker-preview').style.display = 'none';
  const current = state.wildcardSubs[key];
  document.getElementById('wild-picker-title').textContent = '寶 stands for…';
  const grid = document.getElementById('wild-picker-grid');
  renderPickerSuitRows(grid, (tile) => {
    if (tile.id === 'z7' && baiStandsIn()) return null;  // a stand-in 白 is not a valid sub
    const btn = document.createElement('button');
    btn.className = `tile-btn suit-${tile.suit}${current === tile.id ? ' selected-palette' : ''}`;
    btn.innerHTML = `<span class="tile-face">${tile.face}</span>`;
    btn.addEventListener('click', () => {
      setWildSub(_wildPickerKey, tile.id);
      closeWildPicker();
    });
    return btn;
  });
  setWildPickerActions(state.prefs.autoWild ? [{
    label: 'Let the app pick',
    active: !current,
    onClick: () => { setWildSub(_wildPickerKey, null); closeWildPicker(); },
  }] : []);
  showWildPickerOverlay();
}

function closeWildPicker() {
  document.getElementById('wild-picker').style.display = 'none';
  const preview = document.getElementById('wild-picker-preview');
  preview.style.display = 'none';
  preview.classList.remove('is-large');
  document.getElementById('wild-picker-title').classList.remove('is-prominent');
  document.getElementById('wild-picker-grid').classList.remove('combo-list', 'suit-rows', 'flower-grid', 'winning-grid');
  _wildPickerKey = null;
  _pickerMeldIndex = null;
  _pickerShowAllTiles = false;
  syncScrollLock();
}

// Open picker showing all melds + pair so the user can tap the winning tile (★)
function openWinningTilePicker() {
  _wildPickerKey = null;
  _pickerMeldIndex = null;
  _pickerShowAllTiles = false;
  document.getElementById('wild-picker-preview').style.display = 'none';
  const titleEl = document.getElementById('wild-picker-title');
  titleEl.textContent = 'Select the winning tile (★)';
  titleEl.classList.add('is-prominent');

  const grid = document.getElementById('wild-picker-grid');
  grid.innerHTML = '';
  grid.classList.remove('combo-list', 'suit-rows', 'flower-grid');
  grid.classList.add('winning-grid');

  for (let mi = 0; mi < state.melds.length; mi++) {
    const meld = state.melds[mi];
    if (meld.tiles.length === 0) continue;

    const row = document.createElement('div');
    row.className = 'winning-meld-row';

    const label = document.createElement('span');
    label.className = 'winning-meld-label';
    label.textContent = slotLabel(mi) + (!isPairSlot(mi) && !isNiGuMode() && !meld.concealed ? ' 👁' : '');

    const tilesWrap = document.createElement('div');
    tilesWrap.className = `winning-meld-tiles${meld.tiles.length >= 4 ? ' is-kang' : ''}`;

    for (let ti = 0; ti < meld.tiles.length; ti++) {
      const tileId = meld.tiles[ti];
      const key = `${mi}-${ti}`;
      const isZ7 = tileId === 'z7' && baiStandsIn();
      const isWildTile = !!state.wildTileId && tileId === state.wildTileId;
      let displayTile, wildSub = null;
      if (isZ7) {
        displayTile = TILE_BY_ID[state.wildTileId];
      } else if (isWildTile) {
        wildSub = wildSubAt(key);
        displayTile = wildSub ? TILE_BY_ID[wildSub] : TILE_BY_ID[tileId];
      } else {
        displayTile = TILE_BY_ID[tileId];
      }

      const isCurrentWinning = state.winningTile === key;
      const btn = document.createElement('button');
      btn.className = `tile-btn suit-${displayTile.suit}${isWildTile || isZ7 ? ' is-wild' : ''}${isCurrentWinning ? ' selected-palette' : ''}`;
      btn.innerHTML = `
        <span class="tile-face">${displayTile.face}</span>
        ${isCurrentWinning ? '<span class="win-star">★</span>' : ''}
        ${isZ7 ? '<span class="wild-badge">白</span>' : ''}
        ${isWildTile && wildSub ? '<span class="wild-badge">寶</span>' : ''}
      `;
      btn.addEventListener('click', () => {
        _tilesAtBack = null;
        state.winningTile = key;
        for (let i = 0; i < state.melds.length; i++) renderMeldSlot(i);
        updateLiveScore();
        closeWildPicker();
        calculateAndShow();
      });
      tilesWrap.appendChild(btn);
    }

    row.appendChild(label);
    row.appendChild(tilesWrap);
    grid.appendChild(row);
  }

  setWildPickerActions([{
    label: 'Cancel',
    active: false,
    onClick: closeWildPicker,
  }]);
  showWildPickerOverlay();
}

// tileId null clears the wild; picking the current wild again clears it too
function setWildTile(tileId) {
  state.wildTileId = (state.wildTileId === tileId) ? null : tileId;
  state.wildcardSubs = {};  // reset subs when wild tile changes
  state.autoSubs = {};
  renderWildTileBtn();
  for (let i = 0; i < state.melds.length; i++) { updateMeldType(i); renderMeldSlot(i); }
  updateWildcardCount();
  updateLiveScore();
}

// subId null hands the wild back to the app's pick (or to playing itself)
function setWildSub(key, subId) {
  if (subId) state.wildcardSubs[key] = subId; else delete state.wildcardSubs[key];
  const mi = Number(key.split('-')[0]);
  updateMeldType(mi);
  renderMeldSlot(mi);
  updateLiveScore();
}

function renderWildTileBtn() {
  const slot = document.getElementById('wild-tile-btn');
  const display = document.getElementById('wild-tile-display');
  if (!slot || !display) return;
  display.innerHTML = '';
  if (state.wildTileId) {
    const tile = TILE_BY_ID[state.wildTileId];
    const chip = document.createElement('div');
    chip.className = `tile-chip suit-${tile.suit} is-wild`;
    chip.innerHTML = `
      <span class="chip-face">${tile.face}</span>
      <span class="chip-label">${tile.label}</span>
      <span class="wild-badge">寶</span>
    `;
    const rm = document.createElement('button');
    rm.className = 'chip-remove';
    rm.textContent = '×';
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      setWildTile(null);
    });
    chip.appendChild(rm);
    display.appendChild(chip);
    slot.classList.add('active');
  } else {
    const hint = document.createElement('span');
    hint.className = 'meld-empty-hint';
    hint.textContent = 'no wild';
    display.appendChild(hint);
    slot.classList.remove('active');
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
  if (isPairSlot(meldIndex)) { state.melds[meldIndex].type = 'pair'; return; }
  const meld = state.melds[meldIndex];
  const detected = detectMeldType(resolveWilds(meld.tiles, meldIndex));
  meld.type = detected || (isNiGuMode() ? 'pung' : 'sequence');

  const badge = document.querySelector(`.meld-type-badge[data-meld="${meldIndex}"]`);
  if (!badge) return;
  const labels = { sequence: '順', pung: '刻', kang: '槓' };
  const valid = isNiGuMode() ? detected === 'pung' : detected !== null;
  badge.textContent = meld.tiles.length >= 3 ? (valid ? labels[detected] : '?') : '';
  badge.dataset.valid = (valid || meld.tiles.length < 3) ? '1' : '0';
}

// What part the winning tile w plays in one group, read as played:
//   'single'  the middle of a run, the 3 of 123, the 7 of 789, or the pair
//   'two'     an end of an open run (45 waiting on 3 or 6)
//   'pung'    a pung or kang
// or null when the group is not a meld or pair.
function waitRole(resolved, isPair, w) {
  if (isPair) return resolved.length === 2 && resolved[0] === resolved[1] ? 'single' : null;
  const type = detectMeldType(resolved);
  if (type === 'pung' || type === 'kang') return 'pung';
  if (type !== 'sequence') return null;
  const winVal = TILE_BY_ID[w].value;
  const vals = resolved.map(id => TILE_BY_ID[id].value).sort((a, b) => a - b);
  const single = winVal === vals[1] || (winVal === 3 && vals[0] === 1) || (winVal === 7 && vals[2] === 9);
  return single ? 'single' : 'two';
}

// Every tile the hand was waiting on before the winning tile w came. Exposed
// melds and kangs stay as they are (but not the winning meld, which the win
// made); the other tiles may be split any way.
function handWaits(winMeld, w) {
  const free = [];
  let fixedMelds = 0;
  for (let i = 0; i < 6; i++) {
    const m = state.melds[i];
    if (!m.tiles.length) continue;
    if (i < 5 && i !== winMeld && (!m.concealed || m.tiles.length === 4)) { fixedMelds++; continue; }
    free.push(...resolveWilds(m.tiles, i));
  }
  const at = free.indexOf(w);
  if (at === -1) return [w];
  free.splice(at, 1);
  const melds = 5 - fixedMelds;
  if (free.length !== melds * 3 + 1) return [w];  // not a whole hand
  return waitingTiles(free, melds);
}

// Derive the wait shape from the starred winning tile:
//   dui_peng  對碰  the winning tile finished a pung
//   du_du     獨獨  it finished a single-tile shape (the middle of a run, the
//                   3 of 123, the 7 of 789, or the pair) and no other tile
//                   would have won
//   yi_du     一獨  the same shape, but other tiles would also have won, or a
//                   wild played inside the winning meld
//   normal          a two-sided wait: 456 + 45 winning on 6 scores nothing
// The winning tile may be read in any concealed group holding the same tile,
// so 12345 winning on 3 is 一獨 whichever 3 carries the ★.
function detectWaitType() {
  if (isNiGuMode() || !winningTileExists()) return 'normal';
  const [mi, ti] = state.winningTile.split('-').map(Number);
  const tiles = state.melds[mi].tiles;
  const resolved = resolveWilds(tiles, mi);
  const w = resolved[ti];
  const role = waitRole(resolved, mi === 5, w);
  if (!role) return 'normal';
  if (role === 'pung') return 'dui_peng';

  const roles = [role];
  for (let i = 0; i < 6; i++) {
    const m = state.melds[i];
    if (i === mi || (i < 5 && (!m.concealed || m.tiles.length === 4))) continue;
    const other = resolveWilds(m.tiles, i);
    if (other.includes(w)) roles.push(waitRole(other, i === 5, w));
  }
  if (!roles.includes('single')) return 'normal';

  // Only a real wild playing as something else counts. A stand-in 白 is an ordinary tile.
  if (wildSubFlags(tiles, mi).some(Boolean)) return 'yi_du';
  return handWaits(mi, w).length > 1 ? 'yi_du' : 'du_du';
}

function maxForSlot(meldIndex) {
  if (isPairSlot(meldIndex)) return 2;
  if (isNiGuMode()) return 3;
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
  if (isPairSlot(meldIndex) || isNiGuMode() || tiles.length !== 3) return true;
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

// 尼故尼故: 7 pairs and a pung, 17 tiles. Four of a kind counts as two pairs,
// and five (a pung and a pair of the same tile, with a wild) is allowed too.
function isSevenPairsAndPung(tiles) {
  if (tiles.length !== 17) return false;
  const counts = {};
  for (const id of tiles) counts[id] = (counts[id] || 0) + 1;
  const odd = Object.values(counts).filter(n => n % 2 === 1);
  return odd.length === 1 && odd[0] >= 3;
}

function checkHand() {
  const errors = [];
  const placed = getTotalTilesPlaced();
  if (placed !== 17) errors.push(`The hand has ${placed} of its 17 tiles.`);

  const played = state.melds.flatMap((m, i) => resolveWilds(m.tiles, i));
  if (isThirteenOrphans(played)) return { errors, special: 'shi_san_yao' };
  if (state.conditions.niGu) {
    if (placed === 17 && !isSevenPairsAndPung(played)) {
      errors.push('尼故尼故 needs 7 pairs and a pung, 17 tiles with no kang.');
    }
    return { errors, special: 'ni_gu' };
  }
  // All 13 orphans but not a 十三幺: say so once, not "not a meld" for every slot
  if (ORPHAN_IDS.every(id => played.includes(id))) {
    errors.push('十三幺 needs one more orphan to pair with and a meld from the other 3 tiles.');
    return { errors, special: null };
  }

  for (let i = 0; i < 5; i++) {
    const m = state.melds[i];
    if (m.tiles.length > 0 && detectMeldType(resolveWilds(m.tiles, i)) === null) {
      errors.push(`Meld ${i + 1} is not a sequence, pung or kang.`);
    }
  }
  const pair = resolveWilds(state.melds[5].tiles, 5);
  if (pair.length === 2 && pair[0] !== pair[1]) errors.push('The pair needs two of the same tile.');
  return { errors, special: null };
}

function isSlotFull(meldIndex) {
  return state.melds[meldIndex].tiles.length >= maxForSlot(meldIndex);
}

function allSlotsFull() {
  return state.melds.every((_, i) => isSlotFull(i));
}

// ── Pick Wilds for Me ─────────────────────────────────────────────────────────
// With autoWild on, a 寶 left on 寶? plays as the tile that scores best. The
// app's picks live in state.autoSubs, apart from the player's own picks in
// state.wildcardSubs, and are worked out again after every change. While the
// hand is being entered each meld gets a pick that makes it a meld; once all
// 17 tiles are in, every mix of picks is scored and the best one kept.
// 尼故尼故 is left alone: its wilds are picked by hand.

const AUTO_WILD_LIMIT = 3000;   // mixes of picks to score at most

function isUnsetWild(mi, ti) {
  return !!state.wildTileId && state.melds[mi].tiles[ti] === state.wildTileId &&
         !state.wildcardSubs[`${mi}-${ti}`];
}

// Distinct orders of a few tiles
function distinctOrders(ids) {
  if (ids.length <= 1) return [ids];
  const out = [];
  const seen = new Set();
  ids.forEach((id, i) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const rest of distinctOrders(ids.filter((_, j) => j !== i))) out.push([id, ...rest]);
  });
  return out;
}

// Each way the unset wilds in one slot can play so the slot is a meld (or the
// pair): a list of { key: tile } maps, the fill that keeps the wilds as
// themselves first. null when the slot has no unset wild.
function slotWildFills(mi) {
  const tiles = state.melds[mi].tiles;
  const open = tiles.map((_, ti) => ti).filter(ti => isUnsetWild(mi, ti));
  if (!open.length) return null;
  const size = tiles.length;
  if (isPairSlot(mi) ? size !== 2 : size < 3) return [];
  const resolved = resolveWilds(tiles, mi, false);
  const fixed = resolved.filter((_, ti) => !open.includes(ti));
  // Which wild plays which tile only matters for the starred one
  const starOpen = open.some(ti => state.winningTile === `${mi}-${ti}`);

  const fills = [];
  const seen = new Set();
  for (const shape of groupShapes(size)) {
    const rest = [...shape];
    if (!fixed.every(id => { const k = rest.indexOf(id); if (k === -1) return false; rest.splice(k, 1); return true; })) continue;
    if (baiStandsIn() && rest.includes('z7')) continue;  // a wild cannot play 白 while 白 stands in
    for (const order of starOpen ? distinctOrders(rest) : [rest]) {
      const fill = {};
      open.forEach((ti, n) => { fill[`${mi}-${ti}`] = order[n]; });
      const key = JSON.stringify(fill);
      if (seen.has(key)) continue;
      seen.add(key);
      fills.push(fill);
    }
  }
  const selfCount = f => Object.values(f).filter(id => id === state.wildTileId).length;
  return fills.sort((a, b) => selfCount(b) - selfCount(a));
}

// The hand's score (what each payer pays), or null when it is not a legal hand
function scoreIfValid() {
  if (checkHand().errors.length) return null;
  return calculateScore(buildLiveHand(), state.rules).total;
}

function computeAutoSubs() {
  state.autoSubs = {};
  if (!state.prefs.autoWild || !state.wildTileId || state.conditions.niGu) return;
  const slots = [];
  for (let mi = 0; mi < 6; mi++) {
    const fills = slotWildFills(mi);
    if (fills && fills.length) slots.push(fills);
  }
  if (!slots.length) return;

  // Each slot on its own first, so a meld reads right while the hand is entered
  const local = Object.assign({}, ...slots.map(f => f[0]));
  state.autoSubs = local;
  if (getTotalTilesPlaced() !== 17) return;
  if (slots.reduce((n, f) => n * f.length, 1) > AUTO_WILD_LIMIT) return;

  let best = null;
  const mix = (k, acc) => {
    if (k === slots.length) {
      state.autoSubs = acc;
      const score = scoreIfValid();
      if (score !== null && (best === null || score > best.score)) best = { score, subs: acc };
      return;
    }
    for (const fill of slots[k]) mix(k + 1, { ...acc, ...fill });
  };
  mix(0, {});
  state.autoSubs = best ? best.subs : local;
}

// ── Find the Melds for Me ─────────────────────────────────────────────────────
// With autoMelds on, tiles can go in any order. Once all 17 are in, the
// concealed ones are sorted into the melds and pair that score best, and the
// ★ goes to whichever copy of the winning tile scores best. Exposed melds (👁)
// and kangs stay where they were entered. A hand that already scores as well
// as anything else is left as it is.

const ARRANGE_LIMIT = 4000;     // layouts to score at most

function snapshotHand() {
  return {
    melds: state.melds.map(m => ({ ...m, tiles: [...m.tiles] })),
    wildcardSubs: { ...state.wildcardSubs },
    autoSubs: { ...state.autoSubs },
    winningTile: state.winningTile,
  };
}

function restoreHand(snap) {
  state.melds = snap.melds.map(m => ({ ...m, tiles: [...m.tiles] }));
  state.wildcardSubs = { ...snap.wildcardSubs };
  state.autoSubs = { ...snap.autoSubs };
  state.winningTile = snap.winningTile;
}

// Put the pieces into a split's groups. The winning piece goes into group
// `home`; elsewhere real tiles are used before a wild that plays the same tile,
// so a wild lands outside the winning meld when it can.
function placePieces(groups, pieces, star, home) {
  const pool = pieces.filter(p => p !== star);
  const placed = groups.map(g => g.map(() => null));
  const order = home === null ? groups.map((_, k) => k) : [home, ...groups.map((_, k) => k).filter(k => k !== home)];
  if (star) {
    const n = groups[home].findIndex(t => star.joker ? t.joker : (!t.joker && t.id === star.plays));
    placed[home][n] = { piece: star, plays: groups[home][n].id };
  }
  for (const k of order) {
    for (let n = 0; n < groups[k].length; n++) {
      if (placed[k][n]) continue;
      const t = groups[k][n];
      let at = t.joker ? pool.findIndex(p => p.joker)
                       : pool.findIndex(p => !p.joker && !p.manual && p.plays === t.id);
      if (at === -1 && !t.joker) at = pool.findIndex(p => !p.joker && p.plays === t.id);
      if (at === -1) return null;
      placed[k][n] = { piece: pool[at], plays: t.id };
      pool.splice(at, 1);
    }
  }
  return placed;
}

// Every layout a split allows: groups made only of jokers try each meld (or
// pair) they could be, and the ★ tries each group that holds its tile.
function* splitLayouts(split, pieces) {
  const star = pieces.find(p => p.star) || null;
  const openGroups = split.map((g, k) => (g.every(t => t.joker && t.id === null) ? k : -1)).filter(k => k >= 0);
  const shapesFor = k => (split[k].length === 2 ? jokerPairShapes() : jokerMeldShapes())
    .filter(shape => !(baiStandsIn() && shape.includes('z7')));
  const expansions = openGroups.reduce(
    (acc, k) => acc.flatMap(a => shapesFor(k).map(shape => ({ ...a, [k]: shape }))), [{}]);
  for (const ex of expansions) {
    const groups = split.map((g, k) => (ex[k] ? ex[k].map(id => ({ id, joker: true })) : g));
    const homes = !star ? [null] : groups
      .map((g, k) => (g.some(t => (star.joker ? t.joker : !t.joker && t.id === star.plays)) ? k : -1))
      .filter(k => k >= 0);
    for (const home of homes) {
      const placed = placePieces(groups, pieces, star, home);
      if (placed) yield placed;
    }
  }
}

// Write a layout into the free slots: melds in tile order, the pair last
function applyLayout(placed, freeSlots) {
  const byTile = (a, b) => TILE_INDEX[a.plays] - TILE_INDEX[b.plays];
  const melds = placed.slice(0, -1).map(g => [...g].sort(byTile))
    .sort((a, b) => TILE_INDEX[a[0].plays] - TILE_INDEX[b[0].plays]);
  const pair = placed[placed.length - 1];
  const targets = [...freeSlots, 5];
  const inFree = key => targets.includes(Number(key.split('-')[0]));
  for (const map of [state.wildcardSubs, state.autoSubs]) {
    for (const key of Object.keys(map)) if (inFree(key)) delete map[key];
  }
  state.winningTile = state.winningTile && inFree(state.winningTile) ? null : state.winningTile;
  [...melds, pair].forEach((group, k) => {
    const slot = targets[k];
    state.melds[slot] = { tiles: group.map(x => x.piece.id), type: slot === 5 ? 'pair' : 'sequence', concealed: true };
    group.forEach((x, ti) => {
      const key = `${slot}-${ti}`;
      if (x.piece.manual) state.wildcardSubs[key] = x.piece.manual;
      if (x.piece.joker) state.autoSubs[key] = x.plays;
      if (x.piece.star) state.winningTile = key;
    });
  });
}

// Returns true when it moved tiles
function autoArrange() {
  if (!state.prefs.autoMelds || state.conditions.niGu) return false;
  if (getTotalTilesPlaced() !== 17) return false;
  if (isThirteenOrphans(state.melds.flatMap((m, i) => resolveWilds(m.tiles, i)))) return false;

  const fixed = [0, 1, 2, 3, 4].filter(i =>
    state.melds[i].tiles.length && (!state.melds[i].concealed || state.melds[i].tiles.length === 4));
  const freeSlots = [0, 1, 2, 3, 4].filter(i => !fixed.includes(i));
  const pieces = [];
  for (const i of [...freeSlots, 5]) {
    state.melds[i].tiles.forEach((id, ti) => {
      const key = `${i}-${ti}`;
      const isWild = !!state.wildTileId && id === state.wildTileId;
      const manual = isWild ? state.wildcardSubs[key] || null : null;
      const joker = isWild && !manual && state.prefs.autoWild;
      const plays = joker ? null : (id === 'z7' && baiStandsIn()) ? state.wildTileId : (manual || id);
      pieces.push({ id, manual, joker, plays, star: state.winningTile === key });
    });
  }
  if (pieces.length !== freeSlots.length * 3 + 2) return false;
  const splits = splitHand(pieces.filter(p => !p.joker).map(p => p.plays),
                           pieces.filter(p => p.joker).length, freeSlots.length);
  if (!splits.length) return false;

  const saved = snapshotHand();
  computeAutoSubs();
  const current = scoreIfValid();
  let best = null;
  let budget = ARRANGE_LIMIT;
  outer:
  for (const split of splits) {
    for (const placed of splitLayouts(split, pieces)) {
      if (--budget < 0) break outer;
      applyLayout(placed, freeSlots);
      const score = scoreIfValid();
      if (score !== null && (best === null || score > best.score)) best = { score, placed };
      restoreHand(saved);
    }
  }
  restoreHand(saved);
  if (!best || (current !== null && best.score <= current)) return false;
  applyLayout(best.placed, freeSlots);
  return true;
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
  writeStore('mj-ruleset', set);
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

// The device's own 底: the player's saved value, else the CSV default. A
// pasted hand can carry its own 底 for that hand only; Clear goes back to this.
function deviceBasePoints() {
  const saved = readStore(BASE_POINTS_KEY);
  return saved !== null ? Number(saved) : defaultBasePoints();
}

// ── Options ───────────────────────────────────────────────────────────────────
// Device settings under Options, both off until turned on:
//   autoWild   "Pick wilds for me": a 寶 left on 寶? plays as the best tile
//   autoMelds  "Find the melds for me": tap tiles in any order, the app sorts them

const PREF_KEYS = { autoWild: 'mj-pref-auto-wild', autoMelds: 'mj-pref-auto-melds' };

function loadPrefs() {
  for (const [name, key] of Object.entries(PREF_KEYS)) state.prefs[name] = readStore(key) === '1';
  syncPrefToggles();
}

function syncPrefToggles() {
  document.getElementById('pref-auto-wild').checked = state.prefs.autoWild;
  document.getElementById('pref-auto-melds').checked = state.prefs.autoMelds;
}

function setPref(name, on) {
  state.prefs[name] = !!on;
  writeStore(PREF_KEYS[name], on ? '1' : '0');
  syncPrefToggles();
  updatePaletteUI();
  updateSelectionHint();
  updateLiveScore();
}

// ── Tile faces ────────────────────────────────────────────────────────────────
// A tile face is a Unicode mahjong glyph, drawn by whichever font the device
// has: Segoe UI Symbol, Apple's fonts, Noto Sans Symbols 2. Each font draws it
// at its own size and its own height in the line, so a fixed size and offset
// fits one font and leaves the face too big, too low or clipped in the others.
// At start the glyph is measured as this device draws it, then sized to fill
// FACE_FILL of the tile and centred on it. The CSS defaults (112cqw, -38%) are
// what this gives with Noto Sans Symbols 2, and stay if the measuring fails.

const FACE_FILL_W = 0.61;      // share of the tile's width the glyph's ink fills
const FACE_FILL_H = 0.62;      // and of its height
const TILE_RATIO = 48 / 37;    // tile height over width (aspect-ratio: 37 / 48)

// The glyph's ink box in units of its font size, inside the box a .tile-face
// span gets (line-height 1, as wide as the glyph): w and h size that box,
// left/right/top/bottom are the ink's edges measured from its top left corner.
function measureTileGlyph(glyph, family) {
  const F = 120;
  const span = document.createElement('span');
  span.style.cssText = `position:absolute;left:-9999px;top:0;display:block;white-space:nowrap;` +
    `line-height:1;font-size:${F}px;font-family:${family}`;
  span.textContent = glyph;
  const mark = document.createElement('i');  // sits on the baseline
  mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  span.appendChild(mark);
  document.body.appendChild(span);
  const box = span.getBoundingClientRect();
  const baseline = mark.getBoundingClientRect().top - box.top;
  span.remove();

  // Draw it with its baseline at (F, 2F) and find the inked pixels
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 3 * F;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `${F}px ${family}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(glyph, F, 2 * F);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  let l = canvas.width, r = -1, t = canvas.height, b = -1;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (px[(y * canvas.width + x) * 4 + 3] < 40) continue;
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      if (y > b) b = y;
    }
  }
  if (r < 0 || !box.width || !box.height) return null;
  return {
    w: box.width / F, h: box.height / F,
    left: (l - F) / F, right: (r + 1 - F) / F,
    top: (baseline + t - 2 * F) / F, bottom: (baseline + b + 1 - 2 * F) / F,
  };
}

function fitTileFaces() {
  try {
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-tile').trim();
    const m = measureTileGlyph(MAN_TILES[0].face, family);
    if (!m) return;
    const inkW = m.right - m.left, inkH = m.bottom - m.top;
    const size = Math.min(FACE_FILL_W / inkW, FACE_FILL_H * TILE_RATIO / inkH) * 100;
    const root = document.documentElement.style;
    root.setProperty('--face-size', `${size.toFixed(2)}cqw`);
    root.setProperty('--face-dx', `${(-(m.left + inkW / 2) / m.w * 100).toFixed(2)}%`);
    root.setProperty('--face-dy', `${(-(m.top + inkH / 2) / m.h * 100).toFixed(2)}%`);
  } catch (e) {
    // The CSS defaults stay
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────

async function init() {
  document.querySelector('.version-label').textContent = APP_VERSION;
  fitTileFaces();
  document.fonts?.ready.then(fitTileFaces);
  await switchRuleset(readStore('mj-ruleset') || 'mj-crew');
  setBasePoints(deviceBasePoints());
  loadPrefs();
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
  const { wonFrom, dealerRole, dealerStreak, winType, instantWin, flowerSpecial, niGu, basePoints } = state.conditions;
  const lastIdx = state.melds.length - 1;
  writeStore(DRAFT_KEY, empty ? null : JSON.stringify({
    wildTileId: state.wildTileId,
    melds: Array.from({ length: lastIdx }, (_, i) => slot(i)),
    pair: slot(lastIdx),
    winningTile: state.winningTile,
    flowers: [...state.selectedFlowers],
    conditions: { wonFrom, dealerRole, dealerStreak, winType, instantWin, flowerSpecial, niGu, basePoints },
  }));
}

function restoreDraft() {
  let draft = null;
  try { draft = JSON.parse(readStore(DRAFT_KEY)); } catch (e) { /* unreadable: start empty */ }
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
  const scrollTop = () => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };
  scrollTop();
  requestAnimationFrame(scrollTop);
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

function onFlowerClick(id) {
  toggleFlowerById(id);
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

// The next slot with no tiles, looking after `from` first and then from the top
function nextEmptySlot(from) {
  const n = state.melds.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (state.melds[i].tiles.length === 0) return i;
  }
  return null;
}

// With "Find the melds for me" and no slot picked, tiles fill the melds in
// order, 3 to a meld, then the pair. The app sorts them once all 17 are in.
function nextOpenSlot() {
  for (let i = 0; i < state.melds.length; i++) {
    const cap = isPairSlot(i) ? 2 : 3;
    if (state.melds[i].tiles.length < cap) return i;
  }
  return null;
}

function onPaletteTileClick(tile) {
  const flow = state.activeMeldIndex === null;
  if (flow && !state.prefs.autoMelds) return;
  let mi = flow ? nextOpenSlot() : state.activeMeldIndex;
  if (mi === null || isSlotFull(mi)) return;

  const used = getUsedCounts();
  if ((used[tile.id] || 0) >= 4) return;

  // A different tile after a finished pung starts the next meld
  if (!flow && !slotTakesTile(mi, tile.id)) {
    const next = nextEmptySlot(mi);
    if (next === null) return;
    mi = next;
    state.activeMeldIndex = next;
  }

  state.melds[mi].tiles.push(tile.id);

  // A full slot hands over to the next empty one. A 3-tile pung is not full:
  // it stays picked in case it grows to a kang.
  if (!flow && isSlotFull(mi)) state.activeMeldIndex = nextEmptySlot(mi);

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
  // (with "Find the melds for me" the tiles go in without one)
  document.querySelector('.palette-section')
    .classList.toggle('no-active-meld', state.activeMeldIndex === null && !state.prefs.autoMelds);

  // Update progress pill
  const total = getTotalTilesPlaced();
  document.getElementById('progress-label').textContent = `${total} / 17`;
}

function updateSelectionHint() {
  const hint = document.getElementById('selection-hint');
  if (state.activeMeldIndex !== null) {
    const label = slotLabel(state.activeMeldIndex);
    hint.textContent = `Filling ${label}: tap tiles below to add`;
    hint.classList.add('has-selection');
  } else if (state.prefs.autoMelds) {
    hint.textContent = 'Tap the tiles in any order. Once all 17 are in, the app sorts them into melds.';
    hint.classList.remove('has-selection');
  } else {
    hint.textContent = 'Tap a meld slot above, then tap tiles below to fill it';
    hint.classList.remove('has-selection');
  }
}

function updateMeldDropTargets() {
  for (let i = 0; i < state.melds.length; i++) {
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

  for (let i = 0; i < state.melds.length; i++) {
    const isPair = isPairSlot(i);
    const showConcealedToggle = !isPair && !isNiGuMode();
    const concealed = state.melds[i].concealed;
    const slot = document.createElement('div');
    slot.className = 'meld-slot';
    slot.dataset.meldIndex = i;

    slot.innerHTML = `
      <div class="meld-header">
        <span class="meld-title">${slotLabel(i)}</span>
        <div class="meld-controls">
          ${isPair ? '' : `<span class="meld-type-badge" data-meld="${i}"></span>`}
          ${showConcealedToggle ? `<button class="concealed-toggle${concealed ? ' is-concealed' : ''}" data-meld="${i}">${concealed ? '🙈' : '👁'}</button>` : ''}
        </div>
      </div>
      <div class="meld-tiles" data-meld="${i}">
        <span class="meld-empty-hint">${isPair ? 'tap 2 tiles' : (isNiGuMode() ? 'tap 3 tiles' : 'tap tiles to place')}</span>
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

  // Flowers box at the end of the meld grid
  const flowerSlot = document.createElement('div');
  flowerSlot.id = 'flower-slot';
  flowerSlot.className = 'meld-slot flower-slot';
  flowerSlot.innerHTML = `
    <div class="meld-header">
      <span class="meld-title">Flowers 花</span>
      <div class="meld-controls">
        <span id="flower-slot-badge" class="flower-badge" style="display:none"></span>
      </div>
    </div>
    <div class="meld-tiles" id="flower-slot-tiles">
      <span class="meld-empty-hint">no flowers</span>
    </div>
  `;
  flowerSlot.addEventListener('click', openFlowerPicker);
  grid.appendChild(flowerSlot);
  renderFlowerSlot();
}

function renderFlowerSlot() {
  const slot = document.getElementById('flower-slot');
  const tilesEl = document.getElementById('flower-slot-tiles');
  const badge = document.getElementById('flower-slot-badge');
  if (!slot || !tilesEl) return;

  const n = state.selectedFlowers.size;
  slot.classList.toggle('active', n > 0);
  if (badge) {
    if (n > 0) {
      badge.textContent = `${n} 花`;
      badge.style.display = '';
    } else {
      badge.style.display = 'none';
    }
  }

  tilesEl.innerHTML = '';
  if (n === 0) {
    const hint = document.createElement('span');
    hint.className = 'meld-empty-hint';
    hint.textContent = 'no flowers';
    tilesEl.appendChild(hint);
    return;
  }

  for (const tile of FLOWER_TILES) {
    if (!state.selectedFlowers.has(tile.id)) continue;
    const chip = document.createElement('div');
    chip.className = 'tile-chip suit-f';
    chip.innerHTML = `
      <span class="chip-face">${tile.face}</span>
      <span class="chip-label">${tile.label.replace('花', '')}</span>
    `;
    const rm = document.createElement('button');
    rm.className = 'chip-remove';
    rm.textContent = '×';
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFlowerById(tile.id);
    });
    chip.appendChild(rm);
    tilesEl.appendChild(chip);
  }
}

function onMeldSlotClick(meldIndex) {
  if (isSlotFull(meldIndex)) return;
  state.activeMeldIndex = meldIndex;
  updatePaletteUI();
  updateSelectionHint();
  updateMeldDropTargets();
  openMeldTilePicker(meldIndex);
}

function renderMeldSlot(meldIndex) {
  const meld = state.melds[meldIndex];
  const tilesEl = document.querySelector(`.meld-tiles[data-meld="${meldIndex}"]`);
  if (!tilesEl) return;
  tilesEl.innerHTML = '';

  if (meld.tiles.length === 0) {
    const hint = document.createElement('span');
    hint.className = 'meld-empty-hint';
    hint.textContent = isPairSlot(meldIndex) ? 'tap 2 tiles' : (isNiGuMode() ? 'tap 3 tiles' : 'tap tiles to place');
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
      wildSub = wildSubAt(key);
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
      for (let mi = 0; mi < state.melds.length; mi++) renderMeldSlot(mi);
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
      const manual = state.wildcardSubs[key];
      const sub = manual || state.autoSubs[key];
      const subTile = sub ? TILE_BY_ID[sub] : null;
      const btn = document.createElement('button');
      btn.className = `wild-sub-btn${manual ? ' has-sub' : sub ? ' auto-sub' : ''}`;
      btn.textContent = (!subTile ? '寶?' : sub === state.wildTileId ? '寶歸位' : `寶→${subTile.label}`) +
                        (sub && !manual ? ' auto' : '');
      btn.addEventListener('click', (e) => { e.stopPropagation(); openWildPicker(key); });
      wildRow.appendChild(btn);
    }
    if (hasWilds) tilesEl.appendChild(wildRow);
  }
}

// ── Calculate & Results ───────────────────────────────────────────────────────

// The dealer fan that only the dealer pays on a non-dealer self-draw, e.g.
// "庄家 +1, 連一拉一 +2", or with rule ids for Copy text ("dealer +1, ...")
function dealerExtraText(rows, plain = false) {
  return rows
    .filter(r => r.dealerOnly && r.fanEarned > 0)
    .map(r => `${plain ? r.id : r.chinese} +${r.fanEarned}`)
    .join(', ');
}

function calculateAndShow() {
  const { errors } = checkHand();
  if (errors.length) {
    alert(errors.join('\n'));
    return;
  }
  // Ask for the winning tile when there is none, or when the tiles changed after Back
  const tilesChanged = _tilesAtBack !== null && _tilesAtBack !== tilesSignature();
  if (!winningTileExists() || tilesChanged) {
    openWinningTilePicker();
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

// A new hand starts from these. Base points 底 go back to the device's own
// value (see deviceBasePoints), unless the hand brings its own.
const HAND_CONDITION_DEFAULTS = {
  wonFrom: 'other', dealerRole: 'other', dealerStreak: 0,
  winType: 'normal', instantWin: 'none', flowerSpecial: 'none', niGu: false,
};

// Replace the whole hand: used by Clear, 🎲 Sample, 📋 Paste and the saved draft.
// hand: { wildTileId, melds: [{ tiles, concealed, subs }] (up to 5), pair,
//         winningTile ('meld-tile'), flowers, conditions (only the keys to set,
//         basePoints included) }
// subs maps a tile's position in its meld to what that wild plays as. Anything
// the hand leaves out goes back to its default, never to what the last hand had.
function loadHand(hand) {
  closeWildPicker();
  _tilesAtBack = null;
  _layoutBeforeNiGu = null;
  state.activeMeldIndex = null;
  state.wildTileId = hand.wildTileId || null;
  state.wildcardSubs = {};
  state.autoSubs = {};
  state.winningTile = hand.winningTile || null;
  state.selectedFlowers = new Set(hand.flowers || []);
  state.conditions.flowerCount = state.selectedFlowers.size;
  Object.assign(state.conditions, HAND_CONDITION_DEFAULTS,
    { basePoints: deviceBasePoints() }, hand.conditions || {});
  setBasePoints(state.conditions.basePoints);

  const niGu = !!state.conditions.niGu;
  const savedSlots = (hand.melds || []).length;
  if (niGu && savedSlots === 7) {
    // Draft saved in 8-slot niGu layout (1 pung + 7 pairs)
    state.melds = [0, 1, 2, 3, 4, 5, 6, 7].map(i => {
      const src = i < 7 ? hand.melds?.[i] : hand.pair;
      for (const [ti, sub] of Object.entries(src?.subs || {})) state.wildcardSubs[`${i}-${ti}`] = sub;
      return {
        tiles: src ? [...src.tiles] : [],
        type: i === 0 ? 'pung' : 'pair',
        concealed: true,
      };
    });
  } else {
    state.melds = [0, 1, 2, 3, 4, 5].map(i => {
      const src = i < 5 ? hand.melds?.[i] : hand.pair;
      for (const [ti, sub] of Object.entries(src?.subs || {})) state.wildcardSubs[`${i}-${ti}`] = sub;
      return {
        tiles: src ? [...src.tiles] : [],
        type: i === 5 ? 'pair' : 'sequence',  // set from the tiles by updateMeldType below
        concealed: src ? src.concealed !== false : true,
      };
    });
    if (niGu) repackMeldsForMode(true);
  }

  buildMeldSlots();
  for (let i = 0; i < state.melds.length; i++) {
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
  renderFlowerSlot();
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
  syncScrollLock();
  document.getElementById('paste-text').focus();
}

function closePasteSheet() {
  document.getElementById('paste-sheet').style.display = 'none';
  syncScrollLock();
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
      wildSub = key ? wildSubAt(key) : null;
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

  // Separate exposed and concealed melds
  const exposedMelds = [];
  const concealedMelds = [];
  for (let i = 0; i < state.melds.length; i++) {
    const meld = state.melds[i];
    if (meld.tiles.length === 0) continue;
    const isConcealed = isPairSlot(i) || isNiGuMode() || meld.concealed;
    (isConcealed ? concealedMelds : exposedMelds).push({ meldIndex: i, meld });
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

// Copy text is plain ASCII, so it can be typed back by hand and pasted
// anywhere. Rule names go by their id and their pinyin without tone marks.
function asciiText(str) {
  return String(str).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '');
}

function handToText() {
  const c = state.conditions;
  const [wtMi, wtTi] = state.winningTile ? state.winningTile.split('-').map(Number) : [];

  // Tiles that play as something else: a wild, or 白 standing in for the wild's face
  const isWild = (id) => !!state.wildTileId && (id === state.wildTileId || (id === 'z7' && baiStandsIn()));

  const lines = [`Zi Muo ${APP_VERSION} (${RULESET_LABELS[state.ruleSet] || state.ruleSet})`];
  lines.push(`wild: ${state.wildTileId || 'none'}`);

  if (isNiGuMode()) {
    // Pack into 5×3 + pair lines so Paste reads it back cleanly
    const tokens = [];
    for (let i = 0; i < state.melds.length; i++) {
      const m = state.melds[i];
      const resolved = resolveWilds(m.tiles, i);
      m.tiles.forEach((id, ti) => {
        tokens.push((i === wtMi && ti === wtTi ? '*' : '') + (isWild(id) ? `${id}>${resolved[ti]}` : id));
      });
    }
    for (let g = 0; g < 5; g++) {
      const chunk = tokens.slice(g * 3, g * 3 + 3);
      if (chunk.length) lines.push(`${g + 1} concealed ?  ${chunk.join(' ')}`);
    }
    const pairChunk = tokens.slice(15);
    if (pairChunk.length) lines.push(`pair  ${pairChunk.join(' ')}`);
  } else {
    for (let i = 0; i < 6; i++) {
      const m = state.melds[i];
      if (m.tiles.length === 0) continue;
      const resolved = resolveWilds(m.tiles, i);
      const tiles = m.tiles.map((id, ti) =>
        (i === wtMi && ti === wtTi ? '*' : '') + (isWild(id) ? `${id}>${resolved[ti]}` : id)
      ).join(' ');
      const head = i === 5 ? 'pair  '
        : `${i + 1} ${m.concealed ? 'concealed' : 'exposed'} ${detectMeldType(resolved) || '?'}  `;
      lines.push(`${head}${tiles}`);
    }
  }

  const flowers = [...state.selectedFlowers];
  lines.push(`flowers: ${flowers.length ? flowers.join(', ') : 'none'}`);

  const extras = [`won: ${c.wonFrom === 'self' ? 'self-draw' : 'discard'}`];
  const dealerIs = c.dealerRole === 'other'
    ? (c.wonFrom === 'self' ? 'a payer' : 'not involved')
    : `the ${c.dealerRole}`;
  extras.push(`dealer: ${dealerIs}` + (dealerBonus(c) !== 'none' ? ` (streak ${c.dealerStreak})` : ''));
  if (c.winType !== 'normal') extras.push(`winType: ${c.winType}`);
  if (c.instantWin !== 'none') extras.push(`instant: ${c.instantWin}`);
  if (c.flowerSpecial !== 'none') extras.push(`flowerSpecial: ${c.flowerSpecial}`);
  if (c.niGu) extras.push('niGu');
  extras.push(`base: ${c.basePoints}`);  // Paste scores the hand with this 底
  lines.push(extras.join('; '));

  const { total, dealerPays, rows } = calculateScore(buildLiveHand(), state.rules);
  lines.push(`total: ${total} fan` +
    (dealerPays === null ? '' : ` each, dealer pays ${dealerPays} (${dealerExtraText(rows, true)})`));
  for (const r of rows) {
    if (r.fanEarned > 0 && !r.dealerOnly) lines.push(`  ${r.id} ${r.fanEarned} (${asciiText(r.pinyin)})`);
  }
  lines.push("key: * winning tile; a>b a played as b (a wild, or z7 standing in for the wild's face)");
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
  const lastIdx = state.melds.length - 1;
  const filledMelds = state.melds.slice(0, lastIdx).filter(m => m.tiles.length > 0);
  const menQing    = filledMelds.length > 0 && filledMelds.every(m => m.concealed);
  const allExposed = filledMelds.length > 0 && filledMelds.every(m => !m.concealed);
  const allFrontType = allExposed
    ? (c.wonFrom === 'self' ? 'ban_qiu' : 'quan_qiu') : 'none';
  const winMeld = winningTileExists() ? Number(state.winningTile.split('-')[0]) : null;
  return {
    melds: state.melds.slice(0, lastIdx).map((m, i) => {
      const tiles = resolveWilds(m.tiles, i);
      return { tiles, type: detectMeldType(tiles) || 'sequence', concealed: m.concealed, won: i === winMeld };
    }),
    pair: resolveWilds(state.melds[lastIdx].tiles, lastIdx),
    flowers: [],
    conditions: { ...c, menQing, allFrontType, dealerBonus: dealerBonus(c), hasWildTile: !!state.wildTileId, moBao: detectMoBao(), baoGuiWei: detectBaoGuiWei(), waitType: detectWaitType() }
  };
}

// Rules the running score shows while the hand is not complete: the ones that
// come from how the hand was won, not from its tiles
const RUNNING_RULES = new Set([
  'base', 'flower_each', 'flower_7steal', 'flower_8win', 'dealer', 'dealer_streak',
  'zi_mo', 'men_qing_zi_mo', 'qiang_gang', 'gang_shang_gang', 'tian_ting', 'tian_hu', 'di_hu',
]);

function handSignature() {
  return JSON.stringify([state.melds.map(m => m.tiles), state.wildcardSubs, state.autoSubs, state.winningTile]);
}

// Draw every slot again after the app moved tiles or changed its wild picks
function refreshAllSlots() {
  for (let i = 0; i < state.melds.length; i++) { updateMeldType(i); renderMeldSlot(i); }
  updatePaletteUI();
  updateMeldDropTargets();
}

// Every change to the hand ends with this call. It sorts the tiles and picks
// the wilds when those options are on, saves the draft, and shows the score.
function updateLiveScore() {
  const before = handSignature();
  autoArrange();
  computeAutoSubs();
  if (handSignature() !== before) refreshAllSlots();
  saveDraft();

  const bar = document.getElementById('live-score-bar');
  if (!bar) return;
  // A complete, legal hand shows its full score. Until then the bar shows only
  // what the win itself pays (底, flowers, 自摸, dealer), marked "so far": tile
  // rules such as 清一色 may not hold once the hand is finished.
  const partial = checkHand().errors.length > 0;
  const started = getTotalTilesPlaced() > 0 || state.selectedFlowers.size > 0;
  if (partial && !started) { bar.style.display = 'none'; return; }
  try {
    const { rows } = calculateScore(buildLiveHand(), state.rules);
    const active = rows.filter(r => r.fanEarned > 0 && (!partial || RUNNING_RULES.has(r.id)));
    if (active.length === 0) { bar.style.display = 'none'; return; }
    const sum = rs => rs.reduce((n, r) => n + r.fanEarned, 0);
    const total = sum(active.filter(r => !r.dealerOnly));
    const extra = sum(active.filter(r => r.dealerOnly));
    bar.classList.toggle('partial', partial);
    document.getElementById('live-fan-count').textContent = total;
    document.getElementById('live-partial').textContent = partial ? ' so far' : '';
    document.getElementById('live-dealer-pays').textContent =
      extra > 0 ? ` · dealer pays ${total + extra}` : '';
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
  // The wild box is a div acting as a button, so Enter and Space open it too.
  // The × inside it is a real button and handles its own keys.
  document.getElementById('wild-tile-btn').addEventListener('keydown', (e) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    openWildTilePicker();
  });

  // Wild picker: close on backdrop click
  document.getElementById('wild-picker').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeWildPicker();
  });

  // Close open overlays on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('wild-picker').style.display !== 'none') closeWildPicker();
    if (document.getElementById('paste-sheet').style.display !== 'none') closePasteSheet();
    const installSheet = document.getElementById('install-sheet');
    if (installSheet && installSheet.style.display !== 'none') {
      installSheet.style.display = 'none';
      syncScrollLock();
    }
  });

  // Results screen
  document.getElementById('back-btn').addEventListener('click', () => {
    _tilesAtBack = tilesSignature();
    showScreen('screen-main');
  });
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
    writeStore(BASE_POINTS_KEY, String(state.conditions.basePoints));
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
    if (e.target.checked && state.melds.some(m => m.tiles.length === 4)) {
      alert('尼故尼故 cannot have a kang (4 of a kind). Remove the 4th tile first.');
      e.target.checked = false;
      return;
    }
    state.conditions.niGu = e.target.checked;
    repackMeldsForMode(state.conditions.niGu);
    buildMeldSlots();
    refreshAllSlots();
    updateSelectionHint();
    updateWildcardCount();
    updateLiveScore();
  });
  document.getElementById('pref-auto-wild').addEventListener('change', (e) => setPref('autoWild', e.target.checked));
  document.getElementById('pref-auto-melds').addEventListener('change', (e) => setPref('autoMelds', e.target.checked));
  document.getElementById('show-zero-rules').addEventListener('change', (e) => {
    document.querySelectorAll('.zero-row').forEach(r =>
      r.classList.toggle('show', e.target.checked)
    );
  });
}

// ── Boot ──────────────────────────────────────────────────────────────────────
init();
