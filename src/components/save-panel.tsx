import { ArrowUpRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { SERVICE_NAMES } from "@/lib/services";
import type { SavedTo, Service } from "@/lib/types";

type Props = {
  name: string;
  onName: (name: string) => void;
  available: Record<Service, boolean>;
  saving: { service: Service; label: string } | null;
  disabled: boolean;
  results: SavedTo[];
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
  spotifyConnected,
  onSave,
  onSpotifyDisconnect,
  onCsv,
  onCopy,
}: Props) {
  const { t } = useI18n();
  const notes: Record<Service, string> = {
    spotify: t.spotifyNote,
    apple: t.appleNote,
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
                    {available[service] ? notes[service] : t.notConfigured}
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
                <Button
                  variant={result ? "outline" : "solid"}
                  className="min-w-44"
                  disabled={!available[service] || disabled || Boolean(saving)}
                  onClick={() => onSave(service)}
                >
                  {busy && <LoaderCircle className="size-4 animate-spin" />}
                  {busy ? saving.label : t.saveTo(SERVICE_NAMES[service])}
                </Button>
              </div>

              {result && <Result result={result} />}
            </li>
          );
        })}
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
