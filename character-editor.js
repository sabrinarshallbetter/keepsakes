import { getCoverTextColor } from "./cover-contrast.js";

const characterName = document.querySelector("#characterName");
const characterDate = document.querySelector("#characterDate");
const characterEditor = document.querySelector("#characterEditor");
const characterSaveStatus = document.querySelector("#characterSaveStatus");
const characterBlocks = document.querySelector("#characterBlocks");
const characterBlocksEmpty = document.querySelector("#characterBlocksEmpty");
const characterCanvasStage = document.querySelector("#characterCanvasStage");
const characterStickyCanvas = document.querySelector("#characterStickyCanvas");
const characterCoverPreview = document.querySelector("#characterCoverPreview");
const characterCoverTitle = document.querySelector("#characterCoverTitle");
const characterCoverStyle = document.querySelector("#characterCoverStyle");
const characterCoverColor = document.querySelector("#characterCoverColor");
const characterPalettePreset = document.querySelector("#characterPalettePreset");
const characterPaperStyle = document.querySelector("#characterPaperStyle");
const characterWritingFont = document.querySelector("#characterWritingFont");
const characterPaperAccentColor = document.querySelector("#characterPaperAccentColor");
const characterPageSelect = document.querySelector("#characterPageSelect");
const addCharacterPageButton = document.querySelector("#addCharacterPage");
const deleteCharacterPageButton = document.querySelector("#deleteCharacterPage");
const undoCharacterActionButton = document.querySelector("#undoCharacterAction");
const redoCharacterActionButton = document.querySelector("#redoCharacterAction");
const stickySnapToggle = document.querySelector("#characterStickySnapToggle");

const DEFAULT_SETTINGS = Object.freeze({
  coverStyle: "linen",
  coverColor: "#c97591",
  paperStyle: "blank",
  palette: "rose",
  paperAccentColor: "#c97591",
  writingFont: "lora",
});

const PALETTES = Object.freeze({
  rose: { coverColor: "#c97591", paperAccentColor: "#c97591" },
  plum: { coverColor: "#59384b", paperAccentColor: "#9b7185" },
  botanical: { coverColor: "#72866a", paperAccentColor: "#7f9877" },
  lavender: { coverColor: "#89789d", paperAccentColor: "#9a85b1" },
});

let activeBlocks = [];
let activePages = [crypto.randomUUID()];
let activePageId = activePages[0];
let activeSettings = { ...DEFAULT_SETTINGS };
let savedPayload = null;
let undoStack = [];
let redoStack = [];
let lastHistorySnapshot = null;
let stickySnapEnabled = false;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const normalizeSettings = (settings) => {
  const saved = settings && typeof settings === "object" ? settings : {};
  const coverStyle = ["linen", "gingham", "plain"].includes(saved.coverStyle) ? saved.coverStyle : "linen";
  const coverColor = /^#[0-9a-f]{6}$/i.test(saved.coverColor || "") ? saved.coverColor : "#c97591";
  const paperStyle = ["blank", "lined", "dotted"].includes(saved.paperStyle) ? saved.paperStyle : "blank";
  const paperAccentColor = /^#[0-9a-f]{6}$/i.test(saved.paperAccentColor || "") ? saved.paperAccentColor : "#c97591";
  const writingFont = ["lora", "nunito", "kalam"].includes(saved.writingFont) ? saved.writingFont : "lora";
  const palette = ["rose", "plum", "botanical", "lavender", "custom"].includes(saved.palette)
    ? saved.palette
    : Object.entries(PALETTES).find(([, colors]) => (
      colors.coverColor === coverColor && colors.paperAccentColor === paperAccentColor
    ))?.[0] || "custom";
  return { coverStyle, coverColor, paperStyle, palette, paperAccentColor, writingFont };
};

const createBlock = (type, values = {}) => ({ id: crypto.randomUUID(), type, ...values });

const normalizePages = (pages) => {
  const validPages = Array.isArray(pages)
    ? [...new Set(pages.filter((pageId) => typeof pageId === "string" && pageId.trim()))]
    : [];
  return validPages.length ? validPages : [crypto.randomUUID()];
};

const contentFromRecord = (record) => {
  const pages = normalizePages(record.settings?.pages);
  const validTypes = ["text", "heading", "sticky", "link", "photo", "audio"];
  const blocks = Array.isArray(record.blocks)
    ? record.blocks
      .filter((block) => block && validTypes.includes(block.type))
      .map((block) => ({ ...block, id: typeof block.id === "string" ? block.id : crypto.randomUUID() }))
    : [];
  if (!blocks.length && record.description) blocks.push(createBlock("text", { text: record.description }));
  const pageIds = new Set(pages);
  const normalizedBlocks = blocks.map((block) => ({
    ...block,
    pageId: pageIds.has(block.pageId) ? block.pageId : pages[0],
  }));
  return { pages, blocks: normalizedBlocks };
};

const blocksInPageOrder = () => activePages.flatMap((pageId) => (
  activeBlocks.filter((block) => block.pageId === pageId)
));

const blocksOnCurrentPage = () => activeBlocks.filter((block) => block.pageId === activePageId);

const bodyFromBlocks = (blocks) => blocks.map((block) => {
  if (block.type === "text" || block.type === "heading" || block.type === "sticky") return block.text || "";
  if (block.type === "link") return [block.label, block.url].filter(Boolean).join(" ");
  if (block.type === "photo") return block.caption ? `Portrait: ${block.caption}` : "";
  if (block.type === "audio") return block.caption ? `Voice note: ${block.caption}` : "";
  return "";
}).filter(Boolean).join("\n\n");

const getPayload = () => {
  const blocks = blocksInPageOrder().map((block) => ({ ...block }));
  return {
    name: characterName.value.trim(),
    description: bodyFromBlocks(blocks),
    blocks,
    settings: { ...normalizeSettings(activeSettings), pages: [...activePages] },
  };
};

const editorStateSnapshot = () => JSON.stringify({
  name: characterName.value,
  blocks: activeBlocks,
  pages: activePages,
  pageId: activePageId,
  settings: activeSettings,
});

const updateHistoryControls = () => {
  undoCharacterActionButton.disabled = undoStack.length === 0;
  redoCharacterActionButton.disabled = redoStack.length === 0;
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

const renderAppearance = () => {
  const settings = normalizeSettings(activeSettings);
  activeSettings = settings;
  characterCoverPreview.dataset.style = settings.coverStyle;
  characterCoverPreview.style.setProperty("--cover-color", settings.coverColor);
  characterCoverPreview.style.setProperty("--cover-text-color", getCoverTextColor(settings.coverColor));
  characterCanvasStage.dataset.paperStyle = settings.paperStyle;
  characterCanvasStage.style.setProperty("--paper-accent", settings.paperAccentColor);
  characterEditor.dataset.writingFont = settings.writingFont;
  characterCoverStyle.value = settings.coverStyle;
  characterCoverColor.value = settings.coverColor;
  characterPalettePreset.value = settings.palette;
  characterPaperStyle.value = settings.paperStyle;
  characterWritingFont.value = settings.writingFont;
  characterPaperAccentColor.value = settings.paperAccentColor;
  characterCoverTitle.textContent = characterName.value.trim() || "Untitled character";
};

const renderPageControls = () => {
  characterPageSelect.replaceChildren();
  activePages.forEach((pageId, index) => {
    const option = document.createElement("option");
    option.value = pageId;
    option.textContent = `Page ${index + 1}`;
    characterPageSelect.append(option);
  });
  characterPageSelect.value = activePageId;
  deleteCharacterPageButton.disabled = activePages.length <= 1;
};

const updateDraftStatus = (trackHistory = true) => {
  const payload = getPayload();
  const changed = savedPayload
    ? payload.name !== savedPayload.name
      || payload.description !== savedPayload.description
      || JSON.stringify(payload.blocks) !== JSON.stringify(savedPayload.blocks)
      || JSON.stringify(payload.settings) !== JSON.stringify(savedPayload.settings)
    : Boolean(
      payload.name
      || payload.description
      || activePages.length > 1
      || JSON.stringify(payload.settings) !== JSON.stringify({ ...DEFAULT_SETTINGS, pages: activePages }),
    );
  characterSaveStatus.textContent = changed ? "Unsaved changes" : savedPayload ? "Saved to cloud" : "Draft not saved";
  if (trackHistory) recordHistoryChange();
};

const restoreEditorSnapshot = (snapshot) => {
  const focusedElement = document.activeElement;
  const focusId = focusedElement?.id;
  const focusBlockId = focusedElement?.closest?.(".journal-block")?.dataset.blockId;
  const focusClass = typeof focusedElement?.className === "string" ? focusedElement.className : "";
  const focusLabel = focusedElement?.getAttribute?.("aria-label");
  const selectionStart = typeof focusedElement?.selectionStart === "number" ? focusedElement.selectionStart : null;
  const selectionEnd = typeof focusedElement?.selectionEnd === "number" ? focusedElement.selectionEnd : null;
  const state = JSON.parse(snapshot);
  characterName.value = state.name;
  activeBlocks = state.blocks;
  activePages = normalizePages(state.pages);
  activePageId = activePages.includes(state.pageId) ? state.pageId : activePages[0];
  activeSettings = normalizeSettings(state.settings);
  renderAppearance();
  renderBlocks();

  let target = focusId ? document.getElementById(focusId) : null;
  if (!target && focusBlockId) {
    const blockElement = [...characterCanvasStage.querySelectorAll("[data-block-id]")]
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

const undoCharacterAction = () => {
  if (!undoStack.length) return;
  redoStack.push(editorStateSnapshot());
  restoreEditorSnapshot(undoStack.pop());
  lastHistorySnapshot = editorStateSnapshot();
  updateDraftStatus(false);
  updateHistoryControls();
};

const redoCharacterAction = () => {
  if (!redoStack.length) return;
  undoStack.push(editorStateSnapshot());
  if (undoStack.length > 100) undoStack.shift();
  restoreEditorSnapshot(redoStack.pop());
  lastHistorySnapshot = editorStateSnapshot();
  updateDraftStatus(false);
  updateHistoryControls();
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
  characterCanvasStage.querySelector(`[data-block-id="${duplicate.id}"] input, [data-block-id="${duplicate.id}"] textarea`)?.focus();
};

const removeBlock = (index) => {
  const block = blocksOnCurrentPage()[index];
  if (!block) return;
  activeBlocks.splice(activeBlocks.indexOf(block), 1);
  renderBlocks();
  updateDraftStatus();
};

const renderBlocks = () => {
  renderPageControls();
  characterBlocks.replaceChildren();
  characterStickyCanvas.replaceChildren();
  const pageBlocks = blocksOnCurrentPage();
  characterBlocksEmpty.hidden = pageBlocks.length > 0;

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
      photo: "Portrait",
      audio: "Voice note",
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
      input.placeholder = "Describe this character...";
      input.setAttribute("aria-label", "Character profile text");
      input.value = block.text || "";
      attachBlockInput(input, block, "text");
      section.append(input);
    } else if (block.type === "heading") {
      const input = document.createElement("input");
      input.className = "journal-heading-input";
      input.type = "text";
      input.maxLength = 160;
      input.placeholder = "Section heading";
      input.setAttribute("aria-label", "Profile section heading");
      input.value = block.text || "";
      attachBlockInput(input, block, "text");
      section.append(input);
    } else if (isSticky) {
      const sticky = document.createElement("div");
      sticky.className = "journal-sticky-block";
      sticky.dataset.color = ["yellow", "rose", "lavender", "mint"].includes(block.color) ? block.color : "yellow";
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
      const colorControls = document.createElement("div");
      colorControls.className = "journal-sticky-controls";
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
      input.setAttribute("aria-label", "Character sticky note text");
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
      title.textContent = block.type === "photo" ? "Portrait block" : "Voice note block";
      const description = document.createElement("small");
      description.textContent = block.type === "photo"
        ? "Portrait uploads and placement will be available in a later update."
        : "Audio uploads and playback will be available in a later update.";
      const caption = document.createElement("input");
      caption.className = "journal-link-input";
      caption.type = "text";
      caption.maxLength = 180;
      caption.placeholder = block.type === "photo" ? "Portrait caption or alt text" : "Voice note title or detail";
      caption.setAttribute("aria-label", block.type === "photo" ? "Portrait caption or alt text" : "Voice note title or detail");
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

    const container = isSticky ? characterStickyCanvas : characterBlocks;
    container.append(section);

    if (isSticky) {
      const stageWidth = Math.max(characterCanvasStage.clientWidth, 1);
      const stageHeight = Math.max(characterCanvasStage.clientHeight, 1);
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
        const stageRect = characterCanvasStage.getBoundingClientRect();
        const noteRect = section.getBoundingClientRect();
        const offsetX = event.clientX - noteRect.left;
        const offsetY = event.clientY - noteRect.top;
        header.setPointerCapture(event.pointerId);
        const onMove = (moveEvent) => {
          const width = Math.max(characterCanvasStage.clientWidth, 1);
          const height = Math.max(characterCanvasStage.clientHeight, 1);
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
          header.removeEventListener("pointermove", onMove);
          header.removeEventListener("pointerup", onEnd);
          header.removeEventListener("pointercancel", onEnd);
          updateDraftStatus();
        };
        header.addEventListener("pointermove", onMove);
        header.addEventListener("pointerup", onEnd, { once: true });
        header.addEventListener("pointercancel", onEnd, { once: true });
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
        const width = Math.max(characterCanvasStage.clientWidth, 1);
        const height = Math.max(characterCanvasStage.clientHeight, 1);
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
  characterCanvasStage.querySelector(`[data-block-id="${block.id}"] input, [data-block-id="${block.id}"] textarea`)?.focus();
};

const addPage = () => {
  activePageId = crypto.randomUUID();
  activePages.push(activePageId);
  renderBlocks();
  updateDraftStatus();
};

const deleteCurrentPage = () => {
  if (activePages.length <= 1) return;
  const pageIndex = activePages.indexOf(activePageId);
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
  let linkIndex = 0;
  for (const block of activeBlocks) {
    if (block.type !== "link") continue;
    linkIndex += 1;
    if (block.pageId !== activePageId) {
      activePageId = block.pageId;
      renderBlocks();
      lastHistorySnapshot = editorStateSnapshot();
    }
    const url = getSafeExternalUrl(block.url);
    const inputs = characterBlocks.querySelectorAll(`[data-block-id="${block.id}"] input`);
    if (!block.label?.trim()) {
      inputs[0]?.setCustomValidity("Add a label for this link.");
      inputs[0]?.reportValidity();
      characterSaveStatus.textContent = `Add a label to link ${linkIndex}`;
      return false;
    }
    inputs[0]?.setCustomValidity("");
    if (!url) {
      inputs[1]?.setCustomValidity("Use a valid http or https address.");
      inputs[1]?.reportValidity();
      characterSaveStatus.textContent = `Add a valid http or https URL to link ${linkIndex}`;
      return false;
    }
    inputs[1]?.setCustomValidity("");
    block.url = url;
  }
  return true;
};

const openEditor = (record = null) => {
  if (record) {
    const content = contentFromRecord(record);
    activeBlocks = content.blocks;
    activePages = content.pages;
    activePageId = activePages[0];
    activeSettings = normalizeSettings(record.settings);
  } else {
    activeBlocks = [];
    activePages = [crypto.randomUUID()];
    activePageId = activePages[0];
    activeSettings = { ...DEFAULT_SETTINGS };
  }
  characterName.value = record?.name || "";
  const date = record?.created_at ? new Date(record.created_at) : new Date();
  characterDate.dateTime = date.toISOString().slice(0, 10);
  characterDate.textContent = date.toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" });
  savedPayload = null;
  renderAppearance();
  renderBlocks();
  resetHistory();
  if (record) {
    savedPayload = getPayload();
    characterSaveStatus.textContent = "Saved to cloud";
  } else {
    characterSaveStatus.textContent = "Draft not saved";
  }
  characterName.focus();
};

const resetEditor = () => openEditor(null);

characterName.addEventListener("input", () => {
  renderAppearance();
  updateDraftStatus();
});
document.querySelectorAll("[data-add-character-block]").forEach((button) => {
  button.addEventListener("click", () => addBlock(button.dataset.addCharacterBlock));
});
addCharacterPageButton.addEventListener("click", addPage);
deleteCharacterPageButton.addEventListener("click", deleteCurrentPage);
characterPageSelect.addEventListener("change", () => {
  if (!activePages.includes(characterPageSelect.value)) return;
  activePageId = characterPageSelect.value;
  renderBlocks();
  lastHistorySnapshot = editorStateSnapshot();
});
document.querySelector("#undoCharacterAction").addEventListener("click", undoCharacterAction);
document.querySelector("#redoCharacterAction").addEventListener("click", redoCharacterAction);
characterCoverStyle.addEventListener("change", () => {
  activeSettings.coverStyle = characterCoverStyle.value;
  renderAppearance();
  updateDraftStatus();
});
characterCoverColor.addEventListener("input", () => {
  activeSettings.coverColor = characterCoverColor.value;
  activeSettings.palette = "custom";
  renderAppearance();
  updateDraftStatus();
});
characterPalettePreset.addEventListener("change", () => {
  const palette = characterPalettePreset.value;
  activeSettings.palette = palette;
  if (PALETTES[palette]) {
    activeSettings.coverColor = PALETTES[palette].coverColor;
    activeSettings.paperAccentColor = PALETTES[palette].paperAccentColor;
  }
  renderAppearance();
  updateDraftStatus();
});
characterPaperStyle.addEventListener("change", () => {
  activeSettings.paperStyle = characterPaperStyle.value;
  renderAppearance();
  updateDraftStatus();
});
characterWritingFont.addEventListener("change", () => {
  activeSettings.writingFont = characterWritingFont.value;
  renderAppearance();
  updateDraftStatus();
});
characterPaperAccentColor.addEventListener("input", () => {
  activeSettings.paperAccentColor = characterPaperAccentColor.value;
  activeSettings.palette = "custom";
  renderAppearance();
  updateDraftStatus();
});
stickySnapToggle.addEventListener("click", () => {
  stickySnapEnabled = !stickySnapEnabled;
  stickySnapToggle.setAttribute("aria-pressed", String(stickySnapEnabled));
  stickySnapToggle.textContent = `Snap: ${stickySnapEnabled ? "on" : "off"}`;
});
document.addEventListener("keydown", (event) => {
  if (characterEditor.hidden || event.isComposing || !(event.ctrlKey || event.metaKey)) return;
  const key = event.key.toLowerCase();
  if (key === "z") {
    event.preventDefault();
    if (event.shiftKey) redoCharacterAction();
    else undoCharacterAction();
  } else if (key === "y") {
    event.preventDefault();
    redoCharacterAction();
  }
});

export const characterEditorController = {
  open: openEditor,
  reset: resetEditor,
  payload: getPayload,
  validate: validateBlocks,
  saved: (record) => openEditor(record),
};
