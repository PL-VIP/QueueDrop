# QueueDrop

Take screenshots of a queue or playlist in Spotify, Apple Music, YouTube Music, Tidal or Deezer, drop them in, and get the same list back as a real playlist.

1. An xAI vision model reads the track list off each screenshot.
2. Each track is looked up in the iTunes and Deezer catalogs and on YouTube, so you get artwork, 30-second previews and links.
3. You fix anything that was misread, reorder, and save to:
   - **Spotify**: a private playlist on your account (OAuth with PKCE, all in the browser)
   - **Apple Music**: a playlist in your library (MusicKit JS)
   - **YouTube Music**: a playable queue you can save from YouTube
   - or download a CSV, or copy the list as text

The UI is in English and Polish. It goes by the browser's language, and you can switch in the header.

## Run locally

```sh
cp .env.example .env.local   # fill in XAI_API_KEY at least
npm install
npm run dev                  # http://127.0.0.1:3000
```

Use `127.0.0.1`, not `localhost`: Spotify won't accept `localhost` redirect URIs.

## Deploy to Vercel

1. Import the repo in Vercel. `vercel.json` sets the build. The build writes `.vercel/output` (Nitro's Vercel preset), so you don't need to pick a framework.
2. Add the environment variables from `.env.example`. Only `XAI_API_KEY` is required. Spotify and Apple Music show as "not set up" until their variables are there.
3. Deploy.

### Spotify

1. Create an app at <https://developer.spotify.com/dashboard> and tick **Web API**.
2. Add the redirect URI `https://<your-domain>/callback/spotify`. For local dev, also add `http://127.0.0.1:3000/callback/spotify`.
3. Set `SPOTIFY_CLIENT_ID`. There is no secret to set.

New Spotify apps start in **Development Mode**. That means the app owner needs Premium and only users you add under *User Management* can sign in (up to 5). Anyone else gets a 403, and the app tells them so. To open it to everyone, apply for extended quota in the dashboard.

The code uses the playlist endpoints from Spotify's February 2026 API changes (`POST /me/playlists`, `POST /playlists/{id}/items`).

### Apple Music

1. You need a paid Apple Developer account. Under *Certificates, IDs & Profiles → Identifiers*, create a **Media ID** with MusicKit enabled.
2. Under *Keys*, create a key with **Media Services (MusicKit)** enabled and download the `.p8` file.
3. Set `APPLE_MUSIC_TEAM_ID`, `APPLE_MUSIC_KEY_ID` and `APPLE_MUSIC_PRIVATE_KEY` (the contents of the `.p8` file).

The server signs a short-lived developer token, and the page fetches it when it needs it. Users sign in through Apple's own popup and need an Apple Music subscription to save playlists. Tracks are searched in the user's own storefront, so the IDs are ones their account can actually add.

## Project layout

```
src/
  routes/                 __root (language + config), index, callback/spotify
  components/             queue-app (state and flow), track-row, save-panel
  lib/
    ocr.server.ts         screenshot → tracks (xAI Responses API)
    music.server.ts       iTunes / Deezer / YouTube lookup, YouTube queue
    apple.server.ts       MusicKit developer token (ES256 JWT)
    queue.functions.ts    server functions the UI calls
    platform.functions.ts language detection, which exports are configured
    export/spotify.ts     PKCE sign-in, search, playlist creation
    export/apple-music.ts MusicKit sign-in, catalog search, library playlist
    rank.ts               fuzzy matching shared by server and browser
    i18n.tsx              English and Polish strings
```

`npm run typecheck`, `npm run lint` and `npm test` should all pass.
