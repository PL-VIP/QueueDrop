import { useCallback, useEffect, useRef, useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, LoaderCircle, Pause, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button, IconButton } from "@/components/ui/button";
import { SavePanel } from "@/components/save-panel";
import { SERVICE_NAMES } from "@/lib/services";
import { Cover, TrackRow } from "@/components/track-row";
import { ERROR_CODES, type ErrorCode } from "@/lib/errors";
import { ExportError, type ExportResult } from "@/lib/export/common";
import {
  exportToSpotify,
  spotifyConnected as readSpotifyConnected,
  spotifyDisconnect,
  spotifySignIn,
} from "@/lib/export/spotify";
import { LOCALES, useI18n, type Messages } from "@/lib/i18n";
import { recognizeLocally, warmUpOcr } from "@/lib/ocr/local";
import { createYoutubeQueue, matchTracks } from "@/lib/queue.functions";
import { dedupeTracks, fold } from "@/lib/rank";
import { KEYS, readJson, writeJson } from "@/lib/storage";
import type { MatchResult } from "@/lib/music.server";
import type { HistoryItem, QueueLinks, SavedTo, Service, Shot, Track } from "@/lib/types";
import { cn } from "@/lib/utils";

const root = getRouteApi("__root__");
const MAX_SHOTS = 6;
const MATCH_BATCH = 4;

function applyMatch(track: Track, result: MatchResult): Track {
  return {
    ...track,
    title: result.title,
    artist: result.artist,
    matchedTitle: result.title,
    matchedArtist: result.artist,
    album: result.album,
    artwork: result.artwork,
    previewUrl: result.previewUrl,
    appleId: result.appleId,
    appleUrl: result.appleUrl,
    deezerUrl: result.deezerUrl,
    spotifyUrl: result.spotifyUrl,
    youtubeId: result.youtubeId,
    youtubeUrl: result.youtubeUrl,
    youtubeMusicUrl: result.youtubeMusicUrl,
    youtubeLabel: result.youtubeLabel,
    catalog: result.catalog,
    video: result.video,
    matched: true,
  };
}

/** Server functions throw on validation errors; fold those into the same { ok: false } shape. */
async function call<T>(
  run: () => Promise<T>,
  fallback: ErrorCode,
): Promise<T | { ok: false; error: ErrorCode }> {
  try {
    return await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const code = (ERROR_CODES as readonly string[]).includes(message)
      ? (message as ErrorCode)
      : fallback;
    return { ok: false, error: code };
  }
}

async function compressImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  // Phone screenshots are tall and narrow; cap the long edge, keep text legible.
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.8);
}

function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = index + direction;
  if (next < 0 || next >= items.length) return items;
  const copy = items.slice();
  const [item] = copy.splice(index, 1);
  copy.splice(next, 0, item);
  return copy;
}

function csvFor(tracks: Track[]): string {
  const header = [
    "position",
    "title",
    "artist",
    "album",
    "apple_music",
    "deezer",
    "youtube",
    "youtube_music",
    "spotify_search",
  ];
  const rows = tracks.map((track, index) => [
    index + 1,
    track.title,
    track.artist,
    track.album ?? "",
    track.appleUrl ?? "",
    track.deezerUrl ?? "",
    track.youtubeUrl ?? "",
    track.youtubeMusicUrl ?? "",
    track.spotifyUrl ?? "",
  ]);
  const cell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`;
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(",")).join("\n")}`;
}

function download(name: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, "").trim() || "queuedrop"}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function plainText(tracks: Track[]): string {
  return tracks
    .map(
      (track, index) => `${index + 1}. ${track.artist ? `${track.artist} – ` : ""}${track.title}`,
    )
    .join("\n");
}

function newTrack(title: string, artist: string): Track {
  return {
    id: crypto.randomUUID(),
    title,
    artist,
    seenTitle: title,
    seenArtist: artist,
    catalog: false,
    video: false,
    matched: false,
  };
}

type Draft = { tracks?: Track[]; shots?: Shot[]; results?: SavedTo[]; historyId?: string };

export function QueueApp() {
  const config = root.useLoaderData();
  const { t, locale, setLocale } = useI18n();
  const tRef = useRef<Messages>(t);
  tRef.current = t;

  const [shots, setShots] = useState<Shot[]>([]);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [working, setWorking] = useState<{ label: string; done: number; total: number } | null>(
    null,
  );
  const [saving, setSaving] = useState<{ service: Service; label: string } | null>(null);
  const [results, setResults] = useState<SavedTo[]>([]);
  const [busyIds, setBusyIds] = useState<Set<string>>(new Set());
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const playingRef = useRef(playingId);
  playingRef.current = playingId;

  const playlistName = name.trim() || t.defaultName;

  // ---- persistence -------------------------------------------------------

  useEffect(() => {
    const prefs = readJson<{ name?: string }>(KEYS.prefs, {});
    const draft = readJson<Draft>(KEYS.draft, {});
    if (prefs.name) setName(prefs.name);
    if (draft.tracks?.length) setTracks(draft.tracks);
    if (draft.shots?.length) setShots(draft.shots);
    if (draft.results?.length) setResults(draft.results);
    if (draft.historyId) setHistoryId(draft.historyId);
    setHistory(readJson<HistoryItem[]>(KEYS.history, []));
    setSpotifyConnected(readSpotifyConnected());
    setReady(true);

    const flash = sessionStorage.getItem(KEYS.flash) as keyof Messages | null;
    if (flash) {
      sessionStorage.removeItem(KEYS.flash);
      const message = tRef.current[flash];
      if (typeof message === "string") toast.error(message);
    }

    const audio = new Audio();
    audioRef.current = audio;
    audio.onended = () => {
      const list = tracksRef.current;
      const from = list.findIndex((track) => track.id === playingRef.current);
      const next = list.slice(from + 1).find((track) => track.previewUrl);
      if (next?.previewUrl) {
        audio.src = next.previewUrl;
        void audio.play().then(
          () => setPlayingId(next.id),
          () => setPlayingId(null),
        );
      } else {
        setPlayingId(null);
      }
    };
    return () => {
      audio.pause();
      audio.src = "";
    };
  }, []);

  useEffect(() => {
    if (ready) writeJson(KEYS.prefs, { name });
  }, [name, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      writeJson(KEYS.draft, { tracks, shots, results, historyId });
    } catch {
      // Screenshots can blow the storage quota; the track list matters more.
      try {
        writeJson(KEYS.draft, { tracks, results, historyId });
      } catch {
        /* nothing else to drop */
      }
    }
  }, [tracks, shots, results, historyId, ready]);

  const remember = useCallback(
    (saved: SavedTo) => {
      const id = historyId ?? crypto.randomUUID();
      if (!historyId) setHistoryId(id);
      setHistory((current) => {
        const existing = current.find((item) => item.id === id);
        const item: HistoryItem = {
          id,
          name: playlistName,
          createdAt: new Date().toISOString(),
          tracks: tracksRef.current,
          saved: [
            ...(existing?.saved ?? []).filter((entry) => entry.service !== saved.service),
            saved,
          ],
        };
        const next = [item, ...current.filter((entry) => entry.id !== id)].slice(0, 15);
        try {
          writeJson(KEYS.history, next);
        } catch {
          /* quota: keep it in memory only */
        }
        return next;
      });
    },
    [historyId, playlistName],
  );

  // ---- screenshots -------------------------------------------------------

  async function addFiles(files: File[]) {
    const images = files.filter(
      (file) => /image\/(png|jpeg|webp)/.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name),
    );
    if (!images.length) {
      toast.error(t.imagesOnly);
      return;
    }
    const room = MAX_SHOTS - shots.length;
    if (room <= 0 || images.length > room) toast(t.maxShots);
    const added: Shot[] = [];
    for (const file of images.slice(0, Math.max(0, room))) {
      try {
        added.push({
          id: crypto.randomUUID(),
          name: file.name,
          dataUrl: await compressImage(file),
        });
      } catch {
        toast.error(t.cantOpenFile(file.name));
      }
    }
    if (added.length) warmUpOcr();
    if (added.length) setShots((current) => [...current, ...added].slice(0, MAX_SHOTS));
  }

  // Ctrl+V / Cmd+V anywhere on the page adds a copied screenshot. Text pastes
  // (into the track fields, say) are left alone.
  const [pasteKey, setPasteKey] = useState("Ctrl+V");
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setPasteKey("⌘V");
  }, []);
  const addFilesRef = useRef(addFiles);
  addFilesRef.current = addFiles;
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const files = [...(event.clipboardData?.items ?? [])]
        .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      if (!files.length) return;
      event.preventDefault();
      void addFilesRef.current(files);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // ---- reading + matching -----------------------------------------------

  async function matchAll(list: Track[]): Promise<Track[]> {
    let next = list;
    for (let start = 0; start < list.length; start += MATCH_BATCH) {
      const slice = list.slice(start, start + MATCH_BATCH);
      setWorking({
        label: t.matching(start + slice.length, list.length),
        done: start,
        total: list.length,
      });
      const response = await call(
        () =>
          matchTracks({ data: { queries: slice.map(({ title, artist }) => ({ title, artist })) } }),
        "match_failed",
      );
      if (!response.ok) {
        toast.error(t.errors[response.error]);
        next = next.map((track) =>
          slice.some((item) => item.id === track.id) ? { ...track, matched: true } : track,
        );
        setTracks(next);
        continue;
      }
      next = next.map((track) => {
        const at = slice.findIndex((item) => item.id === track.id);
        const result = at >= 0 ? response.tracks[at] : undefined;
        return result ? applyMatch(track, result) : track;
      });
      setTracks(next);
    }
    return next;
  }

  async function read() {
    if (!shots.length || working) return;
    setResults([]);
    setHistoryId(null);
    let failure: ErrorCode | null = null;
    const perShot: { title: string; artist: string }[][] = [];

    // Tesseract in the browser. One worker, so one screenshot at a time.
    for (const [index, shot] of shots.entries()) {
      setWorking({
        label: t.readingShot(index + 1, shots.length),
        done: index,
        total: shots.length,
      });
      try {
        perShot.push(
          await recognizeLocally(shot.dataUrl, (progress) =>
            setWorking({ label: t.loadingOcr(Math.round(progress * 100)), done: 0, total: 1 }),
          ),
        );
      } catch (error) {
        console.error("[ocr] recognition failed", error);
        failure ??= "ocr_failed";
        perShot.push([]);
      }
    }

    const { tracks: unique, removed } = dedupeTracks(perShot.flat());
    if (!unique.length) {
      toast.error(failure ? t.errors[failure] : t.nothingRead);
      setWorking(null);
      return;
    }
    if (failure) toast.error(t.errors[failure]);
    if (removed > 0) toast(t.dupesRemoved(removed));

    const fresh = unique.map((track) => newTrack(track.title, track.artist));
    setTracks(fresh);
    const matched = await matchAll(fresh);
    setWorking(null);
    toast.success(
      t.readDone(matched.length, matched.filter((track) => track.catalog || track.video).length),
    );
  }

  async function rematch(track: Track) {
    if (!track.title.trim()) return;
    setBusyIds((current) => new Set(current).add(track.id));
    const response = await call(
      () =>
        matchTracks({
          data: { queries: [{ title: track.title, artist: track.artist }], refresh: true },
        }),
      "match_failed",
    );
    setBusyIds((current) => {
      const next = new Set(current);
      next.delete(track.id);
      return next;
    });
    if (!response.ok) {
      toast.error(t.errors[response.error]);
      return;
    }
    const result = response.tracks[0];
    if (!result) return;
    setTracks((current) =>
      current.map((item) => (item.id === track.id ? applyMatch(item, result) : item)),
    );
    if (result.catalog || result.video) toast.success(t.rematched);
    else toast(t.stillMissing);
  }

  function updateTrack(id: string, patch: Partial<Track>) {
    setTracks((current) =>
      current.map((track) => (track.id === id ? { ...track, ...patch } : track)),
    );
  }

  function addManual() {
    setTracks((current) => [
      ...current,
      { ...newTrack("", ""), seenTitle: "", matched: true, matchedTitle: "", matchedArtist: "" },
    ]);
  }

  function play(track: Track) {
    const audio = audioRef.current;
    if (!audio || !track.previewUrl) return;
    if (playingId === track.id) {
      audio.pause();
      setPlayingId(null);
      return;
    }
    audio.src = track.previewUrl;
    void audio.play().then(
      () => setPlayingId(track.id),
      () => toast.error(t.previewFailed),
    );
  }

  // ---- saving ------------------------------------------------------------

  const exportable = tracks.filter((track) => track.title.trim());
  const description = `QueueDrop · ${new Date().toLocaleDateString(locale)}`;

  function finish(service: Service, result: ExportResult, links?: QueueLinks) {
    const saved: SavedTo = { service, ...result, links };
    setResults((current) => [...current.filter((item) => item.service !== service), saved]);
    remember(saved);
    toast.success(t.saved(SERVICE_NAMES[service], result.added, result.total));
  }

  function fail(service: Service, error: unknown) {
    console.error(`[${service}] export failed`, error);
    const kind = error instanceof ExportError ? error.kind : "failed";
    if (kind === "auth") {
      if (service === "spotify") {
        spotifyDisconnect();
        setSpotifyConnected(false);
      }
      toast.error(t.spotifyAuthFailed);
    } else if (kind === "denied" && service === "spotify") toast.error(t.spotifyDenied);
    else if (kind === "empty") toast.error(t.nothingToSave);
    else toast.error(t.exportFailed(SERVICE_NAMES[service]));
  }

  const runSpotify = useCallback(
    async (list: Track[]) => {
      if (!config.spotifyClientId) return;
      setSaving({ service: "spotify", label: t.saving });
      try {
        const result = await exportToSpotify(
          config.spotifyClientId,
          list,
          playlistName,
          description,
          (done, total) => setSaving({ service: "spotify", label: t.searching(done, total) }),
        );
        finish("spotify", result);
      } catch (error) {
        fail("spotify", error);
      } finally {
        setSaving(null);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [config.spotifyClientId, playlistName, description, t],
  );

  // Back from Spotify's sign-in page: pick up the save where it left off.
  const resumed = useRef(false);
  useEffect(() => {
    if (!ready || resumed.current) return;
    resumed.current = true;
    if (sessionStorage.getItem(KEYS.pendingExport) !== "spotify") return;
    sessionStorage.removeItem(KEYS.pendingExport);
    const list = tracksRef.current.filter((track) => track.title.trim());
    if (readSpotifyConnected() && list.length) void runSpotify(list);
  }, [ready, runSpotify]);

  async function save(service: Service) {
    if (!exportable.length || saving) return;

    if (service === "spotify") {
      if (!config.spotifyClientId) return;
      if (!readSpotifyConnected()) {
        sessionStorage.setItem(KEYS.pendingExport, "spotify");
        setSaving({ service, label: t.connecting });
        await spotifySignIn(config.spotifyClientId);
        return;
      }
      await runSpotify(exportable);
      return;
    }

    const ids = exportable
      .filter((track) => track.video && track.youtubeId)
      .map((track) => track.youtubeId!);
    if (!ids.length) {
      toast.error(t.errors.no_videos);
      return;
    }
    // Open the tab inside the click handler so popup blockers let it through.
    const tab = window.open("about:blank", "_blank");
    setSaving({ service, label: t.saving });
    const response = await call(
      () => createYoutubeQueue({ data: { videoIds: ids } }),
      "queue_failed",
    );
    setSaving(null);
    if (!response.ok) {
      tab?.close();
      toast.error(t.errors[response.error]);
      return;
    }
    if (tab) tab.location.href = response.links.musicUrl;
    finish(
      service,
      {
        url: response.links.musicUrl,
        added: response.links.included,
        total: exportable.length,
        missing: exportable
          .filter((track) => !track.video)
          .map(({ title, artist }) => ({ title, artist })),
      },
      response.links,
    );
  }

  function restore(item: HistoryItem) {
    setTracks(item.tracks);
    setName(item.name);
    setResults(item.saved ?? []);
    setHistoryId(item.id);
    setShots([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast.success(t.restored);
  }

  function removeHistory(id: string) {
    setHistory((current) => {
      const next = current.filter((item) => item.id !== id);
      writeJson(KEYS.history, next);
      return next;
    });
    if (historyId === id) setHistoryId(null);
  }

  // ---- render ------------------------------------------------------------

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const track of tracks) {
    const key = `${fold(track.title)}|${fold(track.artist)}`;
    if (!fold(track.title)) continue;
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  const matchedCount = tracks.filter((track) => track.catalog || track.video).length;
  const missingCount = tracks.filter(
    (track) => track.matched && track.title.trim() && !track.catalog && !track.video,
  ).length;
  const playing = tracks.find((track) => track.id === playingId);

  return (
    <main className="mx-auto min-h-dvh w-full max-w-2xl px-5 pb-24 pt-6 sm:px-8">
      <header className="flex items-center justify-between">
        <p className="font-mono text-sm font-medium">
          queue<span className="text-accent">drop</span>
        </p>
        <div className="flex font-mono text-xs" role="group" aria-label={t.language}>
          {LOCALES.map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={locale === code}
              onClick={() => setLocale(code)}
              className={cn(
                "min-h-9 px-2 uppercase",
                locale === code
                  ? "text-fg underline underline-offset-4"
                  : "text-muted hover:text-fg",
              )}
            >
              {code}
            </button>
          ))}
        </div>
      </header>

      <section className="mt-14">
        <h1 className="max-w-lg text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.6rem]">
          {t.title}
        </h1>
        <p className="mt-4 max-w-lg text-muted">{t.intro}</p>
      </section>

      <section className="mt-12" aria-labelledby="shots-heading">
        <h2 id="shots-heading" className="label">
          {t.shotsHeading}
          {shots.length > 0 && ` · ${shots.length}/${MAX_SHOTS}`}
        </h2>

        <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
          {shots.map((shot, index) => (
            <figure key={shot.id} className="w-24 shrink-0">
              <div className="relative">
                <img
                  src={shot.dataUrl}
                  alt={shot.name}
                  className="h-40 w-24 rounded-sm border border-line object-cover object-top"
                />
                <span className="absolute left-1 top-1 rounded-sm bg-fg px-1.5 font-mono text-[0.7rem] text-bg">
                  {index + 1}
                </span>
              </div>
              <figcaption className="mt-1 flex justify-between">
                <IconButton
                  label={t.moveShotLeft}
                  className="size-8"
                  disabled={index === 0 || Boolean(working)}
                  onClick={() => setShots((current) => moveItem(current, index, -1))}
                >
                  <ArrowLeft className="size-3.5" />
                </IconButton>
                <IconButton
                  label={t.removeShot}
                  className="size-8"
                  disabled={Boolean(working)}
                  onClick={() =>
                    setShots((current) => current.filter((item) => item.id !== shot.id))
                  }
                >
                  <X className="size-3.5" />
                </IconButton>
                <IconButton
                  label={t.moveShotRight}
                  className="size-8"
                  disabled={index === shots.length - 1 || Boolean(working)}
                  onClick={() => setShots((current) => moveItem(current, index, 1))}
                >
                  <ArrowRight className="size-3.5" />
                </IconButton>
              </figcaption>
            </figure>
          ))}

          {shots.length < MAX_SHOTS && (
            <label
              className={cn(
                "flex min-h-40 cursor-pointer flex-col justify-end rounded-sm border border-dashed p-4 transition-colors",
                shots.length ? "w-24 shrink-0 items-center justify-center text-muted" : "w-full",
                dragOver
                  ? "border-accent bg-surface"
                  : "border-fg/40 hover:border-fg hover:bg-surface",
              )}
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                void addFiles([...event.dataTransfer.files]);
              }}
            >
              {shots.length ? (
                <>
                  <Plus className="size-5" aria-label={t.dropTitle} />
                  <span className="mt-2 text-center font-mono text-[0.65rem] leading-tight">
                    {t.pasteHint(pasteKey)}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-medium">{t.dropTitle}</span>
                  <span className="mt-1 text-sm text-muted">{t.dropHint(pasteKey)}</span>
                </>
              )}
              <input
                className="sr-only"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={(event) => {
                  const files = event.target.files ? [...event.target.files] : [];
                  event.target.value = "";
                  void addFiles(files);
                }}
              />
            </label>
          )}
        </div>

        <p className="mt-2 text-sm text-muted">{t.readLocally}</p>

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <Button disabled={!shots.length || Boolean(working)} onClick={() => void read()}>
            {working && <LoaderCircle className="size-4 animate-spin" />}
            {working ? t.reading : t.read}
          </Button>
          {working && (
            <div className="min-w-40 flex-1" role="status">
              <p className="font-mono text-xs text-muted">{working.label}</p>
              <div className="mt-1.5 h-px bg-line">
                <div
                  className="h-px origin-left bg-fg transition-transform duration-300"
                  style={{
                    transform: `scaleX(${working.total ? Math.max(0.04, working.done / working.total) : 0})`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {tracks.length > 0 && (
        <section className="mt-14" aria-labelledby="tracks-heading">
          <div className="flex items-baseline justify-between gap-3 border-b border-fg pb-2">
            <h2 id="tracks-heading" className="label">
              {t.trackCount(tracks.length)}
              {matchedCount > 0 && ` · ${t.matchedCount(matchedCount)}`}
              {missingCount > 0 && ` · ${t.missingCount(missingCount)}`}
            </h2>
            <Button
              variant="plain"
              className="min-h-0 text-xs"
              disabled={Boolean(working)}
              onClick={() => {
                setTracks([]);
                setResults([]);
                setHistoryId(null);
              }}
            >
              {t.clear}
            </Button>
          </div>

          <ol aria-live="polite">
            {tracks.map((track, index) => (
              <TrackRow
                key={track.id}
                track={track}
                index={index}
                count={tracks.length}
                duplicate={duplicates.has(`${fold(track.title)}|${fold(track.artist)}`)}
                busy={busyIds.has(track.id)}
                playing={playingId === track.id}
                onChange={(patch) => updateTrack(track.id, patch)}
                onMove={(direction) => setTracks((current) => moveItem(current, index, direction))}
                onRematch={() => void rematch(track)}
                onRemove={() =>
                  setTracks((current) => current.filter((item) => item.id !== track.id))
                }
                onPlay={() => play(track)}
              />
            ))}
          </ol>
          <Button
            variant="plain"
            className="mt-2 text-sm"
            onClick={addManual}
            disabled={Boolean(working)}
          >
            <Plus className="size-4" /> {t.addTrack}
          </Button>

          <SavePanel
            name={name}
            onName={setName}
            available={{
              spotify: Boolean(config.spotifyClientId),
              youtube: true,
            }}
            saving={saving}
            disabled={Boolean(working) || !exportable.length}
            results={results}
            tracks={exportable}
            spotifyConnected={spotifyConnected}
            onSave={(service) => void save(service)}
            onSpotifyDisconnect={() => {
              spotifyDisconnect();
              setSpotifyConnected(false);
            }}
            onCsv={() => download(playlistName, csvFor(exportable))}
            onCopy={() =>
              void navigator.clipboard
                .writeText(plainText(exportable))
                .then(() => toast.success(t.copied))
            }
          />
        </section>
      )}

      <section className="mt-16" aria-labelledby="history-heading">
        <h2 id="history-heading" className="label border-b border-line pb-2">
          {t.historyHeading}
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t.historyEmpty}</p>
        ) : (
          <ul>
            {history.map((item) => (
              <li key={item.id} className="flex items-center gap-3 border-b border-line py-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 py-1 text-left"
                  onClick={() => restore(item)}
                  aria-label={`${t.restore}: ${item.name}`}
                >
                  <span className="block truncate font-medium hover:underline">{item.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {t.historyMeta(
                      new Date(item.createdAt).toLocaleString(locale, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }),
                      item.tracks.length,
                    )}
                    {item.saved?.length
                      ? ` · ${item.saved.map((entry) => SERVICE_NAMES[entry.service]).join(", ")}`
                      : ""}
                  </span>
                </button>
                <IconButton label={t.removeHistory} onClick={() => removeHistory(item.id)}>
                  <X className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      {playing && (
        <div className="fixed inset-x-3 bottom-3 z-20 flex items-center gap-3 rounded bg-fg p-2 pr-1 text-bg shadow-lg sm:left-auto sm:right-6 sm:w-80">
          <Cover src={playing.artwork} size="size-10" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{playing.title}</p>
            <p className="truncate font-mono text-[0.7rem] opacity-70">
              {playing.artist || t.previewLabel}
            </p>
          </div>
          <IconButton
            label={t.stopPreview}
            className="text-bg hover:bg-bg/10 hover:text-bg"
            onClick={() => play(playing)}
          >
            <Pause className="size-4" />
          </IconButton>
        </div>
      )}
    </main>
  );
}
