const TURN_KEY = "turn-state";
const LAST_RESULTS_KEY = "last-results";
const PLAYER_KEY = "player-profile";

//config.json import
async function loadConfig() {
  const response = await fetch("./data/config.json");
  if (!response.ok) {
    throw new Error(`Could not load config.json: HTTP ${response.status}`);
  }

  const config = await response.json();
  if (!Array.isArray(config?.UNIVERSES) || !isPlainObject(config?.RARITIES)) {
    throw new Error("config.json must contain a UNIVERSES array and a RARITIES object.");
  }

  return config;
}

const config = await loadConfig();

//export config.json data
export const UNIVERSES = config.UNIVERSES;
export const UNIVERSE_PATH = "../data/universes/";
export const RARITIES = config.RARITIES;

//localStorage helpers
function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Could not save "${key}":`, error);
    return false;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function loadTurnState() {
  const saved = readJSON(TURN_KEY);

  if (
    isPlainObject(saved) &&
    Number.isInteger(saved.turn) &&
    Array.isArray(saved.spent)
  ) {
    return saved;
  }

  return { turn: 1, spent: [] };
}

export function saveTurnState(state) {
  return writeJSON(TURN_KEY, state);
}

export function loadLastResults() {
  const saved = readJSON(LAST_RESULTS_KEY);
  return isPlainObject(saved) ? saved : {};
}

export function saveLastResult(key, record) {
  const results = loadLastResults();
  results[key] = record;
  return writeJSON(LAST_RESULTS_KEY, results);
}

export function loadPlayer() {
  const saved = readJSON(PLAYER_KEY);

  if (
    isPlainObject(saved) &&
    typeof saved.playerName === "string" &&
    typeof saved.universeId === "string" &&
    typeof saved.universeLabel === "string" &&
    typeof saved.originId === "string" &&
    typeof saved.originName === "string"
  ) {
    return saved;
  }

  return null;
}

export function savePlayer(player) {
  const profile = {
    playerName: String(player.playerName ?? ""),
    universeId: String(player.universeId ?? ""),
    universeLabel: String(player.universeLabel ?? ""),
    originId: String(player.originId ?? ""),
    originName: String(player.originName ?? "")
  };

  if (!writeJSON(PLAYER_KEY, profile)) {
    throw new Error("Could not save the player profile.");
  }
}

export function resultKey(universeId, categoryId) {
  return `${universeId}:${categoryId}`;
}