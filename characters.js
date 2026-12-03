import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase-config.js";
import { mountDocumentAssistant } from "./document-assistant.js";
import { characterEditorController } from "./character-editor.js";

const authScreen = document.querySelector("#authScreen");
const authForm = document.querySelector("#authForm");
const authEmail = document.querySelector("#authEmail");
const authPassword = document.querySelector("#authPassword");
const authFeedback = document.querySelector("#authFeedback");
const authConfigNotice = document.querySelector("#authConfigNotice");
const signInButton = document.querySelector("#signInButton");
const signUpButton = document.querySelector("#signUpButton");
const appShell = document.querySelector(".app-shell");
const sidebar = document.querySelector("#sidebar");
const sidebarToggle = document.querySelector("#sidebarToggle");
const characterHome = document.querySelector("#characterHome");
const characterEditor = document.querySelector("#characterEditor");
const characterGrid = document.querySelector("#characterGrid");
const characterName = document.querySelector("#characterName");
const characterSaveStatus = document.querySelector("#characterSaveStatus");
const trashCharacterButton = document.querySelector("#trashCharacter");
const characterPageFeedback = document.querySelector("#characterPageFeedback");
const breadcrumbCurrent = document.querySelector("#breadcrumbCurrent");
const syncStatus = document.querySelector("#syncStatus");
const accountName = document.querySelector("#accountName");
const accountEmail = document.querySelector("#accountEmail");
const searchInput = document.querySelector("#characterSearch");
let supabaseClient = null;
let activeUserId = null;
let activeCharacterCard = null;

const configIsReady = SUPABASE_URL.startsWith("https://")
  && !SUPABASE_URL.includes("YOUR-PROJECT")
  && SUPABASE_PUBLISHABLE_KEY.length > 20
  && !SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE");

const setSyncState = (state, message) => {
  syncStatus.dataset.state = state;
  syncStatus.querySelector(".sync-copy small").textContent = message;
  syncStatus.setAttribute("aria-label", `Cloud storage status: ${message.toLowerCase()}`);
};

const showAuthMessage = (message, isError = false) => {
  authFeedback.textContent = message;
  authFeedback.dataset.error = String(isError);
};

authForm.addEventListener("invalid", () => {
  if (!authEmail.validity.valid) {
    showAuthMessage(authEmail.validity.valueMissing ? "Enter your email address." : "Enter a valid email address.", true);
  } else if (!authPassword.validity.valid) {
    showAuthMessage("Enter your password.", true);
  }
}, true);

const setAuthControlsDisabled = (disabled) => {
  authForm.querySelectorAll("input, button").forEach((control) => { control.disabled = disabled; });
};

const setAuthBusy = (busy) => {
  signInButton.disabled = busy;
  signUpButton.disabled = busy;
};

const updateCharacterCard = (card, record) => {
  card.dataset.id = record.id;
  card.dataset.name = record.name;
  card.dataset.description = record.description || "";
  card.dataset.blocks = JSON.stringify(record.blocks || []);
  card.dataset.settings = JSON.stringify(record.settings || {});
  card.dataset.createdAt = record.created_at || "";
  card.dataset.searchable = `${record.name} ${record.description || ""}`.toLowerCase();
  card.setAttribute("aria-label", `Open character ${record.name}`);
  card.querySelector(".portrait-initial").textContent = record.name.charAt(0).toUpperCase();
  card.querySelector(".character-info h3").textContent = record.name;
  card.querySelector(".character-info p").textContent = record.description?.trim() || "new to your world";
};

const showCharacterList = () => {
  characterEditor.hidden = true;
  characterHome.hidden = false;
  appShell.classList.remove("is-editor-open");
  breadcrumbCurrent.textContent = "Characters";
};

const createCharacterCard = (record) => {
  document.querySelector(".character-empty-state")?.remove();
  characterGrid.classList.remove("is-empty");
  const card = document.createElement("article");
  card.className = "character-card";
  card.innerHTML = '<div class="character-portrait portrait-new"><span class="portrait-initial"></span><span class="portrait-sparkle">✦</span></div><div class="character-info"><h3></h3><p></p><div class="character-tags"><span>Unsorted</span></div></div>';
  updateCharacterCard(card, record);
  connectCharacterCard(card);
  characterGrid.append(card);
  return card;
};

const resetCharacterView = () => {
  characterGrid.querySelectorAll(".character-card").forEach((card) => card.remove());
  document.querySelector(".character-empty-state")?.remove();
  const emptyState = document.createElement("div");
  emptyState.className = "empty-state character-empty-state";
  emptyState.innerHTML = '<span class="empty-state-icon" aria-hidden="true">✦</span><div><h3>No characters yet</h3><p>Bring someone new into your world when you are ready.</p></div>';
  characterGrid.prepend(emptyState);
  characterGrid.classList.add("is-empty");
  characterPageFeedback.textContent = "";
  searchInput.value = "";
  activeCharacterCard = null;
  characterEditorController.reset();
  showCharacterList();
};

const clearAuthentication = () => {
  activeUserId = null;
  resetCharacterView();
  appShell.hidden = true;
  authScreen.hidden = false;
  authPassword.value = "";
  setSyncState("disconnected", "Not connected");
};

const connectCharacterCard = (card) => {
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.addEventListener("click", () => openCharacterEditor(card));
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openCharacterEditor(card);
    }
  });
};

const loadCharacters = async (user) => {
  activeUserId = user.id;
  accountEmail.textContent = user.email || "Signed in";
  accountName.textContent = user.email?.split("@")[0] || "Your account";
  document.querySelector(".avatar-you").textContent = (user.email?.charAt(0) || "K").toUpperCase();
  authScreen.hidden = true;
  appShell.hidden = false;
  resetCharacterView();
  setSyncState("syncing", "Loading...");

  try {
    const { data, error } = await supabaseClient
      .from("characters")
      .select("id, name, description, blocks, settings, created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (activeUserId !== user.id) return;
    if (error) throw error;

    const cardsById = new Map();
    data.forEach((record) => cardsById.set(record.id, createCharacterCard(record)));
    setSyncState("synced", "Connected");

    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      createNewCharacter();
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.has("id")) {
      const card = cardsById.get(params.get("id"));
      if (card) {
        openCharacterEditor(card);
        window.history.replaceState({}, "", window.location.pathname);
      } else {
        characterPageFeedback.textContent = "That character could not be found.";
      }
    }
  } catch (error) {
    if (activeUserId !== user.id) return;
    console.error("Could not load characters:", error);
    setSyncState("error", "Could not load");
    characterPageFeedback.textContent = "Could not load your characters. Run the updated supabase-schema.sql to add character profile pages, settings, and Trash support, then try again.";
  }
};

const openCharacterEditor = (card = null) => {
  if (card && card !== activeCharacterCard) {
    characterEditorController.open({
      id: card.dataset.id,
      name: card.dataset.name,
      description: card.dataset.description,
      blocks: JSON.parse(card.dataset.blocks || "[]"),
      settings: JSON.parse(card.dataset.settings || "{}"),
      created_at: card.dataset.createdAt,
    });
  } else if (!card) {
    characterEditorController.open(null);
  }
  activeCharacterCard = card;
  trashCharacterButton.hidden = !card;
  characterHome.hidden = true;
  characterEditor.hidden = false;
  appShell.classList.add("is-editor-open");
  breadcrumbCurrent.textContent = card ? "Edit character" : "New character";
  characterSaveStatus.textContent = "";
};

const createNewCharacter = () => {
  activeCharacterCard = null;
  openCharacterEditor();
};

const returnToCharacters = () => {
  showCharacterList();
};

sidebarToggle.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("is-collapsed");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
});

document.querySelector("#backToCharacters").addEventListener("click", returnToCharacters);

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLowerCase();
  characterGrid.querySelectorAll(".character-card").forEach((card) => {
    card.hidden = query !== "" && !card.dataset.searchable.includes(query);
  });
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && characterEditor.hidden) {
    event.preventDefault();
    searchInput.focus();
  }
});

document.querySelector("#saveCharacter").addEventListener("click", async () => {
  if (!characterName.value.trim()) {
    characterName.reportValidity();
    return;
  }
  if (!characterEditorController.validate()) return;
  const payload = characterEditorController.payload();

  const saveButton = document.querySelector("#saveCharacter");
  saveButton.disabled = true;
  trashCharacterButton.disabled = true;
  characterSaveStatus.textContent = "Saving to cloud...";
  setSyncState("syncing", "Saving...");
  try {
    const record = { ...payload, user_id: activeUserId };
    const request = activeCharacterCard
      ? supabaseClient.from("characters").update(record).eq("id", activeCharacterCard.dataset.id).select("id, name, description, blocks, settings, created_at").single()
      : supabaseClient.from("characters").insert(record).select("id, name, description, blocks, settings, created_at").single();
    const { data, error } = await request;
    if (error) throw error;

    const card = activeCharacterCard || createCharacterCard(data);
    updateCharacterCard(card, data);
    if (activeCharacterCard) characterGrid.prepend(card);
    characterEditorController.saved(data);
    activeCharacterCard = null;
    characterSaveStatus.textContent = "";
    setSyncState("synced", "Connected");
    showCharacterList();
  } catch (error) {
    console.error("Could not save character:", error);
    characterSaveStatus.textContent = "Could not save";
    setSyncState("error", "Sync failed");
  } finally {
    saveButton.disabled = false;
    trashCharacterButton.disabled = false;
  }
});

trashCharacterButton.addEventListener("click", async () => {
  if (!activeCharacterCard) return;
  const characterId = activeCharacterCard.dataset.id;
  const characterLabel = activeCharacterCard.dataset.name || "this character";
  if (!window.confirm(`Move "${characterLabel}" to Trash? You can restore it later. Unsaved edits will be discarded.`)) return;

  const saveButton = document.querySelector("#saveCharacter");
  saveButton.disabled = true;
  trashCharacterButton.disabled = true;
  characterSaveStatus.textContent = "Moving to Trash...";
  setSyncState("syncing", "Moving to Trash...");
  try {
    const { error } = await supabaseClient
      .from("characters")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", characterId)
      .eq("user_id", activeUserId)
      .select("id")
      .single();
    if (error) throw error;
    window.location.href = "trash.html";
  } catch (error) {
    console.error("Could not move character to Trash:", error);
    characterSaveStatus.textContent = "Could not move to Trash";
    setSyncState("error", "Could not move to Trash");
    characterPageFeedback.textContent = "Could not move this character to Trash. Check your connection and try again.";
  } finally {
    saveButton.disabled = false;
    trashCharacterButton.disabled = false;
  }
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;
  setAuthBusy(true);
  showAuthMessage("Signing in...");
  try {
    const { error } = await supabaseClient.auth.signInWithPassword({
      email: authEmail.value.trim(),
      password: authPassword.value,
    });
    if (error) showAuthMessage(error.message, true);
    else showAuthMessage("Signed in. Loading your characters...");
  } catch (error) {
    console.error("Could not sign in:", error);
    showAuthMessage("Sign-in request failed. Check your connection and try again.", true);
  } finally {
    setAuthBusy(false);
  }
});

signUpButton.addEventListener("click", async () => {
  if (!authForm.reportValidity() || !supabaseClient) return;
  if (authPassword.value.length < 8) {
    showAuthMessage("Your password must be at least 8 characters to create an account.", true);
    return;
  }
  setAuthBusy(true);
  showAuthMessage("Creating your account...");
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email: authEmail.value.trim(),
      password: authPassword.value,
    });
    if (error) showAuthMessage(error.message, true);
    else if (!data.session) showAuthMessage("Check your email to confirm your account, then sign in.");
    else showAuthMessage("Account created. Loading your characters...");
  } catch (error) {
    console.error("Could not create account:", error);
    showAuthMessage("Account request failed. Check your connection and try again.", true);
  } finally {
    setAuthBusy(false);
  }
});

document.querySelector("#signOutButton").addEventListener("click", async () => {
  setSyncState("syncing", "Signing out...");
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      console.error("Could not sign out:", error);
      setSyncState("error", "Could not sign out");
    }
  } catch (error) {
    console.error("Could not sign out:", error);
    setSyncState("error", "Could not sign out");
  }
});

const initializeSupabase = async () => {
  setAuthControlsDisabled(true);
  if (!configIsReady) {
    authConfigNotice.hidden = false;
    authConfigNotice.textContent = "Finish Supabase setup: add your project URL and publishable key in supabase-config.js, then apply supabase-schema.sql in your project.";
    return;
  }
  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    mountDocumentAssistant(supabaseClient);
    setAuthControlsDisabled(false);
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        clearAuthentication();
        showAuthMessage("");
        return;
      }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") {
        window.setTimeout(() => {
          if (activeUserId !== session.user.id) void loadCharacters(session.user);
        }, 0);
      }
    });
  } catch (error) {
    console.error("Could not load the Supabase client:", error);
    authConfigNotice.hidden = false;
    authConfigNotice.textContent = "Could not load Supabase. Check your internet connection and reload the page.";
  }
};

void initializeSupabase();
