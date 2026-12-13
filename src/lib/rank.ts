const VERSION_BAD =
  /\b(remix|rmx|live|cover|karaoke|tribute|sped[\s-]?up|slowed|nightcore|reverb|\b8d\b|tiktok|mashup|bootleg|instrumental|acoustic|radio edit|extended mix|extended)\b/gi;

const HARD_JUNK = new Set([
  "explicit",
  "shuffle",
  "lyrics",
  "queue",
  "kolejka",
  "up next",
  "devices",
  "download",
  "share",
  "premium",
  "losowo",
  "pobierz",
  "udostepnij",
  "nastepne",
  "now playing",
  "teraz odtwarzane",
]);

const SOLO_JUNK = new Set([
  ...HARD_JUNK,
  "home",
  "search",
  "szukaj",
  "biblioteka",
  "your library",
  "radio",
  "mix",
  "album",
  "playlist",
  "playlista",
  "following",
  "obserwujesz",
  "made for you",
  "see all",
  "zobacz wszystko",
  "playing from",
  "odtwarzanie z",
]);

export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function tokens(value: string): string[] {
  return fold(value)
    .split(" ")
    .filter((token) => token.length > 1);
}

export function tokenOverlap(candidate: string, query: string): number {
  const wanted = tokens(query);
  if (!wanted.length) return 0;
  const hay = new Set(tokens(candidate));
  let hit = 0;
  for (const token of wanted) {
    if (hay.has(token)) hit += 1;
  }
  return hit / wanted.length;
}

export function includesPhrase(haystack: string, needle: string): boolean {
  const needleFolded = fold(needle);
  if (!needleFolded) return false;
  return fold(haystack).includes(needleFolded);
}

export function versionPenalty(text: string, query: string): number {
  const queryFolded = fold(query);
  let penalty = 0;
  for (const match of text.matchAll(VERSION_BAD)) {
    const word = fold(match[0]);
    if (!word || queryFolded.includes(word)) continue;
    if (word === "radio edit") penalty += 18;
    else if (word === "extended" || word === "extended mix") penalty += 22;
    else penalty += 46;
  }
  return penalty;
}

export function cleanField(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—•·|]+|[\s\-–—•·|]+$/g, "")
    .trim();
}

// Section headers and controls that start a line, in the apps' EN and PL UIs.
const JUNK_PREFIX =
  /^(next (in queue|from|up)|playing (from|next)|now playing|up next|autoplay|clear queue|open queue|continue playing|nastepne|dalej w kolejce|w kolejce|odtwarzanie z|odtwarzane z|teraz odtwarzane|wyczysc kolejke|autoodtwarzanie)\b/;

export function isJunkTitle(title: string, artist: string): boolean {
  const folded = fold(title);
  if (!folded) return true;
  if (JUNK_PREFIX.test(folded)) return true;
  if (/^\d{1,2} \d{2}$/.test(folded)) return true;
  if (HARD_JUNK.has(folded)) return true;
  if (!fold(artist) && SOLO_JUNK.has(folded)) return true;
  return false;
}

export function cleanTrack(raw: {
  title: string;
  artist: string;
}): { title: string; artist: string } | null {
  let title = cleanField(raw.title).replace(/^\d{1,3}[.)]\s+/, "");
  let artist = cleanField(raw.artist);
  title = title.replace(/\s+[•·]\s+\d{1,2}:\d{2}$/, "").replace(/\s+\d{1,2}:\d{2}$/, "");
  artist = artist.replace(/\s+\d{1,2}:\d{2}$/, "");
  if (/^\d{1,2}:\d{2}$/.test(title)) return null;
  if (isJunkTitle(title, artist)) return null;
  if (HARD_JUNK.has(fold(artist)) || SOLO_JUNK.has(fold(artist))) artist = "";
  if (title.length < 2) return null;
  if (title.length > 140) title = title.slice(0, 140);
  if (artist.length > 140) artist = artist.slice(0, 140);
  return { title, artist };
}

export function dedupeTracks<T extends { title: string; artist: string }>(
  tracks: T[],
): { tracks: T[]; removed: number } {
  const seen = new Set<string>();
  const kept: T[] = [];
  let removed = 0;
  for (const track of tracks) {
    const key = `${fold(track.title)}|${fold(track.artist)}`;
    if (seen.has(key)) {
      removed += 1;
      continue;
    }
    seen.add(key);
    kept.push(track);
  }
  return { tracks: kept, removed };
}

export type Scored = { score: number; titleOverlap: number };

export function scoreCatalog(input: {
  title: string;
  artist: string;
  version?: string;
  queryTitle: string;
  queryArtist: string;
}): Scored {
  const blob = `${input.title} ${input.version ?? ""}`;
  let score = 0;
  const titleOverlap = tokenOverlap(input.title, input.queryTitle);
  if (includesPhrase(input.title, input.queryTitle)) score += 62;
  else score += Math.round(titleOverlap * 48);
  if (!fold(input.queryArtist)) {
    if (includesPhrase(input.title, input.queryTitle)) score += 16;
  } else if (
    includesPhrase(input.artist, input.queryArtist) ||
    includesPhrase(input.queryArtist, input.artist)
  ) {
    score += 36;
  } else {
    score += Math.round(tokenOverlap(input.artist, input.queryArtist) * 24);
  }
  score -= versionPenalty(blob, `${input.queryTitle} ${input.queryArtist}`);
  if (input.version && !fold(input.version)) score += 6;
  return { score, titleOverlap };
}

export function scoreVideo(input: {
  title: string;
  channel: string;
  queryTitle: string;
  queryArtist: string;
}): Scored {
  const titleOverlap = tokenOverlap(input.title, input.queryTitle);
  let score = 0;
  if (includesPhrase(input.title, input.queryTitle)) score += 58;
  else score += Math.round(titleOverlap * 46);
  const channelHit =
    includesPhrase(input.channel, input.queryArtist) ||
    includesPhrase(input.title, input.queryArtist);
  if (!fold(input.queryArtist)) score += 8;
  else if (channelHit) score += 28;
  else score += Math.round(tokenOverlap(`${input.channel} ${input.title}`, input.queryArtist) * 16);
  if (/-\s*topic$/i.test(input.channel.trim())) score += 34;
  if (/official audio/i.test(input.title)) score += 18;
  else if (/official/i.test(input.title) && channelHit) score += 10;
  if (/lyrics|lyric video|tekst/i.test(input.title)) score -= 40;
  score -= versionPenalty(input.title, `${input.queryTitle} ${input.queryArtist}`);
  return { score, titleOverlap };
}

export function confidentCatalog(scored: Scored): boolean {
  return scored.score >= 64 && scored.titleOverlap >= 0.66;
}

export function confidentVideo(scored: Scored): boolean {
  return scored.score >= 60 && scored.titleOverlap >= 0.66;
}
