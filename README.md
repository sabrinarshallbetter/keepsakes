# keepsakes

## Supabase setup

Keepsakes uses Supabase Auth with email and password. Character and journal data is stored in Supabase and protected by row-level security so authenticated users can access only their own rows.

The Journals sidebar item opens [`journals.html`](./journals.html), a dedicated journal list and editor. The Home page's journal shortcuts open the same page; choosing an entry from Home opens that entry for editing.

The Characters sidebar item opens [`characters.html`](./characters.html), a dedicated character collection and editor. Home character cards and the add-character shortcut open the corresponding character on that page.

The Tags and Trash sidebar items open [`tags.html`](./tags.html) and [`trash.html`](./trash.html). These are authenticated placeholder pages for now; tag assignment and deletion/recovery are not implemented or stored in Supabase yet.

The journal editor supports ordered text, heading, sticky-note, external-link, photo-placeholder, and audio-placeholder blocks. Journal `body` remains a searchable plain-text summary while structured blocks and per-journal cover settings are stored in JSONB columns. Photo and MP3 uploads/playback are planned for a later update.

1. Create a Supabase project.
2. In the Supabase SQL Editor, run [`supabase-schema.sql`](./supabase-schema.sql). If you already ran an earlier version, run the updated script again to add journal blocks and settings and migrate existing journal text into a text block.
3. Copy the project URL and the project's **publishable key** (or legacy `anon` key) from the Supabase API settings into [`supabase-config.js`](./supabase-config.js).
   - These values are intended to be used in a browser. Never put a `service_role` or secret key in this app.
4. In Supabase Auth settings, enable email/password sign-in. If email confirmation is enabled, configure the site URL and redirect URLs for your local and deployed addresses.
5. Serve the folder over HTTP rather than opening `index.html` directly. From this directory, run `python3 -m http.server 8000`, then visit `http://localhost:8000`.
6. Create an account on the Keepsakes sign-in screen. After confirming your email if required, sign in; saved characters and journals will sync to the project.

The Supabase JavaScript client is loaded from jsDelivr, so the app needs an internet connection. If setup is incomplete or a sync fails, the sign-in or cloud-status area reports that state. Data is not stored locally as a fallback.