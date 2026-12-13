export const KEYS = {
  draft: "queuedrop.draft.v2",
  history: "queuedrop.history.v2",
  prefs: "queuedrop.prefs.v2",
  /** Set right before leaving for Spotify sign-in, so the save resumes on return. */
  pendingExport: "queuedrop.pending-export",
  /** A message key to toast once on the next page load. */
  flash: "queuedrop.flash",
} as const;

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
}
