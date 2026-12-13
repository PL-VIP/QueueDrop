/**
 * Apple Music export through MusicKit JS v3. The server only signs the
 * developer token (see apple.server.ts); sign-in happens in Apple's own popup
 * and the user token never leaves the browser.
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

const SCRIPT = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
const API = "https://api.music.apple.com";

type MusicKitInstance = {
  authorize(): Promise<string>;
  unauthorize(): Promise<void>;
  isAuthorized: boolean;
  musicUserToken?: string;
  storefrontId?: string;
};

type MusicKitGlobal = {
  configure(options: {
    developerToken: string;
    app: { name: string; build: string };
  }): Promise<MusicKitInstance>;
  getInstance(): MusicKitInstance;
};

declare global {
  interface Window {
    MusicKit?: MusicKitGlobal;
  }
}

let ready: Promise<{ music: MusicKitInstance; developerToken: string }> | null = null;

function loadScript(): Promise<MusicKitGlobal> {
  if (window.MusicKit) return Promise.resolve(window.MusicKit);
  // In dev a bare `process` shim exists on window; MusicKit takes that as a
  // sign it runs in Node and crashes. Hide it while the script evaluates.
  // Production builds have no shim, so this is dev-only.
  const host = window as { process?: unknown };
  const shim = import.meta.env.DEV ? host.process : undefined;
  if (shim) delete host.process;
  const restore = () => {
    if (shim) host.process = shim;
  };
  return new Promise((resolve, reject) => {
    const done = () => {
      restore();
      if (window.MusicKit) resolve(window.MusicKit);
      else reject(new Error("MusicKit missing"));
    };
    document.addEventListener("musickitloaded", done, { once: true });
    if (!document.querySelector(`script[src="${SCRIPT}"]`)) {
      const script = document.createElement("script");
      script.src = SCRIPT;
      script.async = true;
      script.dataset.webComponents = "";
      script.onerror = () => {
        restore();
        reject(new Error("MusicKit failed to load"));
      };
      document.head.appendChild(script);
    }
  });
}

/**
 * Loads MusicKit and configures it. Call it early (e.g. once there are tracks)
 * so the click on "Save" can open Apple's sign-in popup without a delay that
 * would make the browser block it.
 */
export function prepareAppleMusic(getToken: () => Promise<string>) {
  ready ??= (async () => {
    const [MusicKit, developerToken] = await Promise.all([loadScript(), getToken()]);
    const music = await MusicKit.configure({
      developerToken,
      app: { name: "QueueDrop", build: "1.0.0" },
    });
    return { music: music ?? MusicKit.getInstance(), developerToken };
  })();
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

async function api<T>(
  developerToken: string,
  userToken: string,
  path: string,
  init: RequestInit = {},
  attempt = 0,
): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${developerToken}`,
      "Music-User-Token": userToken,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
  if (response.status === 429 && attempt < 4) {
    await sleep(1000 * (attempt + 1));
    return api(developerToken, userToken, path, init, attempt + 1);
  }
  if (response.status === 401) throw new ExportError("auth");
  if (response.status === 403) throw new ExportError("denied", await response.text());
  if (!response.ok) throw new ExportError("failed", `${response.status} ${await response.text()}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : {}) as T;
}

type SongsResponse = {
  results?: {
    songs?: { data?: { id: string; attributes?: { name?: string; artistName?: string } }[] };
  };
};

export async function exportToAppleMusic(
  getToken: () => Promise<string>,
  tracks: Track[],
  name: string,
  description: string,
  onProgress: ExportProgress,
): Promise<ExportResult> {
  const { music, developerToken } = await prepareAppleMusic(getToken);
  let userToken: string;
  try {
    userToken = await music.authorize();
  } catch {
    throw new ExportError("auth");
  }
  if (!userToken) throw new ExportError("auth");

  let storefront = music.storefrontId;
  if (!storefront) {
    const payload = await api<{ data?: { id: string }[] }>(
      developerToken,
      userToken,
      "/v1/me/storefront",
    );
    storefront = payload.data?.[0]?.id ?? "us";
  }

  const ids = await mapLimit(
    tracks,
    4,
    async (track) => {
      const term = [track.artist, track.title].filter(Boolean).join(" ");
      const params = new URLSearchParams({ term, types: "songs", limit: "10" });
      try {
        const payload = await api<SongsResponse>(
          developerToken,
          userToken,
          `/v1/catalog/${storefront}/search?${params}`,
        );
        const candidates: Candidate[] = (payload.results?.songs?.data ?? []).map((song) => ({
          id: song.id,
          title: song.attributes?.name ?? "",
          artist: song.attributes?.artistName ?? "",
        }));
        return bestCandidate(track, candidates)?.id ?? null;
      } catch (error) {
        if (error instanceof ExportError && error.kind !== "failed") throw error;
        return null;
      }
    },
    (done) => onProgress(done, tracks.length),
  );
  const found = ids.filter((id): id is string => Boolean(id));
  if (!found.length) throw new ExportError("empty");

  const created = await api<{ data?: { id: string }[] }>(
    developerToken,
    userToken,
    "/v1/me/library/playlists",
    {
      method: "POST",
      body: JSON.stringify({
        attributes: { name, description },
        relationships: { tracks: { data: found.map((id) => ({ id, type: "songs" })) } },
      }),
    },
  );
  const playlistId = created.data?.[0]?.id;
  return {
    url: playlistId
      ? `https://music.apple.com/library/playlist/${playlistId}`
      : "https://music.apple.com/library/all-playlists/",
    added: found.length,
    total: tracks.length,
    missing: tracks
      .filter((_, index) => !ids[index])
      .map(({ title, artist }) => ({ title, artist })),
  };
}
