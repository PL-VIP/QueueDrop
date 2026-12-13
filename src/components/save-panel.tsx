import { useState } from "react";
import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { SERVICE_NAMES } from "@/lib/services";
import type { SavedTo, Service, Track } from "@/lib/types";

type Props = {
  name: string;
  onName: (name: string) => void;
  available: Record<Service, boolean>;
  saving: { service: Service; label: string } | null;
  disabled: boolean;
  results: SavedTo[];
  tracks: Track[];
  spotifyConnected: boolean;
  onSave: (service: Service) => void;
  onSpotifyDisconnect: () => void;
  onCsv: () => void;
  onCopy: () => void;
};

export function SavePanel({
  name,
  onName,
  available,
  saving,
  disabled,
  results,
  tracks,
  spotifyConnected,
  onSave,
  onSpotifyDisconnect,
  onCsv,
  onCopy,
}: Props) {
  const { t } = useI18n();
  const notes: Record<Service, string> = {
    spotify: t.spotifyNote,
    youtube: t.youtubeNote,
  };

  return (
    <section className="mt-14" aria-labelledby="save-heading">
      <h2 id="save-heading" className="label">
        {t.saveHeading}
      </h2>

      <label className="mt-4 block text-sm text-muted" htmlFor="playlist-name">
        {t.playlistName}
      </label>
      <input
        id="playlist-name"
        value={name}
        maxLength={100}
        placeholder={t.defaultName}
        onChange={(event) => onName(event.target.value)}
        className="mt-1 w-full border-b-2 border-fg bg-transparent py-2 text-xl font-medium text-fg outline-none placeholder:text-muted/70 focus:border-accent"
      />

      <ul className="mt-6 divide-y divide-line border-y border-line">
        {(Object.keys(SERVICE_NAMES) as Service[]).map((service) => {
          const result = results.find((item) => item.service === service);
          const busy = saving?.service === service;
          return (
            <li key={service} className="py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="font-medium">{SERVICE_NAMES[service]}</p>
                  <p className="text-sm text-muted">
                    {available[service]
                      ? notes[service]
                      : service === "spotify"
                        ? t.handoffNote("Spotify")
                        : t.notConfigured}
                    {service === "spotify" && available.spotify && spotifyConnected && (
                      <>
                        {" "}
                        <button
                          type="button"
                          className="underline underline-offset-2 hover:text-fg"
                          onClick={onSpotifyDisconnect}
                        >
                          {t.disconnect}
                        </button>
                      </>
                    )}
                  </p>
                </div>
                {service === "spotify" && !available.spotify ? (
                  <HandoffButton tracks={tracks} target="spotify" disabled={disabled} />
                ) : (
                  <Button
                    variant={result ? "outline" : "solid"}
                    className="min-w-44"
                    disabled={!available[service] || disabled || Boolean(saving)}
                    onClick={() => onSave(service)}
                  >
                    {busy && <LoaderCircle className="size-4 animate-spin" />}
                    {busy ? saving.label : t.saveTo(SERVICE_NAMES[service])}
                  </Button>
                )}
              </div>
              {service === "spotify" && available.spotify && (
                <p className="mt-2 text-sm text-muted">
                  {t.spotifyNotOnList}{" "}
                  <HandoffButton tracks={tracks} target="spotify" disabled={disabled} plain />
                </p>
              )}

              {result && <Result result={result} />}
            </li>
          );
        })}
        <AppleMusic tracks={tracks} />
      </ul>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="plain" onClick={onCsv}>
          {t.csv}
        </Button>
        <Button variant="plain" onClick={onCopy}>
          {t.copyText}
        </Button>
      </div>
    </section>
  );
}

function Result({ result }: { result: SavedTo }) {
  const { t } = useI18n();
  const name = SERVICE_NAMES[result.service];
  const embedId = result.links?.listId
    ? new URL(result.links.watchUrl).searchParams.get("v")
    : null;

  return (
    <div className="mt-3 border-l-2 border-ok pl-3 text-sm">
      <p>
        {t.saved(name, result.added, result.total)}{" "}
        <a
          className="inline-flex items-center gap-0.5 font-medium underline underline-offset-2 hover:text-accent"
          href={result.url}
          target="_blank"
          rel="noreferrer"
        >
          {result.service === "youtube" ? t.openYouTubeMusic : t.openPlaylist}
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
        {result.links && (
          <>
            {" · "}
            <a
              className="inline-flex items-center gap-0.5 underline underline-offset-2 hover:text-accent"
              href={result.links.playlistUrl}
              target="_blank"
              rel="noreferrer"
            >
              {t.openYouTube}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </>
        )}
      </p>
      {result.missing && result.missing.length > 0 && (
        <p className="mt-1 text-muted">
          {t.skipped}{" "}
          {result.missing
            .map((track) => (track.artist ? `${track.artist} – ${track.title}` : track.title))
            .join(", ")}
        </p>
      )}
      {embedId && result.links && (
        <iframe
          className="mt-3 aspect-video w-full rounded-sm border border-line"
          src={`https://www.youtube.com/embed/${encodeURIComponent(embedId)}?list=${encodeURIComponent(result.links.listId)}`}
          title={t.queueTitle}
          allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      )}
    </div>
  );
}

function appleLink(track: Track): string {
  if (track.appleUrl) return track.appleUrl;
  const term = [track.artist, track.title].filter(Boolean).join(" ");
  return `https://music.apple.com/search?term=${encodeURIComponent(term)}`;
}

/**
 * TuneMyMusic has the approvals we can't get as a hobby project: Spotify's
 * extended quota (organizations only) and an Apple developer key. Its
 * "free text" import takes one song per line, so we copy the list and open the
 * right page; the user pastes, signs in there, and it builds the playlist.
 */
function HandoffButton({
  tracks,
  target,
  disabled,
  plain,
}: {
  tracks: Track[];
  target: "spotify" | "apple-music";
  disabled?: boolean;
  plain?: boolean;
}) {
  const { t, locale } = useI18n();
  const service = target === "spotify" ? "Spotify" : "Apple Music";
  function go() {
    const text = tracks
      .map((track) => (track.artist ? `${track.artist} - ${track.title}` : track.title))
      .join("\n");
    // Both calls stay inside the click so neither the clipboard nor the popup
    // blocker objects.
    const copied = navigator.clipboard.writeText(text);
    const prefix = locale === "en" ? "" : `/${locale}`;
    window.open(
      `https://www.tunemymusic.com${prefix}/transfer/freetext-to-${target}`,
      "_blank",
      "noopener",
    );
    copied.then(
      () => toast.success(t.handoffCopied(service), { duration: 8000 }),
      () => toast.error(t.handoffCopyFailed),
    );
  }
  if (plain) {
    return (
      <button
        type="button"
        className="underline underline-offset-2 hover:text-fg disabled:opacity-40"
        disabled={disabled}
        onClick={go}
      >
        {t.handoffLink}
      </button>
    );
  }
  return (
    <Button className="min-w-44" disabled={disabled} onClick={go}>
      {t.handoffButton}
      <ArrowUpRight className="size-4" aria-hidden="true" />
    </Button>
  );
}

/**
 * Apple only lets a site create playlists with a paid developer key: hand the
 * list to TuneMyMusic, or open the songs one by one.
 */
function AppleMusic({ tracks }: { tracks: Track[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <li className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium">Apple Music</p>
          <p className="text-sm text-muted">
            {t.handoffNote("Apple Music")}{" "}
            <button
              type="button"
              className="underline underline-offset-2 hover:text-fg"
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
            >
              {open ? t.hideSongs : t.appleSongByVSong}
            </button>
          </p>
        </div>
        <HandoffButton tracks={tracks} target="apple-music" disabled={tracks.length === 0} />
      </div>
      {open && (
        <div className="mt-3">
          <ol className="space-y-1 text-sm">
            {tracks.map((track, index) => (
              <li key={track.id} className="flex gap-2">
                <span className="w-6 shrink-0 text-right font-mono text-xs leading-5 text-muted">
                  {index + 1}
                </span>
                <a
                  className="min-w-0 truncate underline-offset-2 hover:text-accent hover:underline"
                  href={appleLink(track)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {track.artist ? `${track.artist} – ` : ""}
                  {track.title}
                </a>
                {!track.appleUrl && <span className="shrink-0 text-muted">({t.searchOnly})</span>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </li>
  );
}
