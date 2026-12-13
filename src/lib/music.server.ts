import { confidentCatalog, confidentVideo, fold, scoreCatalog, scoreVideo } from "@/lib/rank";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env.server";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 QueueDrop/1.0";

export type CatalogHit = {
  id?: string;
  title: string;
  artist: string;
  version?: string;
  album?: string;
  artwork?: string;
  previewUrl?: string;
  url?: string;
  source: "apple" | "deezer";
};

export type VideoHit = {
  id: string;
  title: string;
  channel: string;
};

export type MatchResult = {
  title: string;
  artist: string;
  album?: string;
  artwork?: string;
  previewUrl?: string;
  appleId?: string;
  appleUrl?: string;
  deezerUrl?: string;
  spotifyUrl: string;
  youtubeId?: string;
  youtubeUrl?: string;
  youtubeMusicUrl?: string;
  youtubeLabel?: string;
  catalog: boolean;
  video: boolean;
};

const memory = new Map<string, MatchResult>();

function remember(key: string, value: MatchResult) {
  if (memory.has(key)) memory.delete(key);
  memory.set(key, value);
  if (memory.size > 200) {
    const oldest = memory.keys().next().value;
    if (oldest) memory.delete(oldest);
  }
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": UA },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

function artworkFromApple(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return url.replace("100x100bb", "300x300bb");
}

async function searchApple(query: string, country: string): Promise<CatalogHit[]> {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=12&country=${country}`;
  const payload = (await getJson(url)) as {
    results?: {
      kind?: string;
      trackId?: number;
      trackName?: string;
      artistName?: string;
      collectionName?: string;
      artworkUrl100?: string;
      previewUrl?: string;
      trackViewUrl?: string;
    }[];
  };
  const hits: CatalogHit[] = [];
  for (const row of payload.results ?? []) {
    if (row.kind !== "song" || !row.trackName) continue;
    hits.push({
      id: row.trackId ? String(row.trackId) : undefined,
      title: row.trackName,
      artist: row.artistName ?? "",
      album: row.collectionName,
      artwork: artworkFromApple(row.artworkUrl100),
      previewUrl: row.previewUrl,
      url: row.trackViewUrl,
      source: "apple",
    });
  }
  return hits;
}

async function searchDeezer(query: string): Promise<CatalogHit[]> {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=12`;
  const payload = (await getJson(url)) as {
    data?: {
      title?: string;
      title_short?: string;
      title_version?: string;
      artist?: { name?: string };
      album?: { title?: string; cover_xl?: string; cover_medium?: string };
      preview?: string;
      link?: string;
    }[];
  };
  const hits: CatalogHit[] = [];
  for (const row of payload.data ?? []) {
    const title = row.title_short || row.title;
    if (!title) continue;
    hits.push({
      title,
      artist: row.artist?.name ?? "",
      version: row.title_version,
      album: row.album?.title,
      artwork: row.album?.cover_xl || row.album?.cover_medium,
      previewUrl: row.preview,
      url: row.link,
      source: "deezer",
    });
  }
  return hits;
}

function extractObjectAfter(html: string, marker: string): unknown | null {
  const markerAt = html.indexOf(marker);
  if (markerAt < 0) return null;
  const start = html.indexOf("{", markerAt);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < html.length; index += 1) {
    const char = html[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function collectVideos(node: unknown, found: VideoHit[], limit: number) {
  if (found.length >= limit || !node) return;
  if (Array.isArray(node)) {
    for (const item of node) collectVideos(item, found, limit);
    return;
  }
  if (typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const renderer = record.videoRenderer;
  if (renderer && typeof renderer === "object") {
    const video = renderer as {
      videoId?: string;
      title?: { runs?: { text?: string }[] };
      ownerText?: { runs?: { text?: string }[] };
      longBylineText?: { runs?: { text?: string }[] };
    };
    const title = video.title?.runs?.[0]?.text ?? "";
    const channel = video.ownerText?.runs?.[0]?.text ?? video.longBylineText?.runs?.[0]?.text ?? "";
    if (video.videoId && title) found.push({ id: video.videoId, title, channel });
  }
  for (const value of Object.values(record)) {
    if (found.length >= limit) return;
    if (value && typeof value === "object") collectVideos(value, found, limit);
  }
}

function findSearchRoot(node: unknown): unknown {
  if (!node || typeof node !== "object") return null;
  if (!Array.isArray(node) && "twoColumnSearchResultsRenderer" in node) {
    return (node as { twoColumnSearchResultsRenderer?: unknown }).twoColumnSearchResultsRenderer;
  }
  const values = Array.isArray(node) ? node : Object.values(node);
  for (const value of values) {
    const found = findSearchRoot(value);
    if (found) return found;
  }
  return null;
}

async function searchYoutube(query: string): Promise<VideoHit[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%3D%3D`;
  const response = await fetch(url, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9,pl;q=0.8" },
    signal: AbortSignal.timeout(18_000),
  });
  if (!response.ok) return [];
  const html = await response.text();
  const data = extractObjectAfter(html, "ytInitialData");
  const root = findSearchRoot(data) ?? data;
  const found: VideoHit[] = [];
  collectVideos(root, found, 15);
  return found;
}

/** iTunes storefronts to search, e.g. "us,pl". Each one costs a request per track. */
function catalogCountries(): string[] {
  const list = (env("CATALOG_COUNTRIES") ?? "us,pl")
    .split(",")
    .map((code) => code.trim().toLowerCase())
    .filter((code) => /^[a-z]{2}$/.test(code));
  return list.length ? [...new Set(list)].slice(0, 4) : ["us"];
}

function spotifySearch(title: string, artist: string): string {
  const query = [artist, title].filter(Boolean).join(" ");
  return `https://open.spotify.com/search/${encodeURIComponent(query)}`;
}

function pickCatalog(
  hits: CatalogHit[],
  queryTitle: string,
  queryArtist: string,
): CatalogHit | null {
  let best: CatalogHit | null = null;
  let bestScore = -1;
  for (const hit of hits) {
    const scored = scoreCatalog({
      title: hit.title,
      artist: hit.artist,
      version: hit.version,
      queryTitle,
      queryArtist,
    });
    if (!confidentCatalog(scored) || scored.score <= bestScore) continue;
    best = hit;
    bestScore = scored.score;
  }
  return best;
}

function pickVideo(hits: VideoHit[], queryTitle: string, queryArtist: string): VideoHit | null {
  let best: VideoHit | null = null;
  let bestScore = -1;
  for (const hit of hits) {
    const scored = scoreVideo({
      title: hit.title,
      channel: hit.channel,
      queryTitle,
      queryArtist,
    });
    if (!confidentVideo(scored) || scored.score <= bestScore) continue;
    best = hit;
    bestScore = scored.score;
  }
  return best;
}

export async function matchQuery(
  queryTitle: string,
  queryArtist: string,
  refresh = false,
): Promise<MatchResult> {
  const key = `${fold(queryTitle)}|${fold(queryArtist)}`;
  if (!refresh) {
    const cached = memory.get(key);
    if (cached) return cached;
  }
  const query = [queryArtist, queryTitle].filter(Boolean).join(" ");
  const [appleHits, deezer, videos] = await Promise.all([
    Promise.all(
      catalogCountries().map((country) =>
        searchApple(query, country).catch(() => [] as CatalogHit[]),
      ),
    ),
    searchDeezer(query).catch(() => [] as CatalogHit[]),
    searchYoutube(query).catch(() => [] as VideoHit[]),
  ]);

  const seen = new Set<string>();
  const catalogHits: CatalogHit[] = [];
  for (const hit of [...appleHits.flat(), ...deezer]) {
    const id = `${hit.source}|${hit.url ?? hit.title}|${hit.artist}`;
    if (seen.has(id)) continue;
    seen.add(id);
    catalogHits.push(hit);
  }
  // The search text is the same either way round, so if nothing fits, check
  // whether the screenshot reader swapped title and artist.
  const catalog =
    pickCatalog(catalogHits, queryTitle, queryArtist) ??
    (queryArtist ? pickCatalog(catalogHits, queryArtist, queryTitle) : null);
  const video =
    pickVideo(videos, queryTitle, queryArtist) ??
    (queryArtist ? pickVideo(videos, queryArtist, queryTitle) : null);
  const apple = catalog?.source === "apple" ? catalog : undefined;
  const deezerHit = catalog?.source === "deezer" ? catalog : undefined;

  const result: MatchResult = {
    title: catalog?.title || queryTitle,
    artist: catalog?.artist || queryArtist,
    album: catalog?.album,
    artwork: catalog?.artwork,
    previewUrl: catalog?.previewUrl,
    appleId: apple?.id,
    appleUrl: apple?.url,
    deezerUrl: deezerHit?.url,
    spotifyUrl: spotifySearch(catalog?.title || queryTitle, catalog?.artist || queryArtist),
    youtubeId: video?.id,
    youtubeUrl: video ? `https://www.youtube.com/watch?v=${video.id}` : undefined,
    youtubeMusicUrl: video ? `https://music.youtube.com/watch?v=${video.id}` : undefined,
    youtubeLabel: video?.title,
    catalog: Boolean(catalog),
    video: Boolean(video),
  };

  // Siblings in the other catalog are looked up by the matched names, which
  // also covers the swapped-title case above.
  const siblingTitle = catalog?.title ?? queryTitle;
  const siblingArtist = catalog?.artist ?? queryArtist;
  if (catalog?.source === "deezer") result.deezerUrl = catalog.url;
  else {
    const sibling = pickCatalog(
      catalogHits.filter((hit) => hit.source === "deezer"),
      siblingTitle,
      siblingArtist,
    );
    if (sibling?.url) result.deezerUrl = sibling.url;
    if (!result.previewUrl && sibling?.previewUrl) result.previewUrl = sibling.previewUrl;
    if (!result.artwork && sibling?.artwork) result.artwork = sibling.artwork;
  }
  if (catalog?.source === "deezer") {
    const sibling = pickCatalog(
      catalogHits.filter((hit) => hit.source === "apple"),
      siblingTitle,
      siblingArtist,
    );
    if (sibling?.url) result.appleUrl = sibling.url;
    if (sibling?.id) result.appleId = sibling.id;
  }

  remember(key, result);
  return result;
}

export async function matchQueries(
  queries: { title: string; artist: string }[],
  refresh = false,
): Promise<MatchResult[]> {
  return Promise.all(
    queries.map(async (query) => {
      try {
        return await matchQuery(query.title, query.artist, refresh);
      } catch {
        return {
          title: query.title,
          artist: query.artist,
          spotifyUrl: spotifySearch(query.title, query.artist),
          catalog: false,
          video: false,
        };
      }
    }),
  );
}

export async function buildYoutubeQueue(videoIds: string[]): Promise<{
  watchUrl: string;
  playlistUrl: string;
  musicUrl: string;
  listId: string;
  included: number;
}> {
  const ids = videoIds.filter((id) => /^[\w-]{11}$/.test(id)).slice(0, 40);
  if (!ids.length) throw new AppError("no_videos");
  const start = `https://www.youtube.com/watch_videos?video_ids=${ids.join(",")}`;
  const response = await fetch(start, {
    redirect: "manual",
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(12_000),
  });
  const location = response.headers.get("location");
  if (!location) {
    return {
      watchUrl: start,
      playlistUrl: start,
      musicUrl: `https://music.youtube.com/watch?v=${ids[0]}`,
      listId: "",
      included: ids.length,
    };
  }
  const url = new URL(location, "https://www.youtube.com");
  const listId = url.searchParams.get("list") ?? "";
  const videoId = url.searchParams.get("v") ?? ids[0];
  if (!/^[\w-]{8,80}$/.test(listId)) {
    return {
      watchUrl: start,
      playlistUrl: start,
      musicUrl: `https://music.youtube.com/watch?v=${ids[0]}`,
      listId: "",
      included: ids.length,
    };
  }
  return {
    watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(listId)}`,
    playlistUrl: `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
    musicUrl: `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}&list=${encodeURIComponent(listId)}`,
    listId,
    included: ids.length,
  };
}
