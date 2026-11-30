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
const journalDate = document.querySelector("#journalDate");
const journalBlocks = document.querySelector("#journalBlocks");
const journalBlocksEmpty = document.querySelector("#journalBlocksEmpty");
const journalCanvasStage = document.querySelector("#journalCanvasStage");
const journalStickyCanvas = document.querySelector("#journalStickyCanvas");
const journalCoverPreview = document.querySelector("#journalCoverPreview");
const journalCoverTitle = document.querySelector("#journalCoverTitle");
const journalCoverStyle = document.querySelector("#journalCoverStyle");
const journalCoverColor = document.querySelector("#journalCoverColor");
const stickySnapToggle = document.querySelector("#stickySnapToggle");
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
let activeBlocks = [];
let activeSettings = { coverStyle: "linen", coverColor: "#c97591" };
let stickySnapEnabled = false;

const configIsReady = SUPABASE_URL.startsWith("https://")
  && !SUPABASE_URL.includes("YOUR-PROJECT")
  && SUPABASE_PUBLISHABLE_KEY.length > 20
  && !SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE");

const createBlock = (type, values = {}) => ({ id: crypto.randomUUID(), type, ...values });

const normalizeSettings = (settings) => {
  const coverStyle = ["linen", "gingham", "botanical", "plain"].includes(settings?.coverStyle)
    ? settings.coverStyle
    : "linen";
  const coverColor = /^#[0-9a-f]{6}$/i.test(settings?.coverColor || "")
    ? settings.coverColor
    : "#c97591";
  return { coverStyle, coverColor };
};

const blocksFromRecord = (record) => {
  if (Array.isArray(record.blocks) && record.blocks.length) {
    return record.blocks
      .filter((block) => block && ["text", "heading", "sticky", "link", "photo", "audio"].includes(block.type))
      .map((block) => ({ ...block, id: typeof block.id === "string" ? block.id : crypto.randomUUID() }));
  }
  return record.body ? [createBlock("text", { text: record.body })] : [];
};

const bodyFromBlocks = (blocks) => blocks.map((block) => {
  if (block.type === "text" || block.type === "heading" || block.type === "sticky") return block.text || "";
  if (block.type === "link") return [block.label, block.url].filter(Boolean).join(" ");
  if (block.type === "photo") return block.caption ? `Photo: ${block.caption}` : "";
  if (block.type === "audio") return block.caption ? `Audio: ${block.caption}` : "";
  return "";
}).filter(Boolean).join("\n\n");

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
  const blocks = blocksFromRecord(record);
  const searchableText = bodyFromBlocks(blocks) || record.body || "";
  row.dataset.id = record.id;
  row.dataset.title = record.title;
  row.dataset.body = record.body || searchableText;
  row.dataset.blocks = JSON.stringify(blocks);
  row.dataset.settings = JSON.stringify(normalizeSettings(record.settings));
  row.dataset.createdAt = record.created_at;
  row.dataset.searchable = `${record.title} ${searchableText}`.toLowerCase();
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

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const renderCover = () => {
  const settings = normalizeSettings(activeSettings);
  activeSettings = settings;
  journalCoverPreview.dataset.style = settings.coverStyle;
  journalCoverPreview.style.setProperty("--cover-color", settings.coverColor);
  journalCoverStyle.value = settings.coverStyle;
  journalCoverColor.value = settings.coverColor;
  journalCoverTitle.textContent = journalTitle.value.trim() || "Untitled journal";
};

const renderBlocks = () => {
  journalBlocks.replaceChildren();
  journalStickyCanvas.replaceChildren();
  journalBlocksEmpty.hidden = activeBlocks.length > 0;

  activeBlocks.forEach((block, index) => {
    const section = document.createElement("section");
    const isSticky = block.type === "sticky";
    section.className = isSticky ? "journal-block journal-floating-sticky" : "journal-block";
    section.dataset.blockId = block.id;
    if (isSticky) {
      section.tabIndex = 0;
      section.setAttribute("role", "group");
      section.setAttribute("aria-label", "Sticky note. Use arrow keys to move.");
    }

    const header = document.createElement("div");
    header.className = "journal-block-header";
    const typeLabel = document.createElement("span");
    typeLabel.className = "journal-block-type";
    typeLabel.textContent = ({
      text: "Text",
      heading: "Heading",
      sticky: "Sticky note · drag to move",
      link: "External link",
      photo: "Photo",
      audio: "Audio",
    })[block.type];
    header.append(typeLabel);

    const actions = document.createElement("div");
    actions.className = "journal-block-actions";
    const addAction = (label, symbol, callback, disabled = false) => {
      const button = document.createElement("button");
      button.className = "journal-block-action";
      button.type = "button";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.textContent = symbol;
      button.disabled = disabled;
      button.addEventListener("click", callback);
      actions.append(button);
    };
    if (isSticky) {
      addAction("Bring note forward", "↟", () => {
        const layers = activeBlocks.filter((item) => item.type === "sticky").map((item) => Number(item.layer) || 0);
        block.layer = Math.max(0, ...layers) + 1;
        renderBlocks();
        updateDraftStatus();
      });
      addAction("Send note backward", "↡", () => {
        const layers = activeBlocks.filter((item) => item.type === "sticky").map((item) => Number(item.layer) || 0);
        block.layer = Math.min(0, ...layers) - 1;
        renderBlocks();
        updateDraftStatus();
      });
      addAction("Reset note position", "⌂", () => {
        block.x = 0.62;
        block.y = 0.12;
        renderBlocks();
        updateDraftStatus();
      });
    } else {
      addAction("Move block up", "↑", () => moveBlock(index, -1), index === 0);
      addAction("Move block down", "↓", () => moveBlock(index, 1), index === activeBlocks.length - 1);
    }
    addAction("Duplicate block", "⧉", () => duplicateBlock(index));
    addAction("Remove block", "×", () => removeBlock(index));
    header.append(actions);
    section.append(header);

    if (block.type === "text") {
      const input = document.createElement("textarea");
      input.className = "journal-text-input";
      input.placeholder = "Start writing your thoughts...";
      input.setAttribute("aria-label", "Journal text");
      input.value = block.text || "";
      attachBlockInput(input, block, "text");
      section.append(input);
    } else if (block.type === "heading") {
      const input = document.createElement("input");
      input.className = "journal-heading-input";
      input.type = "text";
      input.maxLength = 160;
      input.placeholder = "Section heading";
      input.setAttribute("aria-label", "Section heading");
      input.value = block.text || "";
      attachBlockInput(input, block, "text");
      section.append(input);
    } else if (block.type === "sticky") {
      const sticky = document.createElement("div");
      sticky.className = "journal-sticky-block";
      sticky.dataset.color = ["yellow", "rose", "lavender", "mint"].includes(block.color) ? block.color : "yellow";
      const colorControls = document.createElement("div");
      colorControls.className = "journal-sticky-controls";
      const colorLabel = document.createElement("label");
      colorLabel.className = "sr-only";
      colorLabel.textContent = "Sticky note color";
      const colorSelect = document.createElement("select");
      colorSelect.className = "journal-sticky-color";
      colorSelect.setAttribute("aria-label", "Sticky note color");
      [["yellow", "Butter"], ["rose", "Rose"], ["lavender", "Lavender"], ["mint", "Sage"]].forEach(([value, label]) => {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        option.selected = sticky.dataset.color === value;
        colorSelect.append(option);
      });
      colorLabel.append(colorSelect);
      colorControls.append(colorLabel);
      colorSelect.addEventListener("change", () => {
        block.color = colorSelect.value;
        sticky.dataset.color = block.color;
        updateDraftStatus();
      });
      sticky.append(colorControls);
      const input = document.createElement("textarea");
      input.className = "journal-sticky-input";
      input.placeholder = "Jot down a detail to remember...";
      input.setAttribute("aria-label", "Sticky note text");
      input.value = block.text || "";
      attachBlockInput(input, block, "text");
      sticky.append(input);
      section.append(sticky);
    } else if (block.type === "photo" || block.type === "audio") {
      const placeholder = document.createElement("div");
      placeholder.className = `journal-media-placeholder journal-media-placeholder-${block.type}`;
      const icon = document.createElement("span");
      icon.className = "journal-media-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = block.type === "photo" ? "▧" : "♫";
      const title = document.createElement("strong");
      title.textContent = block.type === "photo" ? "Photo block" : "MP3 audio block";
      const description = document.createElement("small");
      description.textContent = block.type === "photo"
        ? "Photo uploads and placement will be available in a later update."
        : "MP3 uploads and playback will be available in a later update.";
      const caption = document.createElement("input");
      caption.className = "journal-link-input";
      caption.type = "text";
      caption.maxLength = 180;
      caption.placeholder = block.type === "photo" ? "Photo caption or alt text" : "Audio title or note";
      caption.setAttribute("aria-label", block.type === "photo" ? "Photo caption or alt text" : "Audio title or note");
      caption.value = block.caption || "";
      attachBlockInput(caption, block, "caption");
      placeholder.append(icon, title, description, caption);
      section.append(placeholder);
    } else if (block.type === "link") {
      const fields = document.createElement("div");
      fields.className = "journal-link-fields";
      const labelInput = document.createElement("input");
      labelInput.className = "journal-link-input";
      labelInput.type = "text";
      labelInput.maxLength = 120;
      labelInput.required = true;
      labelInput.placeholder = "Link label";
      labelInput.setAttribute("aria-label", "Link label");
      labelInput.value = block.label || "";
      const urlInput = document.createElement("input");
      urlInput.className = "journal-link-input";
      urlInput.type = "url";
      urlInput.required = true;
      urlInput.placeholder = "https://example.com";
      urlInput.setAttribute("aria-label", "External URL");
      urlInput.value = block.url || "";
      attachBlockInput(labelInput, block, "label");
      attachBlockInput(urlInput, block, "url");
      fields.append(labelInput, urlInput);
      section.append(fields);

      const preview = document.createElement("a");
      preview.className = "journal-link-preview";
      preview.target = "_blank";
      preview.rel = "noopener noreferrer";
      preview.hidden = true;
      section.append(preview);
      const updatePreview = () => {
        const safeUrl = getSafeExternalUrl(block.url);
        preview.hidden = !safeUrl;
        if (safeUrl) {
          preview.href = safeUrl;
          preview.textContent = block.label || safeUrl;
        } else {
          preview.removeAttribute("href");
          preview.textContent = "";
        }
      };
      labelInput.addEventListener("input", updatePreview);
      urlInput.addEventListener("input", updatePreview);
      urlInput.addEventListener("input", () => {
        urlInput.setCustomValidity(urlInput.value && !getSafeExternalUrl(urlInput.value) ? "Use an http or https address." : "");
      });
      updatePreview();
    }

    const container = isSticky ? journalStickyCanvas : journalBlocks;
    container.append(section);

    if (isSticky) {
      const stageWidth = Math.max(journalCanvasStage.clientWidth, 1);
      const stageHeight = Math.max(journalCanvasStage.clientHeight, 1);
      const maxX = Math.max(0, (stageWidth - section.offsetWidth) / stageWidth);
      const maxY = Math.max(0, (stageHeight - section.offsetHeight) / stageHeight);
      block.x = clamp(Number.isFinite(block.x) ? block.x : 0.62, 0, maxX);
      block.y = clamp(Number.isFinite(block.y) ? block.y : 0.12, 0, maxY);
      section.style.left = `${block.x * 100}%`;
      section.style.top = `${block.y * 100}%`;
      section.style.zIndex = String(10 + (Number(block.layer) || 0));

      const moveNote = (event) => {
        if (event.target.closest("button, input, textarea, select")) return;
        event.preventDefault();
        const stageRect = journalCanvasStage.getBoundingClientRect();
        const noteRect = section.getBoundingClientRect();
        const offsetX = event.clientX - noteRect.left;
        const offsetY = event.clientY - noteRect.top;
        const handle = header;
        handle.setPointerCapture(event.pointerId);
        const onMove = (moveEvent) => {
          const width = Math.max(journalCanvasStage.clientWidth, 1);
          const height = Math.max(journalCanvasStage.clientHeight, 1);
          let left = clamp(moveEvent.clientX - stageRect.left - offsetX, 0, Math.max(0, width - section.offsetWidth));
          let top = clamp(moveEvent.clientY - stageRect.top - offsetY, 0, Math.max(0, height - section.offsetHeight));
          if (stickySnapEnabled) {
            left = clamp(Math.round(left / 20) * 20, 0, Math.max(0, width - section.offsetWidth));
            top = clamp(Math.round(top / 20) * 20, 0, Math.max(0, height - section.offsetHeight));
          }
          block.x = left / width;
          block.y = top / height;
          section.style.left = `${block.x * 100}%`;
          section.style.top = `${block.y * 100}%`;
        };
        const onEnd = () => {
          handle.removeEventListener("pointermove", onMove);
          handle.removeEventListener("pointerup", onEnd);
          handle.removeEventListener("pointercancel", onEnd);
          updateDraftStatus();
        };
        handle.addEventListener("pointermove", onMove);
        handle.addEventListener("pointerup", onEnd, { once: true });
        handle.addEventListener("pointercancel", onEnd, { once: true });
      };
      header.addEventListener("pointerdown", moveNote);
      section.addEventListener("keydown", (event) => {
        if (event.target !== section) return;
        const directions = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        const direction = directions[event.key];
        if (!direction) return;
        event.preventDefault();
        const width = Math.max(journalCanvasStage.clientWidth, 1);
        const height = Math.max(journalCanvasStage.clientHeight, 1);
        const step = event.shiftKey ? 40 : 12;
        let left = clamp(block.x * width + direction[0] * step, 0, Math.max(0, width - section.offsetWidth));
        let top = clamp(block.y * height + direction[1] * step, 0, Math.max(0, height - section.offsetHeight));
        if (stickySnapEnabled) {
          left = clamp(Math.round(left / 20) * 20, 0, Math.max(0, width - section.offsetWidth));
          top = clamp(Math.round(top / 20) * 20, 0, Math.max(0, height - section.offsetHeight));
        }
        block.x = left / width;
        block.y = top / height;
        section.style.left = `${block.x * 100}%`;
        section.style.top = `${block.y * 100}%`;
        updateDraftStatus();
      });
    }
  });
};

const attachBlockInput = (input, block, field) => {
  input.addEventListener("input", () => {
    block[field] = input.value;
    input.setCustomValidity("");
    updateDraftStatus();
  });
};

const getSafeExternalUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
};

const addBlock = (type) => {
  const defaults = {
    text: { text: "" },
    heading: { text: "" },
    sticky: {
      text: "",
      color: "yellow",
      x: 0.62 + (activeBlocks.filter((block) => block.type === "sticky").length % 3) * 0.06,
      y: 0.12 + (activeBlocks.filter((block) => block.type === "sticky").length % 3) * 0.07,
      layer: activeBlocks.filter((block) => block.type === "sticky").length,
    },
    link: { label: "", url: "" },
    photo: { caption: "" },
    audio: { caption: "" },
  };
  if (!defaults[type]) return;
  const block = createBlock(type, defaults[type]);
  activeBlocks.push(block);
  renderBlocks();
  updateDraftStatus();
  journalCanvasStage.querySelector(`[data-block-id="${block.id}"] input, [data-block-id="${block.id}"] textarea`)?.focus();
};

const moveBlock = (index, direction) => {
  const target = index + direction;
  if (target < 0 || target >= activeBlocks.length) return;
  [activeBlocks[index], activeBlocks[target]] = [activeBlocks[target], activeBlocks[index]];
  renderBlocks();
  updateDraftStatus();
};

const duplicateBlock = (index) => {
  const duplicate = { ...activeBlocks[index], id: crypto.randomUUID() };
  if (duplicate.type === "sticky") {
    duplicate.x = clamp((Number(duplicate.x) || 0.62) + 0.04, 0, 1);
    duplicate.y = clamp((Number(duplicate.y) || 0.12) + 0.04, 0, 1);
    const layers = activeBlocks.filter((block) => block.type === "sticky").map((block) => Number(block.layer) || 0);
    duplicate.layer = Math.max(0, ...layers) + 1;
  }
  activeBlocks.splice(index + 1, 0, duplicate);
  renderBlocks();
  updateDraftStatus();
  journalCanvasStage.querySelector(`[data-block-id="${duplicate.id}"] input, [data-block-id="${duplicate.id}"] textarea`)?.focus();
};

const removeBlock = (index) => {
  activeBlocks.splice(index, 1);
  renderBlocks();
  updateDraftStatus();
};

const validateBlocks = () => {
  for (const [index, block] of activeBlocks.entries()) {
    if (block.type !== "link") continue;
    const url = getSafeExternalUrl(block.url);
    if (!block.label?.trim()) {
      const labelInput = journalBlocks.querySelectorAll(`[data-block-id="${block.id}"] input`)[0];
      labelInput?.setCustomValidity("Add a label for this link.");
      labelInput?.reportValidity();
      editorSaveStatus.textContent = `Add a label to link ${index + 1}`;
      return false;
    }
    const inputs = journalBlocks.querySelectorAll(`[data-block-id="${block.id}"] input`);
    inputs[0]?.setCustomValidity("");
    if (!url) {
      inputs[1]?.setCustomValidity("Use a valid http or https address.");
      inputs[1]?.reportValidity();
      editorSaveStatus.textContent = `Add a valid http or https URL to link ${index + 1}`;
      return false;
    }
    inputs[1]?.setCustomValidity("");
    block.url = url;
  }
  return true;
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
  activeBlocks = [];
  activeSettings = { coverStyle: "linen", coverColor: "#c97591" };
  renderCover();
  renderBlocks();
  activeJournalRow = null;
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
  if (activeUserId === user.id) return;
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
      .select("id, title, body, blocks, settings, created_at")
      .order("created_at", { ascending: false });
    if (activeUserId !== user.id) return;
    if (error) throw error;

    const rowsById = new Map();
    data.forEach((record) => rowsById.set(record.id, renderJournal(record)));
    setSyncState("synced", "Connected");

    const params = new URLSearchParams(window.location.search);
    if (params.get("new") === "1") {
      createNewEntry();
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.has("id")) {
      const row = rowsById.get(params.get("id"));
      if (row) {
        openJournalEditor(row);
        window.history.replaceState({}, "", window.location.pathname);
      } else {
        journalPageFeedback.textContent = "That journal entry could not be found.";
      }
    }
  } catch (error) {
    if (activeUserId !== user.id) return;
    console.error("Could not load journals:", error);
    setSyncState("error", "Could not load");
    journalPageFeedback.textContent = "Could not load your journals. Run the updated supabase-schema.sql to add the latest journal blocks and settings columns.";
  }
};

const openJournalEditor = (row = null) => {
  if (row && row !== activeJournalRow) {
    activeBlocks = blocksFromRecord({
      body: row.dataset.body,
      blocks: JSON.parse(row.dataset.blocks || "[]"),
    });
    activeSettings = normalizeSettings(JSON.parse(row.dataset.settings || "{}"));
  }
  activeJournalRow = row;
  journalHome.hidden = true;
  journalEditor.hidden = false;
  appShell.classList.add("is-editor-open");
  breadcrumbCurrent.textContent = row ? "Edit journal" : "New journal";
  journalTitle.value = row ? row.dataset.title : journalTitle.value;
  const date = row?.dataset.createdAt ? new Date(row.dataset.createdAt) : new Date();
  journalDate.dateTime = date.toISOString().slice(0, 10);
  journalDate.textContent = date.toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
  renderCover();
  renderBlocks();
  editorSaveStatus.textContent = row ? "Saved to cloud" : "Draft not saved";
  journalTitle.focus();
};

const createNewEntry = () => {
  activeJournalRow = null;
  activeBlocks = [];
  activeSettings = { coverStyle: "linen", coverColor: "#c97591" };
  journalTitle.value = "";
  openJournalEditor();
};

const returnToJournals = () => {
  showJournalList();
};

const updateDraftStatus = () => {
  const changed = activeJournalRow
    ? journalTitle.value.trim() !== activeJournalRow.dataset.title
      || JSON.stringify(activeBlocks) !== activeJournalRow.dataset.blocks
      || JSON.stringify(activeSettings) !== activeJournalRow.dataset.settings
    : Boolean(journalTitle.value.trim() || activeBlocks.length);
  editorSaveStatus.textContent = changed ? "Unsaved changes" : activeJournalRow ? "Saved to cloud" : "Draft not saved";
};

sidebarToggle.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("is-collapsed");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
});

document.querySelector("#startNewJournal").addEventListener("click", createNewEntry);
document.querySelector("#writeFirstEntry").addEventListener("click", createNewEntry);
document.querySelector("#backToJournals").addEventListener("click", returnToJournals);
document.querySelectorAll("[data-add-block]").forEach((button) => {
  button.addEventListener("click", () => addBlock(button.dataset.addBlock));
});
journalTitle.addEventListener("input", updateDraftStatus);
journalTitle.addEventListener("input", renderCover);
journalCoverStyle.addEventListener("change", () => {
  activeSettings.coverStyle = journalCoverStyle.value;
  renderCover();
  updateDraftStatus();
});
journalCoverColor.addEventListener("input", () => {
  activeSettings.coverColor = journalCoverColor.value;
  renderCover();
  updateDraftStatus();
});
stickySnapToggle.addEventListener("click", () => {
  stickySnapEnabled = !stickySnapEnabled;
  stickySnapToggle.setAttribute("aria-pressed", String(stickySnapEnabled));
  stickySnapToggle.textContent = `Snap: ${stickySnapEnabled ? "on" : "off"}`;
});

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
  if (!validateBlocks()) return;

  const saveButton = document.querySelector("#saveJournal");
  saveButton.disabled = true;
  editorSaveStatus.textContent = "Saving to cloud...";
  setSyncState("syncing", "Saving...");
  try {
    const blocks = activeBlocks.map((block) => ({ ...block }));
    const body = bodyFromBlocks(blocks);
    const settings = normalizeSettings(activeSettings);
    const record = { title, body, blocks, settings, user_id: activeUserId };
    const request = activeJournalRow
      ? supabaseClient.from("journals").update(record).eq("id", activeJournalRow.dataset.id).select("id, title, body, blocks, settings, created_at").single()
      : supabaseClient.from("journals").insert(record).select("id, title, body, blocks, settings, created_at").single();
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
    activeBlocks = [];
    activeSettings = { coverStyle: "linen", coverColor: "#c97591" };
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
    if (error) showAuthMessage(error.message, true);
    else showAuthMessage("Signed in. Loading your journals...");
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
    if (error) showAuthMessage(error.message, true);
    else if (!data.session) showAuthMessage("Check your email to confirm your account, then sign in.");
    else showAuthMessage("Account created. Loading your journals...");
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
    supabaseClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearAuthentication();
        showAuthMessage("");
        return;
      }
      if (session && ["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED"].includes(event)) {
        window.setTimeout(() => {
          if (activeUserId !== session.user.id) void loadJournals(session.user);
        }, 0);
      }
    });
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    setAuthControlsDisabled(false);
    if (session) await loadJournals(session.user);
  } catch (error) {
    console.error("Could not load the Supabase client:", error);
    authConfigNotice.hidden = false;
    authConfigNotice.textContent = "Could not load Supabase. Check your internet connection and reload the page.";
  }
};

void initializeSupabase();
