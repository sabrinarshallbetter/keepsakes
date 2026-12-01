const FUNCTION_NAME = "draft-keepsakes-document";
const MAX_REFERENCES = 12;
const MAX_FILES = 3;
const MAX_FILE_CHARS = 16000;
const MAX_TOTAL_FILE_CHARS = 40000;

const isValidResponse = (response) => {
  if (
    !response
    || typeof response.reply !== "string"
    || response.reply.length > 1200
    || !response.draft
    || !["none", "ready"].includes(response.draft.status)
    || !["none", "character", "journal"].includes(response.draft.document_type)
    || typeof response.draft.title !== "string"
    || response.draft.title.length > 100
    || typeof response.draft.content !== "string"
    || response.draft.content.length > 12000
  ) return false;

  if (response.draft.status === "none") {
    return response.draft.document_type === "none"
      && response.draft.title === ""
      && response.draft.content === "";
  }
  return ["character", "journal"].includes(response.draft.document_type)
    && Boolean(response.draft.title.trim())
    && Boolean(response.draft.content.trim());
};

const appendMessage = (log, role, content) => {
  const message = document.createElement("p");
  message.className = `document-assistant-message is-${role}`;
  message.textContent = content;
  log.append(message);
  log.scrollTop = log.scrollHeight;
};

const appendOpenLink = (log, documentType, id) => {
  const link = document.createElement("a");
  link.className = "document-assistant-open-link";
  link.href = `${documentType === "character" ? "characters.html" : "journals.html"}?id=${encodeURIComponent(id)}`;
  link.textContent = documentType === "character" ? "Open character" : "Open journal";
  log.append(link);
  log.scrollTop = log.scrollHeight;
};

const assistantErrorMessage = async (error) => {
  if (error?.context instanceof Response) {
    try {
      const body = await error.context.clone().json();
      if (typeof body.error === "string") return body.error;
    } catch {
      return error.message || "Try again in a moment.";
    }
  }
  return error?.message || "Try again in a moment.";
};

export const mountDocumentAssistant = (supabaseClient) => {
  const appShell = document.querySelector(".app-shell");
  if (!appShell || appShell.dataset.documentAssistantMounted === "true") return;
  appShell.dataset.documentAssistantMounted = "true";

  const root = document.createElement("div");
  root.className = "document-assistant";
  root.innerHTML = `
    <button class="document-assistant-launcher" type="button" aria-expanded="false" aria-controls="documentAssistantPanel">
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5.5h16v11H9l-5 3v-14Z"/><path d="M8 9h8m-8 4h5"/></svg>
      <span>Writing helper</span>
    </button>
    <aside class="document-assistant-panel" id="documentAssistantPanel" aria-label="Keepsakes writing assistant" hidden>
      <header class="document-assistant-header">
        <div><p class="eyebrow section-eyebrow">YOUR KEEPSAKES COMPANION</p><h2>Writing helper</h2></div>
        <button class="document-assistant-close" type="button" aria-label="Close assistant">×</button>
      </header>
      <p class="document-assistant-privacy">Only the characters, journals, or .txt/.md files you select and your chat are sent to OpenAI. Files are not saved by Keepsakes. Review every draft; nothing is saved until you choose Create. API use is billed separately from ChatGPT.</p>
      <section class="document-assistant-sources" aria-labelledby="documentAssistantSourcesTitle">
        <h3 id="documentAssistantSourcesTitle">Use as reference (optional)</h3>
        <p class="document-assistant-hint">Choose up to 12 saved notes or attach up to 3 .txt/.md files (16,000 characters each). Your other Keepsakes content stays private.</p>
        <fieldset>
          <legend>Characters</legend>
          <div class="document-assistant-reference-list" data-reference-list="characters" aria-live="polite"></div>
        </fieldset>
        <fieldset>
          <legend>Journals &amp; world notes</legend>
          <div class="document-assistant-reference-list" data-reference-list="journals" aria-live="polite"></div>
        </fieldset>
        <label class="document-assistant-file-label" for="documentAssistantFiles">Attach .txt or .md files</label>
        <input id="documentAssistantFiles" class="document-assistant-file-input" type="file" accept=".txt,.md,text/plain,text/markdown" multiple />
        <div class="document-assistant-files" aria-live="polite"></div>
      </section>
      <div class="document-assistant-log" role="log" aria-live="polite" aria-relevant="additions text" tabindex="0">
        <p class="document-assistant-message is-assistant">Tell me what you are working on. I can use selected notes to draft a character or journal. If it is not clear which one you want, I will ask.</p>
      </div>
      <section class="document-assistant-draft" aria-label="Draft document review" hidden>
        <h3>Review before saving</h3>
        <p class="document-assistant-draft-type"></p>
        <label class="document-assistant-field-label" for="documentAssistantTitle">Character name</label>
        <input id="documentAssistantTitle" type="text" maxlength="100" />
        <label class="document-assistant-field-label" for="documentAssistantContent">Description</label>
        <textarea id="documentAssistantContent" maxlength="12000" rows="5"></textarea>
        <div class="document-assistant-draft-actions">
          <button class="assistant-secondary-button document-assistant-discard" type="button">Discard draft</button>
          <button class="assistant-primary-button document-assistant-create" type="button">Create character</button>
        </div>
      </section>
      <p class="document-assistant-status" role="status" aria-live="polite"></p>
      <form class="document-assistant-form">
        <label class="sr-only" for="documentAssistantInput">Message the Keepsakes writing helper</label>
        <textarea id="documentAssistantInput" maxlength="1000" rows="2" placeholder="Describe what you want to make..."></textarea>
        <button class="assistant-send" type="submit" aria-label="Send message">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m4 5 16 7-16 7 3-7-3-7Z"/><path d="M7 12h13"/></svg>
        </button>
      </form>
    </aside>
  `;
  appShell.append(root);

  const launcher = root.querySelector(".document-assistant-launcher");
  const panel = root.querySelector(".document-assistant-panel");
  const closeButton = root.querySelector(".document-assistant-close");
  const status = root.querySelector(".document-assistant-status");
  const log = root.querySelector(".document-assistant-log");
  const form = root.querySelector(".document-assistant-form");
  const input = root.querySelector("#documentAssistantInput");
  const fileInput = root.querySelector("#documentAssistantFiles");
  const fileList = root.querySelector(".document-assistant-files");
  const draftPanel = root.querySelector(".document-assistant-draft");
  const draftTypeLabel = root.querySelector(".document-assistant-draft-type");
  const draftTitleLabel = root.querySelector('label[for="documentAssistantTitle"]');
  const draftTitle = root.querySelector("#documentAssistantTitle");
  const draftContentLabel = root.querySelector('label[for="documentAssistantContent"]');
  const draftContent = root.querySelector("#documentAssistantContent");
  const discardButton = root.querySelector(".document-assistant-discard");
  const createButton = root.querySelector(".document-assistant-create");
  const referenceLists = {
    characters: root.querySelector('[data-reference-list="characters"]'),
    journals: root.querySelector('[data-reference-list="journals"]'),
  };
  let references = { characters: [], journals: [] };
  let files = [];
  let conversation = [];
  let activeUserId = null;
  let referencesLoaded = false;
  let pendingDraftType = null;
  let busy = false;
  let requestNumber = 0;

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    status.dataset.error = String(isError);
  };

  const setBusy = (value) => {
    busy = value;
    input.disabled = value;
    form.querySelector("button").disabled = value;
    fileInput.disabled = value;
    root.querySelectorAll(".document-assistant-reference input, .document-assistant-remove-file").forEach((control) => {
      control.disabled = value;
    });
    createButton.disabled = value;
    root.classList.toggle("is-busy", value);
  };

  const setPanelOpen = (open) => {
    panel.hidden = !open;
    launcher.hidden = open;
    launcher.setAttribute("aria-expanded", String(open));
    if (open) input.focus();
    else launcher.focus();
  };

  const renderReferences = () => {
    Object.entries(referenceLists).forEach(([type, list]) => {
      list.replaceChildren();
      if (!references[type].length) {
        const empty = document.createElement("small");
        empty.className = "document-assistant-empty";
        empty.textContent = `No saved ${type} found.`;
        list.append(empty);
        return;
      }

      references[type].forEach((reference, index) => {
        const label = document.createElement("label");
        label.className = "document-assistant-reference";
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = reference.id;
        checkbox.dataset.referenceType = type;
        checkbox.id = `documentAssistantReference-${type}-${index}`;
        const title = document.createElement("span");
        title.textContent = reference.title;
        label.htmlFor = checkbox.id;
        label.append(checkbox, title);
        list.append(label);
      });
    });
  };

  const renderFiles = () => {
    fileList.replaceChildren();
    files.forEach((file) => {
      const row = document.createElement("div");
      row.className = "document-assistant-file";
      const name = document.createElement("span");
      name.textContent = `${file.name} (${file.content.length.toLocaleString()} characters)`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "document-assistant-remove-file";
      remove.dataset.fileId = file.id;
      remove.setAttribute("aria-label", `Remove ${file.name}`);
      remove.textContent = "Remove";
      row.append(name, remove);
      fileList.append(row);
    });
  };

  const selectedReferenceIds = () => ({
    characters: [...referenceLists.characters.querySelectorAll('input[type="checkbox"]:checked')].map((checkbox) => checkbox.value),
    journals: [...referenceLists.journals.querySelectorAll('input[type="checkbox"]:checked')].map((checkbox) => checkbox.value),
  });

  const loadReferences = async () => {
    const userIdAtLoad = activeUserId;
    setStatus("Loading your reference list...");
    try {
      const [charactersResult, journalsResult] = await Promise.all([
        supabaseClient.from("characters").select("id, name").order("name"),
        supabaseClient.from("journals").select("id, title, created_at").order("created_at", { ascending: false }),
      ]);
      if (charactersResult.error) throw charactersResult.error;
      if (journalsResult.error) throw journalsResult.error;
      if (userIdAtLoad !== activeUserId) return;
      references = {
        characters: (charactersResult.data || []).map((item) => ({ id: item.id, title: item.name })),
        journals: (journalsResult.data || []).map((item) => ({ id: item.id, title: item.title })),
      };
      referencesLoaded = true;
      renderReferences();
      setStatus("Select only the notes you want me to use.");
    } catch (error) {
      if (userIdAtLoad !== activeUserId) return;
      console.error("Could not load document assistant references:", error);
      referencesLoaded = false;
      references = { characters: [], journals: [] };
      renderReferences();
      setStatus(`Could not load your reference list: ${error.message || "check the cloud connection and try again."}`, true);
    }
  };

  const handleFiles = async (fileCollection) => {
    const selectedFiles = [...fileCollection];
    if (files.length + selectedFiles.length > MAX_FILES) {
      setStatus(`Attach no more than ${MAX_FILES} files at a time.`, true);
      fileInput.value = "";
      return;
    }
    try {
      const additions = await Promise.all(selectedFiles.map(async (file) => {
        if (!/\.(txt|md)$/i.test(file.name)) {
          throw new Error(`${file.name} is not a .txt or .md file.`);
        }
        if (file.size > MAX_FILE_CHARS) {
          throw new Error(`${file.name} is larger than ${MAX_FILE_CHARS.toLocaleString()} bytes.`);
        }
        const content = await file.text();
        if (content.includes("\u0000")) throw new Error(`${file.name} does not look like a text file.`);
        if (!content.trim()) throw new Error(`${file.name} is empty.`);
        if (content.length > MAX_FILE_CHARS) throw new Error(`${file.name} is too long to attach.`);
        return { id: crypto.randomUUID(), name: file.name, content };
      }));
      const totalChars = [...files, ...additions].reduce((total, file) => total + file.content.length, 0);
      if (totalChars > MAX_TOTAL_FILE_CHARS) {
        throw new Error(`Attached files must total no more than ${MAX_TOTAL_FILE_CHARS.toLocaleString()} characters.`);
      }
      files = [...files, ...additions];
      renderFiles();
      setStatus(`${files.length} file${files.length === 1 ? "" : "s"} ready. File contents stay in this browser until you send a message.`);
    } catch (error) {
      setStatus(error.message || "Could not read that file.", true);
    } finally {
      fileInput.value = "";
    }
  };

  const renderDraft = (draft) => {
    if (draft.status !== "ready") {
      pendingDraftType = null;
      draftPanel.hidden = true;
      return;
    }
    pendingDraftType = draft.document_type;
    const isCharacter = pendingDraftType === "character";
    draftTypeLabel.textContent = isCharacter ? "Character draft" : "Journal draft";
    draftTitleLabel.textContent = isCharacter ? "Character name" : "Journal title";
    draftTitle.value = draft.title;
    draftContentLabel.textContent = isCharacter ? "Description" : "Journal text";
    draftContent.value = draft.content;
    draftContent.rows = isCharacter ? 4 : 7;
    createButton.textContent = isCharacter ? "Create character" : "Create journal";
    draftPanel.hidden = false;
  };

  const sendMessage = async (message) => {
    const sourceIds = selectedReferenceIds();
    const referenceCount = sourceIds.characters.length + sourceIds.journals.length;
    if (referenceCount > MAX_REFERENCES) {
      setStatus(`Select no more than ${MAX_REFERENCES} saved notes at a time.`, true);
      return;
    }
    if (conversation.length >= 10) conversation = conversation.slice(-9);

    conversation.push({ role: "user", content: message });
    appendMessage(log, "user", message);
    renderDraft({ status: "none", document_type: "none", title: "", content: "" });
    const currentRequest = ++requestNumber;
    const userIdAtRequest = activeUserId;
    setStatus("Reading the selected references...");
    setBusy(true);
    try {
      const { data, error } = await supabaseClient.functions.invoke(FUNCTION_NAME, {
        body: {
          messages: conversation,
          sourceIds,
          files: files.map(({ name, content }) => ({ name, content })),
        },
      });
      if (error) throw error;
      if (!isValidResponse(data)) {
        throw new Error("The assistant returned an invalid draft. Please try again.");
      }
      if (currentRequest !== requestNumber || userIdAtRequest !== activeUserId) return;
      conversation.push({ role: "assistant", content: data.reply });
      appendMessage(log, "assistant", data.reply);
      renderDraft(data.draft);
      setStatus(data.draft.status === "ready" ? "Review and edit the draft. It is not saved yet." : "Nothing has been saved.");
    } catch (error) {
      if (currentRequest !== requestNumber || userIdAtRequest !== activeUserId) return;
      console.error("Could not draft a Keepsakes document:", error);
      setStatus(`Could not reach the assistant: ${await assistantErrorMessage(error)}`, true);
    } finally {
      if (currentRequest === requestNumber && userIdAtRequest === activeUserId) setBusy(false);
    }
  };

  const createDocument = async () => {
    if (busy || !pendingDraftType) return;
    const title = draftTitle.value.trim();
    const content = draftContent.value.trim();
    if (!title) {
      draftTitle.reportValidity();
      return;
    }
    if (!content) {
      draftContent.reportValidity();
      return;
    }
    const userIdAtSave = activeUserId;
    try {
      const sessionResult = await supabaseClient.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      if (sessionResult.data.session?.user.id !== userIdAtSave || !userIdAtSave) {
        setStatus("Your sign-in changed. Reopen the assistant and try again.", true);
        return;
      }

      setBusy(true);
      setStatus("Saving the document you approved...");
      let documentId;
      if (pendingDraftType === "character") {
        const { data, error } = await supabaseClient
          .from("characters")
          .insert({ name: title, description: content, user_id: userIdAtSave })
          .select("id")
          .single();
        if (error) throw error;
        documentId = data.id;
      } else {
        const pageId = crypto.randomUUID();
        const { data, error } = await supabaseClient
          .from("journals")
          .insert({
            title,
            body: content,
            blocks: [{ id: crypto.randomUUID(), type: "text", text: content, pageId }],
            settings: {
              coverStyle: "linen",
              coverColor: "#c97591",
              paperStyle: "blank",
              palette: "rose",
              paperAccentColor: "#c97591",
              writingFont: "lora",
              pages: [pageId],
            },
            user_id: userIdAtSave,
          })
          .select("id")
          .single();
        if (error) throw error;
        documentId = data.id;
      }
      if (activeUserId !== userIdAtSave) return;
      const createdType = pendingDraftType;
      renderDraft({ status: "none", document_type: "none", title: "", content: "" });
      setStatus("Your document is saved in Keepsakes.");
      appendOpenLink(log, createdType, documentId);
    } catch (error) {
      if (activeUserId !== userIdAtSave) return;
      console.error("Could not save assistant document:", error);
      setStatus(`Could not save your document: ${error.message || "check your connection and try again."}`, true);
    } finally {
      setBusy(false);
    }
  };

  const clearForUserChange = () => {
    requestNumber += 1;
    activeUserId = null;
    referencesLoaded = false;
    references = { characters: [], journals: [] };
    files = [];
    conversation = [];
    pendingDraftType = null;
    renderReferences();
    renderFiles();
    log.replaceChildren();
    appendMessage(log, "assistant", "Tell me what you are working on. I can use selected notes to draft a character or journal. If it is not clear which one you want, I will ask.");
    draftPanel.hidden = true;
    setStatus("");
    setBusy(false);
    panel.hidden = true;
    launcher.hidden = false;
    launcher.setAttribute("aria-expanded", "false");
  };

  launcher.addEventListener("click", async () => {
    setPanelOpen(true);
    if (activeUserId && referencesLoaded) return;
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) throw error;
      if (!data.session?.user) {
        setStatus("Sign in to use the Keepsakes assistant.", true);
        return;
      }
      activeUserId = data.session.user.id;
      await loadReferences();
    } catch (error) {
      console.error("Could not verify document assistant access:", error);
      setStatus(`Could not verify your account: ${error.message || "check your connection and try again."}`, true);
    }
  });
  closeButton.addEventListener("click", () => setPanelOpen(false));
  fileInput.addEventListener("change", () => { void handleFiles(fileInput.files || []); });
  fileList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-file-id]");
    if (!button) return;
    files = files.filter((file) => file.id !== button.dataset.fileId);
    renderFiles();
    setStatus("File removed from this assistant session.");
  });
  referenceLists.characters.parentElement.addEventListener("change", (event) => {
    if (!event.target.matches('input[type="checkbox"]:checked')) return;
    const count = selectedReferenceIds().characters.length + selectedReferenceIds().journals.length;
    if (count > MAX_REFERENCES) {
      event.target.checked = false;
      setStatus(`Select no more than ${MAX_REFERENCES} saved notes at a time.`, true);
    }
  });
  referenceLists.journals.parentElement.addEventListener("change", (event) => {
    if (!event.target.matches('input[type="checkbox"]:checked')) return;
    const count = selectedReferenceIds().characters.length + selectedReferenceIds().journals.length;
    if (count > MAX_REFERENCES) {
      event.target.checked = false;
      setStatus(`Select no more than ${MAX_REFERENCES} saved notes at a time.`, true);
    }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = input.value.trim();
    if (!message || busy) return;
    input.value = "";
    void sendMessage(message);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  discardButton.addEventListener("click", () => {
    renderDraft({ status: "none", document_type: "none", title: "", content: "" });
    setStatus("Draft discarded. No document was saved.");
  });
  createButton.addEventListener("click", () => { void createDocument(); });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) setPanelOpen(false);
  });
  supabaseClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || !session) {
      clearForUserChange();
      return;
    }
    if (activeUserId && session.user.id !== activeUserId) clearForUserChange();
  });
};
