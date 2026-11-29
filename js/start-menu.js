import { savePlayer, loadPlayer, UNIVERSE_PATH } from "./storage.js";
import {UNIVERSES} from "./storage.js";

//html elements
const main = document.querySelector("main");

const menu = document.createElement("form");
menu.id = "start-menu";
menu.noValidate = true;
menu.innerHTML =`
  <h1>Character Creation</h1>

  <label for="player-name">Name</label>
  <input
    id="player-name"
    name="playerName"
    type="text"
    maxlength="30"
    required
    autocomplete="nickname"
    placeholder="Enter your name"
  >

  <label for="universe-select">Universe</label>
  <select id="universe-select" name="universe" required></select>

  <span id="origin-label">Choose an origin</span>
  <div id="origin-options"></div>

  <p id="start-error"></p>
  <button id="start-button" type="submit" disabled>Start game</button>
`;
document.body.prepend(menu);//add form to html

//elements of the form
const nameInput = menu.querySelector("#player-name");
const universeSelect = menu.querySelector("#universe-select");
const originOptions = menu.querySelector("#origin-options");
const errorMessage = menu.querySelector("#start-error");
const startButton = menu.querySelector("#start-button");

//selection and loading request
let selectedUniverseData = null;
let selectedOrigin = null;
let loadSequence = 0;

//adds universes to the dropdown
for (const universe of UNIVERSES) {
  universeSelect.add(new Option(universe.label, universe.id));
}

//Updates which origin button is selected
function setSelectedButton(selectedButton) {
  for (const button of originOptions.querySelectorAll(".origin-choice")) {
    button.setAttribute("aria-pressed", String(button === selectedButton));
  }
}


function makeOriginButton(name, description, onSelect) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "origin-choice";
  button.setAttribute("aria-pressed", "false");

  const title = document.createElement("span");
  title.className = "origin-choice-name";
  title.textContent = name;

  const details = document.createElement("span");
  details.className = "origin-choice-description";
  details.textContent = description || "No description provided.";

  button.append(title, details);
  button.addEventListener("click", () => onSelect(button));

  return button;
}

function renderOriginChoices(origins, preferredOriginId = null) {
  originOptions.replaceChildren();
  selectedOrigin = null;

  for (const origin of origins) {
    const button = makeOriginButton(origin.name, origin.description, clickedButton => {
      selectedOrigin = origin;
      setSelectedButton(clickedButton);
    });

    originOptions.append(button);

    if (origin.id === preferredOriginId) {
      selectedOrigin = origin;
      setSelectedButton(button);
    }
  }
}

async function loadUniverse(preferredOriginId = null) {
  const requestId = ++loadSequence;

  selectedUniverseData = null;
  selectedOrigin = null;
  startButton.disabled = true;
  errorMessage.textContent = "";

  const loadingMessage = document.createElement("p");
  loadingMessage.textContent = "Loading origins…";
  originOptions.replaceChildren(loadingMessage);

  const universe = UNIVERSES.find(
    item => item.id === universeSelect.value
  );

  if (!universe) {
    errorMessage.textContent = "Choose a universe.";
    return;
  }

  try {
    //Universe loading
    const response = await fetch(`${UNIVERSE_PATH}${universe.id}.json`);
    if (!response.ok) {
      throw new Error(`Could not load ${`${UNIVERSE_PATH}${universe.id}.json`}: HTTP ${response.status}`);
    }
    const universeData = await response.json();
    if (requestId !== loadSequence) return;// A newer universe selection was made while this one was loading.


    if (!Array.isArray(universeData?.GAME_DATA)) {
      throw new Error("The universe file has no GAME_DATA array.");
    }
    //

    selectedUniverseData = universeData;

    const originCategory = universeData.GAME_DATA.find(
      category => category.id === "origin" || category.kind === "origin"
    );

    const origins = Array.isArray(originCategory?.entries)
      ? originCategory.entries
      : [];

    renderOriginChoices(origins, preferredOriginId);
    startButton.disabled = false;
  } catch (error) {
    if (requestId !== loadSequence) return;

    originOptions.replaceChildren();
    errorMessage.textContent =
      "Could not load this universe.";
    console.error("Universe loading failed:", error);
  }
}

async function launchGame(profile, universeData) {
  window.GAME_START = {
    ...profile,
    universeData
  };

  try {
    await import("./main.js");
    main.hidden = false;
    menu.remove();
    return true;
  } catch (error) {
    errorMessage.textContent =
      "The game could not be started. Check the browser console.";
    console.error("Game startup failed:", error);
    return false;
  }
}

async function startFromSavedProfile() {
  let profile = null;

  try {
    profile = loadPlayer();
  } catch (error) {
    console.error("Could not read the saved player profile:", error);
  }

  const universe = UNIVERSES.find(
    item => item.id === profile?.universeId
  );

  const playerName = profile?.playerName?.trim();
  const originId = profile?.originId;

  if (playerName && universe && typeof originId === "string") {
    try {
      //Universe loading
      const response = await fetch(`${UNIVERSE_PATH}${universe.id}.json`);
      if (!response.ok) {
        throw new Error(`Could not load ${`${UNIVERSE_PATH}${universe.id}.json`}: HTTP ${response.status}`);
      }
      const universeData = await response.json();
      //

      if (!Array.isArray(universeData?.GAME_DATA)) {
        throw new Error("The universe file has no GAME_DATA array.");
      }

      const originCategory = universeData.GAME_DATA.find(
        category => category.id === "origin" || category.kind === "origin"
      );

      const origins = Array.isArray(originCategory?.entries)
        ? originCategory.entries
        : [];

      const savedOrigin = origins.find(origin => origin.id === originId);

      // A saved origin must still exist in the selected universe.
      if (savedOrigin) {
        const savedProfile = {
          playerName,
          universeId: universe.id,
          universeLabel: universe.label,
          originId: savedOrigin.id,
          originName: savedOrigin.name
        };

        const started = await launchGame(savedProfile, universeData);
        if (started) return;
      }
    } catch (error) {
      console.error("Could not start from the saved profile:", error);
    }
  }

  // If auto-start isn't possible, use saved details to prefill the menu.
  if (playerName) {
    nameInput.value = playerName;
  }

  if (universe) {
    universeSelect.value = universe.id;
  }

  await loadUniverse(profile?.originId ?? null);
}

universeSelect.addEventListener("change", () => loadUniverse());

menu.addEventListener("submit", async event => {
  event.preventDefault();
  errorMessage.textContent = "";

  const playerName = nameInput.value.trim();
  const universe = UNIVERSES.find(
    item => item.id === universeSelect.value
  );

if (!playerName || !universe || !selectedUniverseData || selectedOrigin === null) {
  errorMessage.textContent =
    "Enter your name, choose a universe, and choose a origin.";

  if (!playerName) nameInput.focus();
  return;
}

  const profile = {
    playerName,
    universeId: universe.id,
    universeLabel: universe.label,
    originId: selectedOrigin.id,
    originName: selectedOrigin.name
  };

  try {
    savePlayer(profile);
  } catch (error) {
    console.error("Could not save the player profile:", error);
    errorMessage.textContent =
      "Your profile could not be saved, but the game will still try to start.";
  }

  startButton.disabled = true;
  const started = await launchGame(profile, selectedUniverseData);

  if (!started) {
    startButton.disabled = false;
  }
});

startFromSavedProfile();