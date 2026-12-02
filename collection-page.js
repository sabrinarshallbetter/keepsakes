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
let supabaseClient = null;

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

const showSignedOut = () => {
  appShell.hidden = true;
  authScreen.hidden = false;
  authPassword.value = "";
  setSyncState("disconnected", "Not connected");
};

const showSignedIn = (user) => {
  authScreen.hidden = true;
  appShell.hidden = false;
  accountName.textContent = user.email?.split("@")[0] || "Your account";
  accountEmail.textContent = user.email || "Sign out";
  document.querySelector(".avatar-you").textContent = (user.email?.charAt(0) || "K").toUpperCase();
  setSyncState("synced", "Connected");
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
