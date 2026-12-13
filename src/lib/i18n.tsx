/* eslint-disable react-refresh/only-export-components -- locale helpers live next to the provider */
import { createContext, useContext, type ReactNode } from "react";
import type { ErrorCode } from "@/lib/errors";

export const LOCALES = ["en", "pl"] as const;
export type Locale = (typeof LOCALES)[number];
export const LANG_COOKIE = "qd-lang";

/** First supported language from a preference list (cookie or Accept-Language). English otherwise. */
export function pickLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split("-")[0];
    if ((LOCALES as readonly string[]).includes(base)) return base as Locale;
  }
  return "en";
}

/** Polish has three plural forms: 1 utwór, 2–4 utwory, 5+ utworów (but 22 utwory, 25 utworów). */
function plPlural(n: number, one: string, few: string, many: string) {
  if (n === 1) return one;
  const tens = n % 100;
  const units = n % 10;
  if (units >= 2 && units <= 4 && (tens < 10 || tens >= 20)) return few;
  return many;
}

const en = {
  metaDescription:
    "Turn screenshots of a Spotify, Apple Music or YouTube Music queue into a playlist you can save.",
  title: "Turn a screenshot of your queue into a playlist.",
  intro:
    "Works with screenshots from Spotify, Apple Music, YouTube Music, Tidal and Deezer. Check what was read, fix anything that's off, then save it.",
  readLocally: "Screenshots are read on your device. They're never uploaded.",
  language: "Language",

  shotsHeading: "Screenshots",
  dropTitle: "Drop screenshots here",
  dropHint: "or tap to pick them. PNG, JPG or WEBP, up to 6. They're read left to right.",
  moveShotLeft: "Move screenshot left",
  moveShotRight: "Move screenshot right",
  removeShot: "Remove screenshot",
  read: "Read tracks",
  reading: "Reading…",
  readingShot: (i: number, n: number) => `Reading screenshot ${i} of ${n}`,
  loadingOcr: (percent: number) => `Loading text recognition… ${percent}%`,
  matching: (i: number, n: number) => `Looking up ${i} of ${n}`,

  trackCount: (n: number) => `${n} ${n === 1 ? "track" : "tracks"}`,
  matchedCount: (n: number) => `${n} matched`,
  missingCount: (n: number) => `${n} not found`,
  clear: "Clear",
  addTrack: "Add a track by hand",
  titleLabel: (i: number) => `Title, track ${i}`,
  artistLabel: (i: number) => `Artist, track ${i}`,
  artistPlaceholder: "Artist",
  titlePlaceholder: "Title",
  pending: "looking up…",
  notFound: "not found",
  videoOnly: "YouTube only",
  duplicate: "duplicate",
  edited: "edited — look up again",
  playPreview: "Play 30-second preview",
  stopPreview: "Stop preview",
  moveUp: "Move up",
  moveDown: "Move down",
  rematch: "Look up again",
  revert: "Go back to what was read",
  remove: "Remove track",
  rematched: "Found it.",
  stillMissing: "Still no confident match.",
  dupesRemoved: (n: number) => `Skipped ${n} ${n === 1 ? "duplicate" : "duplicates"}.`,
  readDone: (n: number, found: number) => `${n} ${n === 1 ? "track" : "tracks"}, ${found} matched.`,
  nothingRead:
    "Couldn't find any songs in these screenshots. Make sure titles and artists are visible.",

  saveHeading: "Save",
  playlistName: "Playlist name",
  defaultName: "From QueueDrop",
  notConfigured: "Not set up on this deployment.",
  saveTo: (service: string) => `Save to ${service}`,
  saving: "Saving…",
  connecting: "Connecting…",
  searching: (i: number, n: number) => `Searching ${i} of ${n}`,
  disconnect: "Disconnect",
  spotifyNote: "Creates a private playlist on your Spotify account.",
  handoffNote: (service: string) =>
    `Copies the list and opens TuneMyMusic. Paste it there, sign in with ${service}, and it builds the playlist.`,
  handoffButton: "Copy & open TuneMyMusic",
  handoffLink: "Use TuneMyMusic instead.",
  handoffCopied: (service: string) =>
    `List copied. On TuneMyMusic, paste it into the text box, then choose ${service}.`,
  handoffCopyFailed: "Couldn't copy the list. Use “Copy as text” below.",
  spotifyNotOnList:
    "Can't sign in here? This app's Spotify access is limited to a few invited accounts.",
  appleSongByVSong: "Or open the songs one by one.",
  hideSongs: "Hide songs",
  searchOnly: "search",
  youtubeNote: "Builds a queue you can play right away and save from YouTube.",
  saved: (service: string, added: number, total: number) =>
    `Saved ${added} of ${total} to ${service}.`,
  openPlaylist: "Open playlist",
  openYouTubeMusic: "Open in YouTube Music",
  openYouTube: "Open on YouTube",
  skipped: "Couldn't find:",
  csv: "Download CSV",
  copyText: "Copy as text",
  copied: "Copied.",
  previewLabel: "30-second preview",
  queueTitle: "YouTube queue",

  historyHeading: "Recent",
  historyEmpty: "Playlists you save show up here. They stay in this browser.",
  historyMeta: (date: string, n: number) => `${date} · ${n} ${n === 1 ? "track" : "tracks"}`,
  restore: "Open",
  restored: "Playlist restored.",
  removeHistory: "Remove from recent",

  errorTitle: "Something broke",
  errorFallback: "Something went wrong. Reload the page and try again.",
  imagesOnly: "Add a PNG, JPG or WEBP image.",
  maxShots: "That's the limit — 6 screenshots at a time.",
  cantOpenFile: (name: string) => `Couldn't open ${name}.`,
  previewFailed: "Couldn't play the preview.",
  spotifyAuthFailed: "Spotify sign-in didn't go through. Try again.",
  spotifyDenied:
    "Spotify refused: your account isn't on this app's invite list. Use the TuneMyMusic option instead.",
  nothingToSave: "None of the tracks could be found there.",
  exportFailed: (service: string) => `Couldn't save to ${service}. Try again in a moment.`,

  errors: {
    bad_input: "The request was malformed.",
    ocr_unavailable: "Screenshot reading isn't set up on this deployment.",
    no_images: "Add at least one screenshot.",
    bad_image: "Every file has to be a PNG, JPG or WEBP image.",
    image_too_big: "One of the images is too big. Try a smaller screenshot.",
    rate_limited: "Too many requests at once. Wait a moment and try again.",
    ocr_failed: "Couldn't read the screenshot. Try again.",
    ocr_unreadable: "Couldn't make out a track list in that screenshot.",
    match_failed: "Couldn't look up the tracks.",
    no_videos:
      "None of the tracks has a confident YouTube match. Fix the names and look them up again.",
    queue_failed: "Couldn't build the YouTube queue.",
  } satisfies Record<ErrorCode, string>,
};

export type Messages = typeof en;

const pl: Messages = {
  metaDescription:
    "Zamień zrzuty kolejki ze Spotify, Apple Music albo YouTube Music w playlistę, którą zapiszesz na koncie.",
  title: "Zamień zrzut kolejki w playlistę.",
  intro:
    "Działa ze zrzutami ze Spotify, Apple Music, YouTube Music, Tidala i Deezera. Sprawdź, co odczytaliśmy, popraw, co trzeba, i zapisz.",
  readLocally: "Zrzuty są czytane na Twoim urządzeniu. Nigdzie ich nie wysyłamy.",
  language: "Język",

  shotsHeading: "Zrzuty",
  dropTitle: "Upuść tu zrzuty ekranu",
  dropHint: "albo stuknij, żeby wybrać. PNG, JPG lub WEBP, do 6 sztuk. Czytamy je od lewej.",
  moveShotLeft: "Przesuń zrzut w lewo",
  moveShotRight: "Przesuń zrzut w prawo",
  removeShot: "Usuń zrzut",
  read: "Odczytaj utwory",
  reading: "Czytam…",
  readingShot: (i, n) => `Czytam zrzut ${i} z ${n}`,
  loadingOcr: (percent) => `Wczytuję rozpoznawanie tekstu… ${percent}%`,
  matching: (i, n) => `Szukam ${i} z ${n}`,

  trackCount: (n) => `${n} ${plPlural(n, "utwór", "utwory", "utworów")}`,
  matchedCount: (n) => `${n} ${plPlural(n, "znaleziony", "znalezione", "znalezionych")}`,
  missingCount: (n) => `${n} bez dopasowania`,
  clear: "Wyczyść",
  addTrack: "Dodaj utwór ręcznie",
  titleLabel: (i) => `Tytuł, utwór ${i}`,
  artistLabel: (i) => `Wykonawca, utwór ${i}`,
  artistPlaceholder: "Wykonawca",
  titlePlaceholder: "Tytuł",
  pending: "szukam…",
  notFound: "nie znaleziono",
  videoOnly: "tylko YouTube",
  duplicate: "duplikat",
  edited: "zmieniony — wyszukaj ponownie",
  playPreview: "Odtwórz 30-sekundowy fragment",
  stopPreview: "Zatrzymaj fragment",
  moveUp: "Przenieś wyżej",
  moveDown: "Przenieś niżej",
  rematch: "Wyszukaj ponownie",
  revert: "Wróć do odczytanego tekstu",
  remove: "Usuń utwór",
  rematched: "Znaleziono.",
  stillMissing: "Dalej nic pewnego.",
  dupesRemoved: (n) => `Pominięto ${n} ${plPlural(n, "duplikat", "duplikaty", "duplikatów")}.`,
  readDone: (n, found) =>
    `${n} ${plPlural(n, "utwór", "utwory", "utworów")}, ${found} ${plPlural(found, "znaleziony", "znalezione", "znalezionych")}.`,
  nothingRead: "Nie widzę piosenek na tych zrzutach. Upewnij się, że widać tytuły i wykonawców.",

  saveHeading: "Zapisz",
  playlistName: "Nazwa playlisty",
  defaultName: "Z QueueDrop",
  notConfigured: "Nieskonfigurowane na tym wdrożeniu.",
  saveTo: (service) => `Zapisz w ${service}`,
  saving: "Zapisuję…",
  connecting: "Łączę…",
  searching: (i, n) => `Szukam ${i} z ${n}`,
  disconnect: "Odłącz",
  spotifyNote: "Tworzy prywatną playlistę na Twoim koncie Spotify.",
  handoffNote: (service) =>
    `Kopiuje listę i otwiera TuneMyMusic. Wklej ją tam, zaloguj się do ${service} i playlista zrobi się sama.`,
  handoffButton: "Kopiuj i otwórz TuneMyMusic",
  handoffLink: "Użyj TuneMyMusic.",
  handoffCopied: (service) =>
    `Skopiowano. Na TuneMyMusic wklej listę w pole tekstowe, potem wybierz ${service}.`,
  handoffCopyFailed: "Nie udało się skopiować. Użyj „Kopiuj jako tekst” niżej.",
  spotifyNotOnList:
    "Nie możesz się zalogować? Dostęp tej aplikacji do Spotify jest ograniczony do kilku zaproszonych kont.",
  appleSongByVSong: "Albo otwórz utwory po kolei.",
  hideSongs: "Ukryj utwory",
  searchOnly: "wyszukiwanie",
  youtubeNote: "Składa kolejkę, którą od razu odtworzysz i zapiszesz na YouTube.",
  saved: (service, added, total) => `Zapisano ${added} z ${total} w ${service}.`,
  openPlaylist: "Otwórz playlistę",
  openYouTubeMusic: "Otwórz w YouTube Music",
  openYouTube: "Otwórz na YouTube",
  skipped: "Nie znaleziono:",
  csv: "Pobierz CSV",
  copyText: "Kopiuj jako tekst",
  copied: "Skopiowano.",
  previewLabel: "Fragment 30 s",
  queueTitle: "Kolejka YouTube",

  historyHeading: "Ostatnie",
  historyEmpty: "Tu pojawią się zapisane playlisty. Zostają w tej przeglądarce.",
  historyMeta: (date, n) => `${date} · ${n} ${plPlural(n, "utwór", "utwory", "utworów")}`,
  restore: "Otwórz",
  restored: "Przywrócono playlistę.",
  removeHistory: "Usuń z ostatnich",

  errorTitle: "Coś się zepsuło",
  errorFallback: "Coś poszło nie tak. Odśwież stronę i spróbuj jeszcze raz.",
  imagesOnly: "Dodaj obraz PNG, JPG lub WEBP.",
  maxShots: "To już limit — 6 zrzutów naraz.",
  cantOpenFile: (name) => `Nie udało się otworzyć ${name}.`,
  previewFailed: "Nie udało się odtworzyć fragmentu.",
  spotifyAuthFailed: "Logowanie do Spotify się nie udało. Spróbuj jeszcze raz.",
  spotifyDenied:
    "Spotify odmówił: Twojego konta nie ma na liście zaproszonych. Użyj opcji z TuneMyMusic.",
  nothingToSave: "Żadnego z utworów nie da się tam znaleźć.",
  exportFailed: (service) => `Nie udało się zapisać w ${service}. Spróbuj za chwilę.`,

  errors: {
    bad_input: "Nieprawidłowe zapytanie.",
    ocr_unavailable: "Odczyt zrzutów nie jest skonfigurowany na tym wdrożeniu.",
    no_images: "Dodaj przynajmniej jeden zrzut.",
    bad_image: "Każdy plik musi być obrazem PNG, JPG lub WEBP.",
    image_too_big: "Jeden z obrazów jest za duży. Spróbuj mniejszego zrzutu.",
    rate_limited: "Za dużo zapytań naraz. Odczekaj chwilę.",
    ocr_failed: "Nie udało się odczytać zrzutu. Spróbuj ponownie.",
    ocr_unreadable: "Nie widać listy utworów na tym zrzucie.",
    match_failed: "Nie udało się wyszukać utworów.",
    no_videos: "Żaden utwór nie ma pewnego nagrania na YouTube. Popraw nazwy i wyszukaj ponownie.",
    queue_failed: "Nie udało się złożyć kolejki YouTube.",
  },
};

export const messages: Record<Locale, Messages> = { en, pl };

type I18n = { locale: Locale; t: Messages; setLocale: (locale: Locale) => void };

const I18nContext = createContext<I18n>({ locale: "en", t: en, setLocale: () => {} });

export function I18nProvider({ value, children }: { value: I18n; children: ReactNode }) {
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
