import { useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  LoaderCircle,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import type { Track } from "@/lib/types";

export function Cover({ src, size = "size-11" }: { src?: string; size?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div
        className={`${size} shrink-0 rounded-sm border border-line bg-surface`}
        aria-hidden="true"
      />
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      className={`${size} shrink-0 rounded-sm object-cover`}
      onError={() => setFailed(true)}
    />
  );
}

type Props = {
  track: Track;
  index: number;
  count: number;
  duplicate: boolean;
  busy: boolean;
  playing: boolean;
  onChange: (patch: Partial<Track>) => void;
  onMove: (direction: -1 | 1) => void;
  onRematch: () => void;
  onRemove: () => void;
  onPlay: () => void;
};

export function TrackRow({
  track,
  index,
  count,
  duplicate,
  busy,
  playing,
  onChange,
  onMove,
  onRematch,
  onRemove,
  onPlay,
}: Props) {
  const { t } = useI18n();
  const edited =
    track.matched &&
    Boolean(track.title.trim()) &&
    (track.title !== track.matchedTitle || track.artist !== track.matchedArtist);
  const changedFromScreenshot =
    Boolean(track.seenTitle) &&
    (track.title !== track.seenTitle || track.artist !== track.seenArtist);

  let status: ReactNode = null;
  if (busy || !track.matched) status = <span>{t.pending}</span>;
  else if (edited)
    status = (
      <button
        type="button"
        className="text-accent underline underline-offset-2"
        onClick={onRematch}
      >
        {t.edited}
      </button>
    );
  else if (track.catalog) status = track.album ? <span>{track.album}</span> : null;
  else if (track.video) status = <span>{t.videoOnly}</span>;
  else if (track.title.trim()) status = <span className="text-accent">{t.notFound}</span>;

  return (
    <li className="group flex flex-wrap items-start gap-x-3 gap-y-1 border-b border-line py-3 sm:flex-nowrap">
      <span className="w-6 shrink-0 pt-3 text-right font-mono text-xs tabular-nums text-muted">
        {String(index + 1).padStart(2, "0")}
      </span>
      <Cover src={track.artwork} />
      <div className="min-w-0 flex-1 basis-40">
        <input
          value={track.title}
          aria-label={t.titleLabel(index + 1)}
          placeholder={t.titlePlaceholder}
          onChange={(event) => onChange({ title: event.target.value })}
          className="-mx-1 w-full rounded-sm bg-transparent px-1 py-0.5 font-medium text-fg outline-none placeholder:text-muted/60 focus:bg-surface"
        />
        <input
          value={track.artist}
          aria-label={t.artistLabel(index + 1)}
          placeholder={t.artistPlaceholder}
          onChange={(event) => onChange({ artist: event.target.value })}
          className="-mx-1 w-full rounded-sm bg-transparent px-1 py-0.5 text-sm text-muted outline-none placeholder:text-muted/50 focus:bg-surface focus:text-fg"
          onKeyDown={(event) => {
            if (event.key === "Enter") onRematch();
          }}
        />
        {(status || duplicate) && (
          <p className="mt-0.5 flex flex-wrap gap-x-3 truncate font-mono text-[0.7rem] text-muted">
            {status}
            {duplicate && <span>{t.duplicate}</span>}
          </p>
        )}
      </div>
      <div className="ml-9 flex shrink-0 items-center sm:ml-0 sm:opacity-60 sm:transition-opacity sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <IconButton
          label={playing ? t.stopPreview : t.playPreview}
          disabled={!track.previewUrl}
          onClick={onPlay}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </IconButton>
        <IconButton label={t.moveUp} disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp className="size-4" />
        </IconButton>
        <IconButton label={t.moveDown} disabled={index === count - 1} onClick={() => onMove(1)}>
          <ArrowDown className="size-4" />
        </IconButton>
        <IconButton label={t.rematch} disabled={busy || !track.title.trim()} onClick={onRematch}>
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <RotateCcw className="size-4" />
          )}
        </IconButton>
        {changedFromScreenshot && (
          <IconButton
            label={t.revert}
            onClick={() => onChange({ title: track.seenTitle, artist: track.seenArtist })}
          >
            <Undo2 className="size-4" />
          </IconButton>
        )}
        <IconButton label={t.remove} onClick={onRemove}>
          <Trash2 className="size-4" />
        </IconButton>
      </div>
    </li>
  );
}
