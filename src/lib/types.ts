export type Shot = {
  id: string;
  name: string;
  dataUrl: string;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  /** What the screenshot said, before any lookup or edit. */
  seenTitle: string;
  seenArtist: string;
  matchedTitle?: string;
  matchedArtist?: string;
  album?: string;
  artwork?: string;
  previewUrl?: string;
  appleId?: string;
  appleUrl?: string;
  deezerUrl?: string;
  spotifyUrl?: string;
  youtubeId?: string;
  youtubeUrl?: string;
  youtubeMusicUrl?: string;
  youtubeLabel?: string;
  catalog: boolean;
  video: boolean;
  matched: boolean;
};

export type QueueLinks = {
  watchUrl: string;
  playlistUrl: string;
  musicUrl: string;
  listId: string;
  included: number;
};

export type Service = "spotify" | "apple" | "youtube";

export type SavedTo = {
  service: Service;
  url: string;
  added: number;
  total: number;
  missing?: { title: string; artist: string }[];
  /** YouTube only: the queue links. */
  links?: QueueLinks;
};

export type HistoryItem = {
  id: string;
  name: string;
  createdAt: string;
  tracks: Track[];
  saved: SavedTo[];
};
