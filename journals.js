import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase-config.js";
import { mountDocumentAssistant } from "./document-assistant.js";
import { getCoverTextColor } from "./cover-contrast.js";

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
const journalPalettePreset = document.querySelector("#journalPalettePreset");
const journalPaperStyle = document.querySelector("#journalPaperStyle");
const journalWritingFont = document.querySelector("#journalWritingFont");
const journalPaperAccentColor = document.querySelector("#journalPaperAccentColor");
const journalPageSelect = document.querySelector("#journalPageSelect");
const addJournalPageButton = document.querySelector("#addJournalPage");
const deleteJournalPageButton = document.querySelector("#deleteJournalPage");
const undoJournalActionButton = document.querySelector("#undoJournalAction");
const redoJournalActionButton = document.querySelector("#redoJournalAction");
const stickySnapToggle = document.querySelector("#stickySnapToggle");
const editorSaveStatus = document.querySelector("#editorSaveStatus");
const trashJournalButton = document.querySelector("#trashJournal");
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
let activePages = [crypto.randomUUID()];
let activePageId = activePages[0];
let undoStack = [];
let redoStack = [];
let lastHistorySnapshot = null;
const DEFAULT_SETTINGS = Object.freeze({
  coverStyle: "linen",
  coverColor: "#c97591",
  paperStyle: "blank",
  palette: "rose",
  paperAccentColor: "#c97591",
  writingFont: "lora",
});
const JOURNAL_PALETTES = Object.freeze({
  rose: { coverColor: "#c97591", paperAccentColor: "#c97591" },
  plum: { coverColor: "#59384b", paperAccentColor: "#9b7185" },
  botanical: { coverColor: "#72866a", paperAccentColor: "#7f9877" },
  lavender: { coverColor: "#89789d", paperAccentColor: "#9a85b1" },
});
let activeSettings = { ...DEFAULT_SETTINGS };
let stickySnapEnabled = false;

const configIsReady = SUPABASE_URL.startsWith("https://")
  && !SUPABASE_URL.includes("YOUR-PROJECT")
  && SUPABASE_PUBLISHABLE_KEY.length > 20
  && !SUPABASE_PUBLISHABLE_KEY.includes("YOUR_SUPABASE");

const createBlock = (type, values = {}) => ({ id: crypto.randomUUID(), type, ...values });

const normalizeSettings = (settings) => {
  const saved = settings && typeof settings === "object" ? settings : {};
  const coverStyle = ["linen", "gingham", "plain"].includes(saved.coverStyle)
    ? saved.coverStyle
    : "linen";
  const coverColor = /^#[0-9a-f]{6}$/i.test(saved.coverColor || "")
    ? saved.coverColor
    : "#c97591";
  const paperStyle = ["blank", "lined", "dotted"].includes(saved.paperStyle)
    ? saved.paperStyle
    : "blank";
  const paperAccentColor = /^#[0-9a-f]{6}$/i.test(saved.paperAccentColor || "")
    ? saved.paperAccentColor
    : "#c97591";
  const writingFont = ["lora", "nunito", "kalam"].includes(saved.writingFont)
    ? saved.writingFont
    : "lora";
  const palette = ["rose", "plum", "botanical", "lavender", "custom"].includes(saved.palette)
    ? saved.palette
    : Object.entries(JOURNAL_PALETTES).find(([, colors]) => (
      colors.coverColor === coverColor && colors.paperAccentColor === paperAccentColor
    ))?.[0] || "custom";
  return { coverStyle, coverColor, paperStyle, palette, paperAccentColor, writingFont };
};

const blocksFromRecord = (record) => {
  if (Array.isArray(record.blocks) && record.blocks.length) {
    return record.blocks
      .filter((block) => block && ["text", "heading", "sticky", "link", "photo", "audio"].includes(block.type))
      .map((block) => ({ ...block, id: typeof block.id === "string" ? block.id : crypto.randomUUID() }));
  }
  return record.body ? [createBlock("text", { text: record.body })] : [];
};

const normalizePages = (pages) => {
  const validPages = Array.isArray(pages)
    ? [...new Set(pages.filter((pageId) => typeof pageId === "string" && pageId.trim()))]
    : [];
  return validPages.length ? validPages : [crypto.randomUUID()];
};

const journalContentFromRecord = (record) => {
  const pages = normalizePages(record.settings?.pages);
  const pageIds = new Set(pages);
  const blocks = blocksFromRecord(record).map((block) => ({
    ...block,
    pageId: pageIds.has(block.pageId) ? block.pageId : pages[0],
  }));
  return { pages, blocks };
};

const renderPageControls = () => {
  journalPageSelect.replaceChildren();
  activePages.forEach((pageId, index) => {
    const option = document.createElement("option");
    option.value = pageId;
    option.textContent = `Page ${index + 1}`;
    journalPageSelect.append(option);
  });
  journalPageSelect.value = activePageId;
  deleteJournalPageButton.disabled = activePages.length <= 1;
};

const blocksInPageOrder = () => activePages.flatMap((pageId) => (
  activeBlocks.filter((block) => block.pageId === pageId)
));

const blocksOnCurrentPage = () => activeBlocks.filter((block) => block.pageId === activePageId);

const currentPageIndex = () => activePages.indexOf(activePageId);

const editorStateSnapshot = () => JSON.stringify({
  title: journalTitle.value,
  blocks: activeBlocks,
  pages: activePages,
  pageId: activePageId,
  settings: activeSettings,
});

const updateHistoryControls = () => {
  undoJournalActionButton.disabled = undoStack.length === 0;
  redoJournalActionButton.disabled = redoStack.length === 0;
};

const resetHistory = () => {
  undoStack = [];
  redoStack = [];
  lastHistorySnapshot = editorStateSnapshot();
  updateHistoryControls();
};

const recordHistoryChange = () => {
  const currentSnapshot = editorStateSnapshot();
  if (lastHistorySnapshot === null) {
    lastHistorySnapshot = currentSnapshot;
    return;
  }
  if (currentSnapshot === lastHistorySnapshot) return;
  undoStack.push(lastHistorySnapshot);
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
  lastHistorySnapshot = currentSnapshot;
  updateHistoryControls();
};

const restoreEditorSnapshot = (snapshot) => {
  const focusedElement = document.activeElement;
  const focusId = focusedElement?.id;
  const focusedBlock = focusedElement?.closest?.(".journal-block");
  const focusBlockId = focusedBlock?.dataset.blockId;
  const focusClass = typeof focusedElement?.className === "string" ? focusedElement.className : "";
  const focusLabel = focusedElement?.getAttribute?.("aria-label");
  const selectionStart = typeof focusedElement?.selectionStart === "number" ? focusedElement.selectionStart : null;
  const selectionEnd = typeof focusedElement?.selectionEnd === "number" ? focusedElement.selectionEnd : null;
  const state = JSON.parse(snapshot);
  journalTitle.value = state.title;
  activeBlocks = state.blocks;
  activePages = normalizePages(state.pages);
  activePageId = activePages.includes(state.pageId) ? state.pageId : activePages[0];
  activeSettings = normalizeSettings(state.settings);
  renderAppearance();
  renderBlocks();

  let target = focusId ? document.getElementById(focusId) : null;
  if (!target && focusBlockId) {
    const blockElement = [...journalCanvasStage.querySelectorAll("[data-block-id]")]
      .find((element) => element.dataset.blockId === focusBlockId);
    target = [...(blockElement?.querySelectorAll("input, textarea, select, button") || [])]
      .find((element) => element.className === focusClass && element.getAttribute("aria-label") === focusLabel);
  }
  target?.focus();
  if (selectionStart !== null && selectionEnd !== null && typeof target?.setSelectionRange === "function") {
    target.setSelectionRange(
      Math.min(selectionStart, target.value.length),
      Math.min(selectionEnd, target.value.length),
    );
  }
};

const undoJournalAction = () => {
  if (!undoStack.length) return;
  redoStack.push(editorStateSnapshot());
  const previous = undoStack.pop();
  restoreEditorSnapshot(previous);
  lastHistorySnapshot = editorStateSnapshot();
  updateDraftStatus(false);
  updateHistoryControls();
};

const redoJournalAction = () => {
  if (!redoStack.length) return;
  undoStack.push(editorStateSnapshot());
  if (undoStack.length > 100) undoStack.shift();
  const next = redoStack.pop();
  restoreEditorSnapshot(next);
  lastHistorySnapshot = editorStateSnapshot();
  updateDraftStatus(false);
  updateHistoryControls();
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

const updateJournalRow = (row, record) => {
  const { pages, blocks } = journalContentFromRecord(record);
  const searchableText = bodyFromBlocks(blocks) || record.body || "";
  row.dataset.id = record.id;
  row.dataset.title = record.title;
  row.dataset.body = record.body || searchableText;
  row.dataset.blocks = JSON.stringify(blocks);
  row.dataset.pages = JSON.stringify(pages);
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

const renderAppearance = () => {
  const settings = normalizeSettings(activeSettings);
  activeSettings = settings;
  journalCoverPreview.dataset.style = settings.coverStyle;
  journalCoverPreview.style.setProperty("--cover-color", settings.coverColor);
  journalCoverPreview.style.setProperty("--cover-text-color", getCoverTextColor(settings.coverColor));
  journalCanvasStage.dataset.paperStyle = settings.paperStyle;
  journalCanvasStage.style.setProperty("--paper-accent", settings.paperAccentColor);
  journalEditor.dataset.writingFont = settings.writingFont;
  journalCoverStyle.value = settings.coverStyle;
  journalCoverColor.value = settings.coverColor;
  journalPalettePreset.value = settings.palette;
  journalPaperStyle.value = settings.paperStyle;
  journalWritingFont.value = settings.writingFont;
  journalPaperAccentColor.value = settings.paperAccentColor;
  journalCoverTitle.textContent = journalTitle.value.trim() || "Untitled journal";
};

const renderBlocks = () => {
  renderPageControls();
  journalBlocks.replaceChildren();
  journalStickyCanvas.replaceChildren();
  const pageBlocks = blocksOnCurrentPage();
  journalBlocksEmpty.hidden = pageBlocks.length > 0;

  pageBlocks.forEach((block, index) => {
    const section = document.createElement("section");
    const isSticky = block.type === "sticky";
    section.className = isSticky ? "journal-block journal-floating-sticky" : "journal-block";
    section.dataset.blockId = block.id;
    section.dataset.type = block.type;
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
        const layers = pageBlocks.filter((item) => item.type === "sticky").map((item) => Number(item.layer) || 0);
        block.layer = Math.max(0, ...layers) + 1;
        renderBlocks();
        updateDraftStatus();
      });
      addAction("Send note backward", "↡", () => {
        const layers = pageBlocks.filter((item) => item.type === "sticky").map((item) => Number(item.layer) || 0);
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
      addAction("Move block down", "↓", () => moveBlock(index, 1), index === pageBlocks.length - 1);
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
  const pageBlocks = blocksOnCurrentPage();
  const defaults = {
    text: { text: "" },
    heading: { text: "" },
    sticky: {
      text: "",
      color: "yellow",
      x: 0.62 + (pageBlocks.filter((block) => block.type === "sticky").length % 3) * 0.06,
      y: 0.12 + (pageBlocks.filter((block) => block.type === "sticky").length % 3) * 0.07,
      layer: pageBlocks.filter((block) => block.type === "sticky").length,
    },
    link: { label: "", url: "" },
    photo: { caption: "" },
    audio: { caption: "" },
  };
  if (!defaults[type]) return;
  const block = createBlock(type, { ...defaults[type], pageId: activePageId });
  activeBlocks.push(block);
  renderBlocks();
  updateDraftStatus();
  journalCanvasStage.querySelector(`[data-block-id="${block.id}"] input, [data-block-id="${block.id}"] textarea`)?.focus();
};

const moveBlock = (index, direction) => {
  const pageBlocks = blocksOnCurrentPage();
  const target = index + direction;
  if (target < 0 || target >= pageBlocks.length) return;
  const sourceIndex = activeBlocks.indexOf(pageBlocks[index]);
  const targetIndex = activeBlocks.indexOf(pageBlocks[target]);
  [activeBlocks[sourceIndex], activeBlocks[targetIndex]] = [activeBlocks[targetIndex], activeBlocks[sourceIndex]];
  renderBlocks();
  updateDraftStatus();
};

const duplicateBlock = (index) => {
  const pageBlocks = blocksOnCurrentPage();
  const sourceBlock = pageBlocks[index];
  if (!sourceBlock) return;
  const duplicate = { ...sourceBlock, id: crypto.randomUUID() };
  if (duplicate.type === "sticky") {
    duplicate.x = clamp((Number(duplicate.x) || 0.62) + 0.04, 0, 1);
    duplicate.y = clamp((Number(duplicate.y) || 0.12) + 0.04, 0, 1);
    const layers = pageBlocks.filter((block) => block.type === "sticky").map((block) => Number(block.layer) || 0);
    duplicate.layer = Math.max(0, ...layers) + 1;
  }
  activeBlocks.splice(activeBlocks.indexOf(sourceBlock) + 1, 0, duplicate);
  renderBlocks();
  updateDraftStatus();
  journalCanvasStage.querySelector(`[data-block-id="${duplicate.id}"] input, [data-block-id="${duplicate.id}"] textarea`)?.focus();
};

const removeBlock = (index) => {
  const block = blocksOnCurrentPage()[index];
  if (!block) return;
  activeBlocks.splice(activeBlocks.indexOf(block), 1);
  renderBlocks();
  updateDraftStatus();
};

const addJournalPage = () => {
  activePageId = crypto.randomUUID();
  activePages.push(activePageId);
  renderBlocks();
  updateDraftStatus();
};

const deleteCurrentJournalPage = () => {
  if (activePages.length <= 1) return;
  const pageIndex = currentPageIndex();
  const pageBlocks = blocksOnCurrentPage();
  if (pageBlocks.length && !window.confirm(`Delete Page ${pageIndex + 1} and its ${pageBlocks.length} content block${pageBlocks.length === 1 ? "" : "s"}?`)) {
    return;
  }
  activeBlocks = activeBlocks.filter((block) => block.pageId !== activePageId);
  activePages.splice(pageIndex, 1);
  activePageId = activePages[Math.min(pageIndex, activePages.length - 1)];
  renderBlocks();
  updateDraftStatus();
};

const validateBlocks = () => {
  for (const [index, block] of activeBlocks.entries()) {
    if (block.type !== "link") continue;
    if (block.pageId !== activePageId) {
      activePageId = block.pageId;
      renderBlocks();
      lastHistorySnapshot = editorStateSnapshot();
    }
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
  emptyState.innerHTML = '<span class="journal-empty-icon" aria-hidden="true">✿</span><p>No journal entries yet</p><small>Your notes and worldbuilding ideas will find a home here.</small>';
  journalList.append(emptyState);
  journalPageFeedback.textContent = "";
  searchInput.value = "";
  journalTitle.value = "";
  activeBlocks = [];
  activePages = [crypto.randomUUID()];
  activePageId = activePages[0];
  activeSettings = { ...DEFAULT_SETTINGS };
  renderAppearance();
  renderBlocks();
  resetHistory();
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
      .is("deleted_at", null)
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
    journalPageFeedback.textContent = "Could not load your journals. Run the updated supabase-schema.sql to add the latest journal blocks, settings, and Trash support.";
  }
};

const openJournalEditor = (row = null) => {
  if (row && row !== activeJournalRow) {
    const content = journalContentFromRecord({
      body: row.dataset.body,
      blocks: JSON.parse(row.dataset.blocks || "[]"),
      settings: { pages: JSON.parse(row.dataset.pages || "[]") },
    });
    activeBlocks = content.blocks;
    activePages = content.pages;
    activePageId = activePages[0];
    activeSettings = normalizeSettings(JSON.parse(row.dataset.settings || "{}"));
  }
  activeJournalRow = row;
  trashJournalButton.hidden = !row;
  journalHome.hidden = true;
  journalEditor.hidden = false;
  appShell.classList.add("is-editor-open");
  breadcrumbCurrent.textContent = row ? "Edit journal" : "New journal";
  journalTitle.value = row ? row.dataset.title : journalTitle.value;
  const date = row?.dataset.createdAt ? new Date(row.dataset.createdAt) : new Date();
  journalDate.dateTime = date.toISOString().slice(0, 10);
  journalDate.textContent = date.toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
  renderAppearance();
  renderBlocks();
  resetHistory();
  editorSaveStatus.textContent = "";
  journalTitle.focus();
};

const createNewEntry = () => {
  activeJournalRow = null;
  activeBlocks = [];
  activePages = [crypto.randomUUID()];
  activePageId = activePages[0];
  activeSettings = { ...DEFAULT_SETTINGS };
  journalTitle.value = "";
  openJournalEditor();
};

const returnToJournals = () => {
  showJournalList();
};

const updateDraftStatus = (trackHistory = true) => {
  editorSaveStatus.textContent = "";
  if (trackHistory) recordHistoryChange();
};

sidebarToggle.addEventListener("click", () => {
  const collapsed = sidebar.classList.toggle("is-collapsed");
  sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
  sidebarToggle.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
});

document.querySelector("#backToJournals").addEventListener("click", returnToJournals);
document.querySelector("#undoJournalAction").addEventListener("click", undoJournalAction);
document.querySelector("#redoJournalAction").addEventListener("click", redoJournalAction);
addJournalPageButton.addEventListener("click", addJournalPage);
deleteJournalPageButton.addEventListener("click", deleteCurrentJournalPage);
journalPageSelect.addEventListener("change", () => {
  if (!activePages.includes(journalPageSelect.value)) return;
  activePageId = journalPageSelect.value;
  renderBlocks();
  lastHistorySnapshot = editorStateSnapshot();
});
document.querySelectorAll("[data-add-block]").forEach((button) => {
  button.addEventListener("click", () => addBlock(button.dataset.addBlock));
});
journalTitle.addEventListener("input", updateDraftStatus);
journalTitle.addEventListener("input", renderAppearance);
journalCoverStyle.addEventListener("change", () => {
  activeSettings.coverStyle = journalCoverStyle.value;
  renderAppearance();
  updateDraftStatus();
});
journalCoverColor.addEventListener("input", () => {
  activeSettings.coverColor = journalCoverColor.value;
  activeSettings.palette = "custom";
  renderAppearance();
  updateDraftStatus();
});
journalPalettePreset.addEventListener("change", () => {
  const palette = journalPalettePreset.value;
  activeSettings.palette = palette;
  if (JOURNAL_PALETTES[palette]) {
    activeSettings.coverColor = JOURNAL_PALETTES[palette].coverColor;
    activeSettings.paperAccentColor = JOURNAL_PALETTES[palette].paperAccentColor;
  }
  renderAppearance();
  updateDraftStatus();
});
journalPaperStyle.addEventListener("change", () => {
  activeSettings.paperStyle = journalPaperStyle.value;
  renderAppearance();
  updateDraftStatus();
});
journalWritingFont.addEventListener("change", () => {
  activeSettings.writingFont = journalWritingFont.value;
  renderAppearance();
  updateDraftStatus();
});
journalPaperAccentColor.addEventListener("input", () => {
  activeSettings.paperAccentColor = journalPaperAccentColor.value;
  activeSettings.palette = "custom";
  renderAppearance();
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
  if (!journalEditor.hidden && !event.isComposing && (event.ctrlKey || event.metaKey)) {
    const key = event.key.toLowerCase();
    if (key === "z") {
      event.preventDefault();
      if (event.shiftKey) redoJournalAction();
      else undoJournalAction();
      return;
    }
    if (key === "y") {
      event.preventDefault();
      redoJournalAction();
      return;
    }
  }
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
  trashJournalButton.disabled = true;
  editorSaveStatus.textContent = "Saving to cloud...";
  setSyncState("syncing", "Saving...");
  try {
    const blocks = blocksInPageOrder().map((block) => ({ ...block }));
    const body = bodyFromBlocks(blocks);
    const settings = { ...normalizeSettings(activeSettings), pages: [...activePages] };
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
    activePages = [crypto.randomUUID()];
    activePageId = activePages[0];
    activeSettings = { ...DEFAULT_SETTINGS };
    resetHistory();
    editorSaveStatus.textContent = "";
    setSyncState("synced", "Connected");
    showJournalList();
  } catch (error) {
    console.error("Could not save journal:", error);
    editorSaveStatus.textContent = "Could not save";
    setSyncState("error", "Sync failed");
  } finally {
    saveButton.disabled = false;
    trashJournalButton.disabled = false;
  }
});

trashJournalButton.addEventListener("click", async () => {
  if (!activeJournalRow) return;
  const journalId = activeJournalRow.dataset.id;
  const journalLabel = activeJournalRow.dataset.title || "this journal entry";
  if (!window.confirm(`Move "${journalLabel}" to Trash? You can restore it later. Unsaved edits will be discarded.`)) return;

  const saveButton = document.querySelector("#saveJournal");
  saveButton.disabled = true;
  trashJournalButton.disabled = true;
  editorSaveStatus.textContent = "Moving to Trash...";
  setSyncState("syncing", "Moving to Trash...");
  try {
    const { error } = await supabaseClient
      .from("journals")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", journalId)
      .eq("user_id", activeUserId)
      .select("id")
      .single();
    if (error) throw error;
    window.location.href = "trash.html";
  } catch (error) {
    console.error("Could not move journal to Trash:", error);
    editorSaveStatus.textContent = "Could not move to Trash";
    setSyncState("error", "Could not move to Trash");
    journalPageFeedback.textContent = "Could not move this journal entry to Trash. Check your connection and try again.";
  } finally {
    saveButton.disabled = false;
    trashJournalButton.disabled = false;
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
    mountDocumentAssistant(supabaseClient);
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
