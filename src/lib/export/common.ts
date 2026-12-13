import { confidentCatalog, scoreCatalog } from "@/lib/rank";
import type { Track } from "@/lib/types";

export type ExportProgress = (done: number, total: number) => void;

export type ExportResult = {
  url: string;
  added: number;
  total: number;
  missing: { title: string; artist: string }[];
};

export type Candidate = { id: string; title: string; artist: string };

/** Best catalog hit for a track, or null when nothing clears the confidence bar. */
export function bestCandidate(track: Track, candidates: Candidate[]): Candidate | null {
  let best: Candidate | null = null;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const scored = scoreCatalog({
      title: candidate.title,
      artist: candidate.artist,
      queryTitle: track.title,
      queryArtist: track.artist,
    });
    if (!confidentCatalog(scored) || scored.score <= bestScore) continue;
    best = candidate;
    bestScore = scored.score;
  }
  return best;
}

/** Runs `worker` over `items` with at most `limit` in flight, keeping result order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  onDone?: (done: number) => void,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let done = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
      onDone?.(++done);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ExportError extends Error {
  constructor(
    public kind: "auth" | "denied" | "empty" | "failed",
    detail?: string,
  ) {
    super(detail ?? kind);
  }
}
