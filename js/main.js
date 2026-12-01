import {
  pickRandom,
  rollRarity,
  rollCategory,
  rollChance,
  entriesForRarity,
  entriesAtOrAbove
} from "./rolls.js";

import {
  RARITIES,
  loadTurnState,
  saveTurnState,
  loadLastResults,
  saveLastResult,
  resultKey
} from "./storage.js";

const UNRANKED_TEXT = "Unranked";//displayed before 1st stat stage

//Timing settings
const TIMING = {
  minMs: 2200,
  maxMs: 2800,
  landPauseMs: 180,
  fastDelay: 35,
  slowDelay: 800,
  slowdownStart: 0.15,
  slowCurve: 3.5
};

//Tease stages settings, checked from highest to lowest
const TEASE_STAGES = [
  { from: 0.88, chance: 0.5 },
  { from: 0.6, chance: 0.2 }
];
const TEASE_MIN_RARITY = "rare";

//Hesitation settings
const HESITATION = {
  from: 0.7,
  chance: 0.25,
  maxCount: 3,
  minMs: 300,
  maxMs: 700
};

//linear interpolation
function lerp(start, end, amount) {
  return start + (end - start) * amount;
}

// Time between flickers, slowing down as the spin progresses
function baseDelay(progress) {
  if (progress <= TIMING.slowdownStart) return TIMING.fastDelay;

  const t = (progress - TIMING.slowdownStart) / (1 - TIMING.slowdownStart);
  return lerp(TIMING.fastDelay, TIMING.slowDelay, t ** TIMING.slowCurve);
}

// Adds delay randomness: more early on, less near the end
function jitter(delay, progress) {
  const amount = progress < TIMING.slowdownStart ? 0.3 : 0.1;
  return delay * (1 + (Math.random() * 2 - 1) * amount);
}

function teaseChanceAt(progress) {
  const stage = TEASE_STAGES.find(s => progress >= s.from);
  return stage ? stage.chance : 0;
}

// Shows a value with a rarity class such as "value rarity-rare"
function showEntry(element, text, rarity) {
  element.textContent = text;
  element.className = rarity && RARITIES[rarity]
    ? `value rarity-${rarity}`
    : "value";
}

function toSavedResult(result) {
  const hasResult = Boolean(result?.rarity);
  return {
    name: hasResult ? result.name : "Nothing",
    rarity: hasResult ? result.rarity : null,
    savedAt: new Date().toISOString()
  };
}

// Cosmetic flicker only. It never changes the saved result.
function randomFlash(reel, teaseEntries, progress, fromIndex) {
  if (isStatReel(reel)) {
    return statFlash(reel, progress, fromIndex);
  }

  const teaseChance = teaseChanceAt(progress);
  if (teaseEntries.length > 0 && Math.random() < teaseChance) {
    const entry = pickRandom(teaseEntries);
    return { text: entry.name, rarity: entry.rarity };
  }

  const entries = entriesForRarity(reel.category, rollRarity());
  if (entries.length === 0) {
    return { text: "Nothing", rarity: null };
  }

  const entry = pickRandom(entries);
  return { text: entry.name, rarity: entry.rarity };
}

function revealResult(reel, saved) {
  setTimeout(() => {
    showEntry(reel.valueEl, saved.name, saved.rarity);
    reel.card.dataset.rarity = saved.rarity ?? "none";
    reel.card.classList.add("landed");
    finishSpinVisuals(reel);
    setTimeout(() => reel.card.classList.remove("landed"), 600);
  }, TIMING.landPauseMs);
}

function startSpinVisuals(reel) {
  reel.button.disabled = true;
  reel.card.classList.add("spinning");
  spinsInProgress++;
  renderTurn();
}

function finishSpinVisuals(reel) {
  spinsInProgress--;
  reel.card.classList.remove("spinning");
  renderTurn();
}

// Runs the flicker animation, then reveals the saved result
function animate(reel, saved, { duration, teaseEntries, fromIndex }) {
  const start = performance.now();
  let hesitations = 0;

  const tick = () => {
    const elapsed = performance.now() - start;
    const progress = Math.min(elapsed / duration, 1);

    if (progress >= 1) {
      revealResult(reel, saved);
      return;
    }

    const flash = randomFlash(reel, teaseEntries, progress, fromIndex);
    showEntry(reel.valueEl, flash.text, flash.rarity);

    let delay = jitter(baseDelay(progress), progress);

    const canHesitate =
      progress >= HESITATION.from &&
      hesitations < HESITATION.maxCount &&
      Math.random() < HESITATION.chance;

    if (canHesitate) {
      hesitations++;
      delay += lerp(HESITATION.minMs, HESITATION.maxMs, Math.random());
    }

    // Never schedule past the end of the spin
    const wait = Math.max(Math.min(delay, duration - elapsed), 0);
    setTimeout(tick, wait);
  };

  tick();
}


function spinReel(reel) {
  const savedResults = loadLastResults();
  if (!canSpin(reel, savedResults)) return;

  const statReel = isStatReel(reel);
  const fromIndex = statReel ? currentStatIndex(reel, savedResults) : -1;

  // Decide the outcome before anything visible happens
  const saved = statReel
    ? rollStatResult(reel, savedResults)
    : toSavedResult(rollCategory(reel.category));

  const key = resultKey(reel.universeId, reel.category.id);
  if (!saveLastResult(key, saved)) {
    window.alert("The spin could not be saved, so it was not started.");
    return;
  }

  markSpun(reel);
  startSpinVisuals(reel);

  animate(reel, saved, {
    duration: lerp(TIMING.minMs, TIMING.maxMs, Math.random()),
    teaseEntries: statReel ? [] : entriesAtOrAbove(reel.category, TEASE_MIN_RARITY),
    fromIndex
  });
}



















// Find the page elements.
const reelsContainer = document.getElementById("reels");
const categoryTabs = document.getElementById("category-tabs");
categoryTabs.setAttribute("role", "tablist");

// Create one reusable dialog for showing a category's possible results.
const infoDialog = document.createElement("dialog");
infoDialog.className = "info-dialog";
infoDialog.addEventListener("click", event => {
  if (event.target === infoDialog) infoDialog.close();
});

const dialogContent = document.createElement("div");
dialogContent.className = "info-dialog-content";

const dialogTitle = document.createElement("h2");
dialogTitle.tabIndex = -1;

const resultsList = document.createElement("ul");
resultsList.className = "possible-results";

const closeButton = document.createElement("button");
closeButton.type = "button";
closeButton.className = "info-close";
closeButton.textContent = "Close";
closeButton.addEventListener("click", () => infoDialog.close());

dialogContent.append(dialogTitle, resultsList, closeButton);
infoDialog.append(dialogContent);
document.body.append(infoDialog);

function populateInfoDialog(category) {
  dialogTitle.textContent = `${category.label} results`;
  resultsList.replaceChildren();

  if (kindForCategory(category) === "stat") {
    dialogTitle.textContent = `${category.label} chances`;

    category.entries.forEach(entry => {
      const item = document.createElement("li");
      item.className = "possible-result";

      const heading = document.createElement("strong");
      heading.className = entry.rarity && RARITIES[entry.rarity]
        ? `rarity-${entry.rarity}`
        : "";
      heading.textContent = `${entry.name} - ${entry.chance}%`;

      item.append(heading);
      resultsList.append(item);
    });
  } else {
    // Show "Nothing" first, using the weights of rarities this category lacks.
    const nothingChance = Object.entries(RARITIES)
      .filter(([rarity]) => entriesForRarity(category, rarity).length === 0)
      .reduce((total, [, details]) => total + details.weight, 0);

    if (nothingChance > 0) {
      const item = document.createElement("li");
      item.textContent = `Nothing - ${nothingChance}%`;
      item.className = "possible-result nothing-result";
      resultsList.append(item);
    }

    // Show each available rarity's total chance, then its possible results.
    Object.entries(RARITIES).forEach(([rarityKey, rarity]) => {
      const entries = entriesForRarity(category, rarityKey);
      if (entries.length === 0) return;

      const item = document.createElement("li");
      item.className = "possible-result";

      const heading = document.createElement("strong");
      heading.className = `rarity-${rarityKey}`;
      heading.textContent = `${rarity.label} - ${rarity.weight}%`;

      const names = document.createElement("div");
      names.className = "possible-result-names";
      names.textContent = entries.map(entry => entry.name).join(", ");

      item.append(heading, names);
      resultsList.append(item);
    });
  }

  infoDialog.showModal();
  requestAnimationFrame(() => {
    dialogTitle.focus({ preventScroll: true });
    infoDialog.scrollTop = 0;
    dialogContent.scrollTop = 0;
    resultsList.scrollTop = 0;
  });
}

// The reels currently shown on the page.
let reels = [];

// The id of the universe whose reels are currently shown.
let currentUniverseId = null;

// Build one card for a category, showing its last saved result if there is one.
function buildReelCard(category, savedResults) {
  const card = document.createElement("div");
  card.className = "reel";

  // Put the category title and info button in a shared header row.
  const header = document.createElement("div");
  header.className = "reel-header";

  const title = document.createElement("h2");
  title.textContent = category.label;

  const infoButton = document.createElement("button");
  infoButton.type = "button";
  infoButton.className = "info-button";
  infoButton.textContent = "i";
  infoButton.addEventListener("click", () => populateInfoDialog(category));

  header.append(title, infoButton);

  // Show this category's last saved result, or a placeholder if there is none.
  const valueEl = document.createElement("div");
  valueEl.className = "value";

  const saved = savedResults[resultKey(currentUniverseId, category.id)];
  if (saved) {
    showEntry(valueEl, saved.name, saved.rarity);
  } else {
    valueEl.textContent = kindForCategory(category) === "stat" ? UNRANKED_TEXT : "--";
  }

  // Add a button that starts a spin for this category.
  const button = document.createElement("button");
  button.type = "button";
  button.className = "spin-button";
  button.textContent = "SPIN";

  const hintEl = document.createElement("div");
  hintEl.className = "next-rank-hint";

  card.append(header, valueEl, hintEl, button);

  return { category, card, valueEl, hintEl, button, universeId: currentUniverseId };
}

// Return the kind of a category, or "other" if it has none.
function kindForCategory(category) {
  return typeof category.kind === "string" && category.kind.trim()
    ? category.kind.trim()
    : "other";
}

// Whether a reel uses the stat mechanic (a chance to move up one rank).
function isStatReel(reel) {
  return kindForCategory(reel.category) === "stat";
}

// Index of the reel's current rank in its ladder. -1 means no rank yet.
function currentStatIndex(reel, savedResults = loadLastResults()) {
  const saved = savedResults[resultKey(reel.universeId, reel.category.id)];
  if (!saved?.entryId) return -1;
  return reel.category.entries.findIndex(entry => entry.id === saved.entryId);
}

// One roll to reach the next rank. The chance belongs to the rank being reached.
function rollStatResult(reel, savedResults = loadLastResults()) {
  const ladder = reel.category.entries;
  const index = currentStatIndex(reel, savedResults);
  const next = ladder[index + 1];
  const evolved = Boolean(next) && rollChance(next.chance);
  const target = evolved ? next : ladder[index];

  return {
    name: target?.name ?? UNRANKED_TEXT,
    entryId: target?.id ?? null,
    rarity: target?.rarity ?? null,
    evolved,
    savedAt: new Date().toISOString()
  };
}

// True when a stat reel is on the last rank, so no evolution is possible.
function isMaxedStat(reel, savedResults = loadLastResults()) {
  if (!isStatReel(reel)) return false;
  return currentStatIndex(reel, savedResults) >= reel.category.entries.length - 1;
}

// True when a reel can be spun right now.
function canSpin(reel, savedResults = loadLastResults()) {
  return !hasSpun(reel)
    && !isMaxedStat(reel, savedResults)
    && !reel.card.classList.contains("spinning");
}

// Flicker between the rank held before the spin and the next rank.
function statFlash(reel, progress, fromIndex) {
  const ladder = reel.category.entries;
  const current = ladder[fromIndex];
  const next = ladder[fromIndex + 1];

  const showNext = Boolean(next) && Math.random() < 0.3 + 0.4 * progress;
  if (showNext) return { text: next.name, rarity: next.rarity };
  if (current) return { text: current.name, rarity: current.rarity };
  return { text: UNRANKED_TEXT, rarity: null };
}

// Show the next rank and its chance under a stat reel's current rank.
// While spinning, keep the existing text so the saved outcome isn't revealed early.
function updateStatHint(reel, savedResults = loadLastResults()) {
  if (!isStatReel(reel)) {
    reel.hintEl.textContent = "";
    return;
  }
  if (reel.card.classList.contains("spinning")) return;

  const next = reel.category.entries[currentStatIndex(reel, savedResults) + 1];
  reel.hintEl.textContent = next
    ? `Next: ${next.name} (${next.chance}%)`
    : "Max rank";
}

// Build the category-kind tabs and show the first kind.
function buildTabs(reelList) {
  const kinds = [...new Set(reelList.map(reel => kindForCategory(reel.category)))];

  categoryTabs.replaceChildren();

  function selectKind(selectedKind) {
    reelList.forEach(reel => {
      reel.card.style.display =
        kindForCategory(reel.category) === selectedKind ? "" : "none";
    });

    for (const tab of categoryTabs.children) {
      const selected = tab.dataset.kind === selectedKind;
      tab.tabIndex = selected ? 0 : -1;
      tab.setAttribute("aria-selected", String(selected));
    }
  }

  for (const kind of kinds) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.role = "tab";
    tab.textContent = kind.charAt(0).toUpperCase() + kind.slice(1);
    tab.dataset.kind = kind;
    tab.addEventListener("click", () => selectKind(kind));
    categoryTabs.append(tab);
  }

  if (kinds.length > 0) selectKind(kinds[0]);
}

// Remove the old reels and create one card per category in the given list.
function buildReels(categories) {
  reelsContainer.replaceChildren();

  const savedResults = loadLastResults();

  reels = categories.map(category => {
    const reel = buildReelCard(category, savedResults);
    reelsContainer.append(reel.card);
    return reel;
  });

  buildTabs(reels);

  reels.forEach(reel => {
    reel.button.addEventListener("click", () => spinReel(reel));
  });
}

let turnState = loadTurnState();

let spinsInProgress = 0;

function hasSpun(reel) {
  return turnState.spent.includes(resultKey(reel.universeId, reel.category.id));
}

function markSpun(reel) {
  const key = resultKey(reel.universeId, reel.category.id);
  if (!turnState.spent.includes(key)) turnState.spent.push(key);
  saveTurnState(turnState);
}

const turnBar = document.getElementById("turn-bar");

const turnLabel = document.createElement("strong");

const nextTurnButton = document.createElement("button");
nextTurnButton.type = "button";
nextTurnButton.className = "next-turn-button";
nextTurnButton.textContent = "Next turn";

turnBar.append(turnLabel, nextTurnButton);

function renderTurn() {
  const savedResults = loadLastResults();

  turnLabel.textContent = `Turn ${turnState.turn}`;

  reels.forEach(reel => {
    reel.button.disabled = !canSpin(reel, savedResults);
    updateStatHint(reel, savedResults);
  });

  nextTurnButton.disabled = spinsInProgress > 0;
}

function nextTurn() {
  if (spinsInProgress > 0) return;

  const savedResults = loadLastResults();
  const remaining = reels.filter(
    reel => !hasSpun(reel) && !isMaxedStat(reel, savedResults)
  );

  if (remaining.length > 0) {
    const names = remaining.map(reel => reel.category.label).join(", ");
    const proceed = window.confirm(
      `These categories haven't been spun this turn: ${names}.\n\nPass the turn anyway?`
    );
    if (!proceed) return;
  }

  turnState = { turn: turnState.turn + 1, spent: [] };
  saveTurnState(turnState);
  renderTurn();
}

nextTurnButton.addEventListener("click", nextTurn);

const gameStart = window.GAME_START;

if (!gameStart?.universeData?.GAME_DATA) {
  throw new Error("No starting-menu selection was provided to spin.js.");
}

currentUniverseId = gameStart.universeId;

const playerInfo = document.getElementById("player-info");
if (playerInfo) {
  playerInfo.textContent = `${gameStart.playerName} ${gameStart.originName}`;
}

// origin is chosen in the menu, so it isn't shown as a spin reel.
const spinCategories = gameStart.universeData.GAME_DATA.filter(
  category => category.kind !== "origin"
);

buildReels(spinCategories);
renderTurn();