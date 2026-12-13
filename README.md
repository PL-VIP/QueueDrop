# QueueDrop

Take screenshots of a queue or playlist in Spotify, Apple Music, YouTube Music, Tidal or Deezer, drop them in, and get the same list back as a real playlist.

1. The screenshots are read **in the browser** with [Tesseract.js](https://github.com/naptha/tesseract.js). No API key is needed and nothing is uploaded. The engine (~5 MB, English + Polish) loads from a CDN the first time and is cached after that.
2. Each track is looked up in the iTunes and Deezer catalogs and on YouTube, so you get artwork, 30-second previews and links. This also fixes OCR typos and the odd swapped title and artist.
3. You fix anything that was misread, reorder, and save to:
   - **Spotify**: a private playlist on your account (OAuth with PKCE, all in the browser)
   - **YouTube Music**: a playable queue you can save from YouTube
   - **Apple Music**: a link to each song, plus the list as text for a transfer tool. Creating playlists through Apple's API needs a paid Apple Developer account, so the app doesn't do that.
   - or download a CSV, or copy the list as text

The UI is in English and Polish. It goes by the browser's language, and you can switch in the header.

## Run locally

```sh
cp .env.example .env.local   # optional, for Spotify
npm install
npm run dev                  # http://127.0.0.1:3000
```

Use `127.0.0.1`, not `localhost`: Spotify won't accept `localhost` redirect URIs.

## Deploy to Vercel

1. Import the repo in Vercel. `vercel.json` sets the build. The build writes `.vercel/output` (Nitro's Vercel preset), so you don't need to pick a framework.
2. Optional: add `SPOTIFY_CLIENT_ID` (see below). Without it, Spotify shows as "not set up" and everything else still works.
3. Deploy.

### Spotify

1. Create an app at <https://developer.spotify.com/dashboard> and tick **Web API**.
2. Add the redirect URI `https://<your-domain>/callback/spotify`. For local dev, also add `http://127.0.0.1:3000/callback/spotify`.
3. Set `SPOTIFY_CLIENT_ID`. There is no secret to set.

New Spotify apps start in **Development Mode**. That means the app owner needs Premium and only users you add under *User Management* can sign in (up to 5). Anyone else gets a 403, and the app tells them so. To open it to everyone, apply for extended quota in the dashboard.

The code uses the playlist endpoints from Spotify's February 2026 API changes (`POST /me/playlists`, `POST /playlists/{id}/items`).

### Better screenshot reading (optional)

Tesseract handles clean phone screenshots well. If you want a vision model instead, set `XAI_API_KEY` (and optionally `XAI_MODEL`). Screenshots then go to xAI through the server, and the in-browser reader isn't used.

## Project layout

```
src/
  routes/                 __root (language + config), index, callback/spotify
  components/             queue-app (state and flow), track-row, save-panel
  lib/
    ocr/local.ts          screenshot → text lines in the browser (Tesseract.js)
    ocr/layout.ts         text lines → title/artist rows
    ocr.server.ts         optional: screenshot → tracks via xAI
    music.server.ts       iTunes / Deezer / YouTube lookup, YouTube queue
    queue.functions.ts    server functions the UI calls
    platform.functions.ts language detection, which features are configured
    export/spotify.ts     PKCE sign-in, search, playlist creation
    rank.ts               fuzzy matching shared by server and browser
    i18n.tsx              English and Polish strings
```

`npm run typecheck`, `npm run lint` and `npm test` should all pass.
