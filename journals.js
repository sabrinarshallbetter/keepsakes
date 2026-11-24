import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase-config.js";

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
const journalHome = document.querySelector("#journalHome");
const journalEditor = document.querySelector("#journalEditor");
const journalList = document.querySelector("#journalList");
const journalTitle = document.querySelector("#journalTitle");
const journalBody = document.querySelector("#journalBody");
const journalDate = document.querySelector("#journalDate");
const editorSaveStatus = document.querySelector("#editorSaveStatus");
const breadcrumbCurrent = document.querySelector("#breadcrumbCurrent");
const journalPageFeedback = document.querySelector("#journalPageFeedback");
const syncStatus = document.querySelector("#syncStatus");
const accountName = document.querySelector("#accountName");
const accountEmail = document.querySelector("#accountEmail");
const searchInput = document.querySelector("#journalSearch");
let supabaseClient = null;
let activeUserId = null;
let activeJournalRow = null;
let activeDraft = { title: "", body: "" };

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

const setAuthControlsDisabled = (disabled) => {
  authForm.querySelectorAll("input, button").forEach((control) => { control.disabled = disabled; });
};

const setAuthBusy = (busy) => {
  signInButton.disabled = busy;
  signUpButton.disabled = busy;
};

const updateJournalRow = (row, record) => {
  row.dataset.id = record.id;
  row.dataset.title = record.title;
  row.dataset.body = record.body || "";
  row.dataset.createdAt = record.created_at;
  row.dataset.searchable = `${record.title} ${record.body || ""}`.toLowerCase();
  row.setAttribute("aria-label", `Open journal ${record.title}`);
  const date = new Date(record.created_at);
  row.querySelector(".journal-date strong").textContent = String(date.getDate());
  row.querySelector(".journal-date small").textContent = date.toLocaleString("en", { month: "short" }).toUpperCase();
  row.querySelector(".journal-copy strong").textContent = record.title;
};

const showJournalList = () => {
  journalEditor.hidden = true;
  journalHome.hidden = false;
  appShell.classList.remove("is-editor-open");
  breadcrumbCurrent.textContent = "Journals";
};

const resetJournalView = () => {
  journalList.querySelectorAll(".journal-row").forEach((row) => row.remove());
  document.querySelector("#journalEmptyState")?.remove();
  const emptyState = document.createElement("div");
  emptyState.className = "journal-empty-state";
  emptyState.id = "journalEmptyState";
  emptyState.innerHTML = '<span class="journal-empty-icon" aria-hidden="true">✿</span><p>No journal entries yet</p><small>Your notes and worldbuilding ideas will find a home here.</small><button class="text-action" type="button" id="writeFirstEntry">Write your first entry <span aria-hidden="true">↗</span></button>';
  emptyState.querySelector("#writeFirstEntry").addEventListener("click", createNewEntry);
  journalList.append(emptyState);
  journalPageFeedback.textContent = "";
  searchInput.value = "";
  journalTitle.value = "";
  journalBody.value = "";
  activeJournalRow = null;
  activeDraft = { title: "", body: "" };
  showJournalList();
};

const clearAuthentication = () => {
  activeUserId = null;
  resetJournalView();
  appShell.hidden = true;
  authScreen.hidden = false;
  authPassword.value = "";
  setSyncState("disconnected", "Not connected");
};

const connectJournalRow = (row) => {
  row.setAttribute("role", "button");
  row.tabIndex = 0;
  row.addEventListener("click", () => openJournalEditor(row));
  row.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openJournalEditor(row);
    }
  });
};

const renderJournal = (record) => {
  document.querySelector("#journalEmptyState")?.remove();
  const row = document.createElement("article");
  row.className = "journal-row";
  row.innerHTML = '<span class="journal-date"><strong></strong><small></small></span><span class="journal-copy"><strong></strong><small>Personal journal</small></span><span class="journal-tag">In progress</span><span class="journal-arrow" aria-hidden="true">↗</span>';
  updateJournalRow(row, record);
  connectJournalRow(row);
  journalList.append(row);
  return row;
};

const loadJournals = async (user) => {
  activeUserId = user.id;
  accountEmail.textContent = user.email || "Signed in";
  accountName.textContent = user.email?.split("@")[0] || "Your account";
  document.querySelector(".avatar-you").textContent = (user.email?.charAt(0) || "K").toUpperCase();
  authScreen.hidden = true;
  appShell.hidden = false;
  resetJournalView();
  setSyncState("syncing", "Loading...");

  try {
    const { data, error } = await supabaseClient
      .from("journals")
      .select("id, title, body, created_at")
      .order("created_at", { ascending: false });
    if (activeUserId !== user.id) return;
    if (error) throw error;

    const rowsById = new Map();
    data.forEach((record) => rowsById.set(record.id, renderJournal(record)));
    setSyncState("synced", "Connected");

    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      createNewEntry();
    } else if (params.has("id")) {
      const row = rowsById.get(params.get("id"));
      if (row) {
        openJournalEditor(row);
      } else {
        journalPageFeedback.textContent = "That journal entry could not be found.";
      }
    }
  } catch (error) {
    if (activeUserId !== user.id) return;
    console.error("Could not load journals:", error);
    setSyncState("error", "Could not load");
    journalPageFeedback.textContent = "Could not load your journals. Check the cloud status and try again.";
  }
};

const openJournalEditor = (row = null) => {
  if (row && row !== activeJournalRow) {
    activeDraft = { title: row.dataset.title, body: row.dataset.body };
  }
  activeJournalRow = row;
  journalHome.hidden = true;
  journalEditor.hidden = false;
  appShell.classList.add("is-editor-open");
  breadcrumbCurrent.textContent = row ? "Edit journal" : "New journal";
  journalTitle.value = activeDraft.title;
  journalBody.value = activeDraft.body;
  const today = new Date();
  journalDate.dateTime = today.toISOString().slice(0, 10);
  journalDate.textContent = today.toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
  editorSaveStatus.textContent = row ? "Saved to cloud" : "Draft not saved";
  journalTitle.focus();
};

const createNewEntry = () => {
  activeJournalRow = null;
  activeDraft = { title: "", body: "" };
  openJournalEditor();
};

const returnToJournals = () => {
  if (!journalEditor.hidden) {
    activeDraft = { title: journalTitle.value, body: journalBody.value };
  }
  showJournalList();
};

const updateDraftStatus = () => {
  activeDraft = { title: journalTitle.value, body: journalBody.value };
  const changed = activeJournalRow
    ? activeDraft.title !== activeJournalRow.dataset.title || activeDraft.body !== activeJournalRow.dataset.body
    : Boolean(activeDraft.title || activeDraft.body);
  editorSaveStatus.textContent = changed ? "Unsaved changes" : activeJournalRow ? "Saved to cloud" : "Draft not saved";
};

document.querySelector("#sidebarToggle").addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("is-collapsed");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
});

document.querySelector("#startNewJournal").addEventListener("click", createNewEntry);
document.querySelector("#backToJournals").addEventListener("click", returnToJournals);
journalTitle.addEventListener("input", updateDraftStatus);
journalBody.addEventListener("input", updateDraftStatus);

searchInput.addEventListener("input", () => {
  const query = searchInput.value.trim().toLowerCase();
  journalList.querySelectorAll(".journal-row").forEach((row) => {
    row.hidden = query !== "" && !row.dataset.searchable.includes(query);
  });
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && journalEditor.hidden) {
    event.preventDefault();
    searchInput.focus();
  }
});

document.querySelector("#saveJournal").addEventListener("click", async () => {
  const title = journalTitle.value.trim();
  if (!title) {
    journalTitle.reportValidity();
    return;
  }

  const saveButton = document.querySelector("#saveJournal");
  saveButton.disabled = true;
  editorSaveStatus.textContent = "Saving to cloud...";
  setSyncState("syncing", "Saving...");
  try {
    const record = { title, body: journalBody.value, user_id: activeUserId };
    const request = activeJournalRow
      ? supabaseClient.from("journals").update(record).eq("id", activeJournalRow.dataset.id).select("id, title, body, created_at").single()
      : supabaseClient.from("journals").insert(record).select("id, title, body, created_at").single();
    const { data, error } = await request;
    if (error) throw error;

    let row = activeJournalRow;
    if (!row) {
      row = document.createElement("article");
      row.className = "journal-row";
      row.innerHTML = '<span class="journal-date"><strong></strong><small></small></span><span class="journal-copy"><strong></strong><small>Personal journal</small></span><span class="journal-tag">In progress</span><span class="journal-arrow" aria-hidden="true">↗</span>';
      connectJournalRow(row);
    }
    updateJournalRow(row, data);
    document.querySelector("#journalEmptyState")?.remove();
    journalList.prepend(row);
    activeJournalRow = null;
    activeDraft = { title: "", body: "" };
    editorSaveStatus.textContent = "Saved to cloud";
    setSyncState("synced", "Connected");
    showJournalList();
  } catch (error) {
    console.error("Could not save journal:", error);
    editorSaveStatus.textContent = "Could not save";
    setSyncState("error", "Sync failed");
  } finally {
    saveButton.disabled = false;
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
    if (error) {
      showAuthMessage(error.message, true);
    } else {
      showAuthMessage("Signed in. Loading your journals...");
    }
  } catch (error) {
    console.error("Could not sign in:", error);
    showAuthMessage("Sign-in request failed. Check your connection and try again.", true);
  } finally {
    setAuthBusy(false);
  }
});

signUpButton.addEventListener("click", async () => {
  if (!supabaseClient || !authForm.reportValidity()) return;
  setAuthBusy(true);
  showAuthMessage("Creating your account...");
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email: authEmail.value.trim(),
      password: authPassword.value,
    });
    if (error) {
      showAuthMessage(error.message, true);
    } else if (!data.session) {
      showAuthMessage("Check your email to confirm your account, then sign in.");
    } else {
      showAuthMessage("Account created. Loading your journals...");
    }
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
    setAuthControlsDisabled(false);
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        clearAuthentication();
        showAuthMessage("");
        return;
      }
      if (event === "INITIAL_SESSION" || event === "SIGNED_IN") {
        window.setTimeout(() => {
          if (activeUserId !== session.user.id) void loadJournals(session.user);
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
