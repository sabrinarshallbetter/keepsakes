# keepsakes

## Supabase setup

Keepsakes uses Supabase Auth with email and password. Character and journal data is stored in Supabase and protected by row-level security so authenticated users can access only their own rows.

The Journals sidebar item opens [`journals.html`](./journals.html), a dedicated journal list and editor. The Home page's journal shortcuts open the same page; choosing an entry from Home opens that entry for editing.

The Characters sidebar item opens [`characters.html`](./characters.html), a dedicated character collection and editor. Home character cards and the add-character shortcut open the corresponding character on that page.

The Tags and Trash sidebar items open [`tags.html`](./tags.html) and [`trash.html`](./trash.html). Tag assignment is not implemented yet. Saved characters and journal entries can be moved to Trash, restored, or permanently deleted; moving items to Trash is a reversible soft delete.

The journal and character editors support multiple pages with ordered text, heading, sticky-note, external-link, photo-placeholder, and audio-placeholder blocks. Pages and appearance settings are saved per record in JSONB columns, while `body` (journals) and `description` (characters) remain searchable plain-text summaries. Users can add pages and delete them (a populated page requires confirmation, and each record retains at least one page). Undo/redo is available through the editor controls and Control/Command+Z shortcuts. Paper styles include blank, lined, and dotted; users can choose palette presets, custom cover and paper-accent colors, and Lora, Nunito, or Kalam. Cover text automatically switches between light and dark for stronger contrast against the selected cover color. Photo and audio uploads/playback are planned for a later update.

The Keepsakes writing assistant is available from every signed-in workspace page. It can use only characters and journals you select, plus `.txt` or `.md` files you attach in the current browser session. It can draft a character profile or a journal entry, asking which type you want when that is unclear.

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase-schema.sql`](./supabase-schema.sql). If you already ran an earlier version, run the updated script again to add character and journal editor fields, Trash support, and assistant rate-limit support. It no longer creates the legacy starter-template catalog; existing legacy tables are left untouched and are not used by the writing assistant.
3. Copy the project URL and the project's **publishable key** (or legacy `anon` key) from the Supabase API settings into [`supabase-config.js`](./supabase-config.js).
   - These values are intended to be used in a browser. Never put a `service_role` or secret key in this app.
4. In Supabase Auth settings, enable email/password sign-in. If email confirmation is enabled, configure the site URL and redirect URLs for your local and deployed addresses.
5. Serve the folder over HTTP rather than opening `index.html` directly. From this directory, run `python3 -m http.server 8000`, then visit `http://localhost:8000`.
6. Create an account on the Keepsakes sign-in screen. After confirming your email if required, sign in; saved characters and journals will sync to the project.

The Supabase JavaScript client is loaded from jsDelivr, so the app needs an internet connection. If setup is incomplete or a sync fails, the sign-in or cloud-status area reports that state. Data is not stored locally as a fallback.

## Writing assistant setup

The assistant uses the OpenAI API through a Supabase Edge Function; a ChatGPT Plus subscription does not include API usage. OpenAI API usage may be billed separately. Only the Supabase account matching the `AI_ALLOWED_EMAIL` function secret can use it. Selected private records, attached file contents, and chat messages are sent to OpenAI for the request. Keepsakes does not save attached files or chat history. Review and edit every draft; the assistant only creates a character or journal after you select the matching Create button.

1. Add an OpenAI API key as the Supabase Function secret named `OPENAI_API_KEY` in the Supabase Dashboard. Never put this key in [`supabase-config.js`](./supabase-config.js) or other browser files.
2. Add a Supabase Function secret named `AI_ALLOWED_EMAIL` with the exact email address used by your Keepsakes account. Other signed-in accounts will be rejected. Update this secret if you change the allowed account.
3. Install and link the [Supabase CLI](https://supabase.com/docs/guides/cli) to your project if you have not already, then deploy from this folder with `supabase functions deploy draft-keepsakes-document`. Keep JWT verification enabled.
4. The Edge Function uses Supabase's server-side `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` environment values. It verifies the signed-in user and reads only the selected character and journal IDs belonging to that user. Do not copy the service-role key into the website.
5. Reload Keepsakes and open **Writing helper**. Attach `.txt` and `.md` files only (up to 3 files, 16,000 characters each); file content stays in the browser until you send a message. The assistant does not upload files to Supabase Storage. Each request sends attached content, selected record content, and the session's chat messages to OpenAI.
6. If you previously deployed the old `suggest-template-sorting` function, you can remove it with `supabase functions delete suggest-template-sorting` after the new function is deployed.

The assistant limits each signed-in account to 10 requests per minute. The Edge Function returns a validated draft but never writes it. The signed-in browser client saves only the character or journal you review and explicitly create, using the existing row-level security policies.