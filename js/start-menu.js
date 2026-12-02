import { savePlayer, loadPlayer, DATA_PATH } from "./storage.js";
import {UNIVERSES} from "./storage.js";

//html elements
const main = document.querySelector("main");

const menu = document.createElement("form");
menu.id = "start-menu";
menu.noValidate = true;
menu.innerHTML =`
  <h1>Character Creation</h1>

  <label for="player-name">First name</label>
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

//helpers
const universesById = new Map(UNIVERSES.map(u => [u.id, u]));

function getOrigins(universeData) {
  const category = universeData?.GAME_DATA?.find(c => c.kind === "origin");
  return Array.isArray(category?.entries) ? category.entries : [];
}

async function fetchUniverse(universeId) {
  const url = `${DATA_PATH}/universes/${universeId}.json`;
  console.log("Fetching universe:", url);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load ${url}: HTTP ${response.status}`);
  }
  const data = await response.json();
  if (!Array.isArray(data?.GAME_DATA)) {
    throw new Error(`${url} has no GAME_DATA array.`);
  }
  return data;
}
//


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

//create origin button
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

//display the origin buttons
function renderOriginChoices(origins) {
  originOptions.replaceChildren();
  selectedOrigin = null;

  for (const origin of origins) {
    const button = makeOriginButton(origin.name, origin.description, 
    clickedButton => {
      selectedOrigin = origin;
      setSelectedButton(clickedButton);
    });

    originOptions.append(button);
  }
}

//Load universe
async function loadUniverse() {
  const requestId = ++loadSequence;
  selectedUniverseData = null;
  selectedOrigin = null;
  startButton.disabled = true;
  errorMessage.textContent = "";

  const universe = universesById.get(universeSelect.value);
  if (!universe) {
    originOptions.replaceChildren();
    errorMessage.textContent = "Choose a universe.";
    return;
  }

  const loadingMessage = document.createElement("p");
  loadingMessage.textContent = "Loading origins…";
  originOptions.replaceChildren(loadingMessage);

  try {
    const universeData = await fetchUniverse(universe.id);
    if (requestId !== loadSequence) return; // a newer selection superseded this one

    selectedUniverseData = universeData;
    renderOriginChoices(getOrigins(universeData));
    startButton.disabled = false;
  } catch (error) {
    if (requestId !== loadSequence) return;
    console.error("Could not load universe:", error);
    originOptions.replaceChildren();
    errorMessage.textContent = "Could not load this universe.";
  }
}

//launch the game
async function launchGame(profile, universeData) {
  window.GAME_START = {//setup game files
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

//try to start from a saved profile
async function startFromSavedProfile() {
  const profile = loadPlayer();
  const universe = profile ? universesById.get(profile.universeId) : undefined;

  if (profile?.playerName && universe) {
    try {
      const universeData = await fetchUniverse(universe.id);
      const savedOrigin = getOrigins(universeData).find(
        origin => origin.id === profile.originId
      );

      // A saved origin must still exist in the selected universe.
      if (savedOrigin) {
        const savedProfile = {
          playerName: profile.playerName,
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
  if (profile?.playerName) {
    nameInput.value = profile.playerName;
  }

  if (universe) {
    universeSelect.value = universe.id;
  }

  await loadUniverse();
}

//reload origins when the selected universe changes
universeSelect.addEventListener("change", () => loadUniverse());

//start the game when the form is submitted
menu.addEventListener("submit", async event => {
  event.preventDefault();
  errorMessage.textContent = "";

  const playerName = nameInput.value.trim();
  const universe = UNIVERSES.find(
    item => item.id === universeSelect.value
  );

  if (!playerName || !universe || !selectedUniverseData || selectedOrigin === null) {
    errorMessage.textContent =
      "Enter your name, choose a universe, and choose an origin.";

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