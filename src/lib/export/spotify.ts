/**
 * Spotify export, entirely in the browser: Authorization Code with PKCE, so
 * there is no client secret anywhere. The token lives in localStorage.
 *
 * Uses the playlist endpoints from Spotify's February 2026 Web API changes:
 * POST /me/playlists and POST /playlists/{id}/items. Search is capped at 10
 * results per request for apps created after that change.
 */
import type { Track } from "@/lib/types";
import {
  bestCandidate,
  ExportError,
  mapLimit,
  sleep,
  type Candidate,
  type ExportProgress,
  type ExportResult,
} from "./common";

const SCOPES = "playlist-modify-private playlist-modify-public";
const TOKEN_KEY = "queuedrop.spotify.token";
const PKCE_KEY = "queuedrop.spotify.pkce";
const API = "https://api.spotify.com/v1";

type StoredToken = { access: string; refresh?: string; expires: number };

export function spotifyRedirectUri(): string {
  return `${window.location.origin}/callback/spotify`;
}

function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const array = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of array) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomString(length: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(length))).slice(0, length);
}

function readToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as StoredToken) : null;
  } catch {
    return null;
  }
}

function storeToken(payload: { access_token: string; refresh_token?: string; expires_in: number }) {
  const previous = readToken();
  const token: StoredToken = {
    access: payload.access_token,
    refresh: payload.refresh_token ?? previous?.refresh,
    expires: Date.now() + payload.expires_in * 1000,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(token));
}

export function spotifyConnected(): boolean {
  return readToken() !== null;
}

export function spotifyDisconnect() {
  localStorage.removeItem(TOKEN_KEY);
}

/** Sends the browser to Spotify. Comes back to /callback/spotify. */
export async function spotifySignIn(clientId: string) {
  const verifier = randomString(64);
  const state = randomString(16);
  const challenge = base64url(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  );
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state }));
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: spotifyRedirectUri(),
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
    scope: SCOPES,
  }).toString();
  window.location.assign(url.toString());
}

/** Called on /callback/spotify. Throws ExportError("auth") if anything doesn't line up. */
export async function spotifyFinishSignIn(clientId: string, params: URLSearchParams) {
  const saved = sessionStorage.getItem(PKCE_KEY);
  sessionStorage.removeItem(PKCE_KEY);
  const code = params.get("code");
  if (!saved || !code) throw new ExportError("auth", params.get("error") ?? "missing code");
  const { verifier, state } = JSON.parse(saved) as { verifier: string; state: string };
  if (params.get("state") !== state) throw new ExportError("auth", "state mismatch");

  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: "authorization_code",
      code,
      redirect_uri: spotifyRedirectUri(),
      code_verifier: verifier,
    }),
  });
  if (!response.ok) throw new ExportError("auth", await response.text());
  storeToken(await response.json());
}

async function accessToken(clientId: string): Promise<string> {
  const token = readToken();
  if (!token) throw new ExportError("auth");
  if (token.expires - 60_000 > Date.now()) return token.access;
  if (!token.refresh) throw new ExportError("auth");
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      grant_type: "refresh_token",
      refresh_token: token.refresh,
    }),
  });
  if (!response.ok) {
    spotifyDisconnect();
    throw new ExportError("auth");
  }
  storeToken(await response.json());
  return readToken()!.access;
}

async function api<T>(
  clientId: string,
  path: string,
  init: RequestInit = {},
  attempt = 0,
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${await accessToken(clientId)}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (response.status === 429 && attempt < 4) {
    const wait = Number(response.headers.get("Retry-After") ?? "1");
    await sleep(Math.min(10, Math.max(1, wait)) * 1000);
    return api(clientId, path, init, attempt + 1);
  }
  if (response.status === 401) {
    spotifyDisconnect();
    throw new ExportError("auth");
  }
  if (response.status === 403) throw new ExportError("denied", await response.text());
  if (!response.ok) throw new ExportError("failed", `${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

type SearchResponse = {
  tracks?: { items?: { uri: string; name: string; artists?: { name: string }[] }[] };
};

async function search(clientId: string, q: string): Promise<Candidate[]> {
  const params = new URLSearchParams({ q, type: "track", limit: "10", market: "from_token" });
  const payload = await api<SearchResponse>(clientId, `/search?${params}`);
  return (payload.tracks?.items ?? []).map((item) => ({
    id: item.uri,
    title: item.name,
    artist: (item.artists ?? []).map((artist) => artist.name).join(", "),
  }));
}

async function findUri(clientId: string, track: Track): Promise<string | null> {
  const strip = (value: string) => value.replace(/["]/g, "");
  if (track.artist) {
    const strict = await search(
      clientId,
      `track:${strip(track.title)} artist:${strip(track.artist)}`,
    );
    const hit = bestCandidate(track, strict);
    if (hit) return hit.id;
  }
  const loose = await search(clientId, [track.artist, track.title].filter(Boolean).join(" "));
  return bestCandidate(track, loose)?.id ?? null;
}

export async function exportToSpotify(
  clientId: string,
  tracks: Track[],
  name: string,
  description: string,
  onProgress: ExportProgress,
): Promise<ExportResult> {
  const uris = await mapLimit(
    tracks,
    3,
    (track) =>
      findUri(clientId, track).catch((error) => {
        if (error instanceof ExportError && error.kind !== "failed") throw error;
        return null;
      }),
    (done) => onProgress(done, tracks.length),
  );
  const found = uris.filter((uri): uri is string => Boolean(uri));
  if (!found.length) throw new ExportError("empty");

  const playlist = await api<{ id: string; external_urls?: { spotify?: string } }>(
    clientId,
    "/me/playlists",
    {
      method: "POST",
      body: JSON.stringify({ name, description, public: false }),
    },
  );
  for (let start = 0; start < found.length; start += 100) {
    await api(clientId, `/playlists/${playlist.id}/items`, {
      method: "POST",
      body: JSON.stringify({ uris: found.slice(start, start + 100) }),
    });
  }
  return {
    url: playlist.external_urls?.spotify ?? `https://open.spotify.com/playlist/${playlist.id}`,
    added: found.length,
    total: tracks.length,
    missing: tracks
      .filter((_, index) => !uris[index])
      .map(({ title, artist }) => ({ title, artist })),
  };
}
