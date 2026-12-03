import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase-config.js";
import { mountDocumentAssistant } from "./document-assistant.js";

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
const syncStatus = document.querySelector("#syncStatus");
const accountName = document.querySelector("#accountName");
const accountEmail = document.querySelector("#accountEmail");
const trashList = document.querySelector("#trashList");
const trashEmptyState = document.querySelector("#trashEmptyState");
const trashPageFeedback = document.querySelector("#trashPageFeedback");
let supabaseClient = null;
let activeUserId = null;
let loadingTrashUserId = null;
let loadedTrashUserId = null;

const configIsReady = SUPABASE_URL.startsWith("https://")
  && !SUPABASE_URL.includes("YOUR-PROJECT")
  && SUPABASE_PUBLISHABLE_KEY.length > 20
  && !SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE");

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

const setSyncState = (state, message) => {
  syncStatus.dataset.state = state;
  syncStatus.querySelector(".sync-copy small").textContent = message;
  syncStatus.setAttribute("aria-label", `Cloud storage status: ${message.toLowerCase()}`);
};

const setTrashFeedback = (message, isError = false) => {
  trashPageFeedback.textContent = message;
  trashPageFeedback.dataset.error = String(isError);
};

const updateTrashEmptyState = () => {
  trashEmptyState.hidden = Boolean(trashList.querySelector(".trash-entry"));
};

const performTrashAction = async (record, action, entry) => {
  const actionButtons = [...entry.querySelectorAll("button")];
  if (action === "delete" && !window.confirm(`Permanently delete "${record.title}"? This cannot be undone.`)) return;

  const userIdAtAction = activeUserId;
  actionButtons.forEach((button) => { button.disabled = true; });
  setTrashFeedback("");
  setSyncState("syncing", action === "restore" ? "Restoring..." : "Deleting...");

  try {
    let request = supabaseClient.from(record.kind === "character" ? "characters" : "journals");
    request = action === "restore"
      ? request.update({ deleted_at: null })
      : request.delete();
    const { error } = await request
      .eq("id", record.id)
      .eq("user_id", userIdAtAction)
      .select("id")
      .single();
    if (error) throw error;
    if (activeUserId !== userIdAtAction) return;

    entry.remove();
    updateTrashEmptyState();
    setSyncState("synced", "Connected");
    setTrashFeedback(action === "restore"
      ? `"${record.title}" was restored.`
      : `"${record.title}" was permanently deleted.`);
  } catch (error) {
    if (activeUserId !== userIdAtAction) return;
    console.error(`Could not ${action === "restore" ? "restore" : "permanently delete"} Trash item:`, error);
    setSyncState("error", action === "restore" ? "Could not restore item" : "Could not delete item");
    setTrashFeedback(`Could not ${action === "restore" ? "restore" : "permanently delete"} "${record.title}". Check your connection and try again.`, true);
  } finally {
    actionButtons.forEach((button) => { button.disabled = false; });
  }
};

const createTrashEntry = (record) => {
  const isCharacter = record.kind === "character";
  const title = isCharacter ? record.name : record.title;
  const typeLabel = isCharacter ? "Character" : "Journal entry";
  const deletedDate = new Date(record.deleted_at);
  const dateLabel = Number.isNaN(deletedDate.getTime())
    ? "Recently"
    : deletedDate.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const entryRecord = { id: record.id, kind: record.kind, title };
  const entry = document.createElement("article");
  entry.className = "trash-entry";
  const copy = document.createElement("div");
  copy.className = "trash-entry-copy";
  const type = document.createElement("span");
  type.className = "trash-entry-type";
  type.textContent = typeLabel;
  const heading = document.createElement("h3");
  heading.textContent = title;
  const date = document.createElement("p");
  date.textContent = `Moved to Trash ${dateLabel}`;
  copy.append(type, heading, date);

  const actions = document.createElement("div");
  actions.className = "trash-entry-actions";
  const restoreButton = document.createElement("button");
  restoreButton.className = "trash-action-button";
  restoreButton.type = "button";
  restoreButton.textContent = "Restore";
  restoreButton.setAttribute("aria-label", `Restore ${title}`);
  restoreButton.addEventListener("click", () => { void performTrashAction(entryRecord, "restore", entry); });
  const deleteButton = document.createElement("button");
  deleteButton.className = "trash-action-button trash-permanent-button";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete permanently";
  deleteButton.setAttribute("aria-label", `Permanently delete ${title}`);
  deleteButton.addEventListener("click", () => { void performTrashAction(entryRecord, "delete", entry); });
  actions.append(restoreButton, deleteButton);
  entry.append(copy, actions);
  return entry;
};

const loadTrash = async (userId) => {
  if (!trashList || loadingTrashUserId === userId || loadedTrashUserId === userId) return;
  loadingTrashUserId = userId;
  setSyncState("syncing", "Loading Trash...");
  setTrashFeedback("");
  trashEmptyState.hidden = true;

  try {
    const [charactersResult, journalsResult] = await Promise.all([
      supabaseClient.from("characters").select("id, name, deleted_at").eq("user_id", userId).not("deleted_at", "is", null).order("deleted_at", { ascending: false }),
      supabaseClient.from("journals").select("id, title, deleted_at").eq("user_id", userId).not("deleted_at", "is", null).order("deleted_at", { ascending: false }),
    ]);
    if (activeUserId !== userId) return;
    if (charactersResult.error) throw charactersResult.error;
    if (journalsResult.error) throw journalsResult.error;

    const records = [
      ...(charactersResult.data || []).map((record) => ({ ...record, kind: "character" })),
      ...(journalsResult.data || []).map((record) => ({ ...record, kind: "journal" })),
    ].sort((first, second) => new Date(second.deleted_at).getTime() - new Date(first.deleted_at).getTime());
    trashList.querySelectorAll(".trash-entry").forEach((entry) => entry.remove());
    records.forEach((record) => trashList.insertBefore(createTrashEntry(record), trashEmptyState));
    updateTrashEmptyState();
    loadedTrashUserId = userId;
    setSyncState("synced", "Connected");
  } catch (error) {
    if (activeUserId !== userId) return;
    console.error("Could not load Trash:", error);
    const trashSchemaMissing = error?.code === "42703" && error.message?.includes("deleted_at");
    setSyncState("error", trashSchemaMissing ? "Schema update needed" : "Could not load Trash");
    setTrashFeedback(trashSchemaMissing
      ? "Trash needs the updated supabase-schema.sql. Run it in the Supabase SQL Editor, then reload this page."
      : "Could not load Trash. Check your connection and try again.", true);
  } finally {
    if (loadingTrashUserId === userId) loadingTrashUserId = null;
  }
};

const showSignedOut = () => {
  activeUserId = null;
  loadingTrashUserId = null;
  loadedTrashUserId = null;
  appShell.hidden = true;
  authScreen.hidden = false;
  authPassword.value = "";
  setSyncState("disconnected", "Not connected");
};

const showSignedIn = (user) => {
  activeUserId = user.id;
  authScreen.hidden = true;
  appShell.hidden = false;
  accountName.textContent = user.email?.split("@")[0] || "Your account";
  accountEmail.textContent = user.email || "Sign out";
  document.querySelector(".avatar-you").textContent = (user.email?.charAt(0) || "K").toUpperCase();
  setSyncState("synced", "Connected");
  if (trashList) void loadTrash(user.id);
};

sidebarToggle.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("is-collapsed");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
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
    else showAuthMessage("Signed in.");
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
    else showAuthMessage("Account created.");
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
    authConfigNotice.textContent = "Finish Supabase setup: add your project URL and publishable key in supabase-config.js.";
    return;
  }
  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    supabaseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    mountDocumentAssistant(supabaseClient);
    setAuthControlsDisabled(false);
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        showSignedOut();
        return;
      }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        showSignedIn(session.user);
      }
    });
  } catch (error) {
    console.error("Could not load the Supabase client:", error);
    authConfigNotice.hidden = false;
    authConfigNotice.textContent = "Could not load Supabase. Check your internet connection and reload the page.";
  }
};

void initializeSupabase();
