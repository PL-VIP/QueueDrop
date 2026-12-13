import { createServerFn } from "@tanstack/react-start";
import { AppError, toCode } from "@/lib/errors";

function asRecord(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") throw new AppError("bad_input");
  return input as Record<string, unknown>;
}

export const recognizeShot = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    if (typeof record.image !== "string") throw new AppError("no_images");
    return { image: record.image };
  })
  .handler(async ({ data }) => {
    try {
      const { recognizeImage } = await import("./ocr.server");
      return { ok: true as const, tracks: await recognizeImage(data.image) };
    } catch (error) {
      return { ok: false as const, error: toCode(error, "ocr_failed") };
    }
  });

export const matchTracks = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    if (!Array.isArray(record.queries)) throw new AppError("bad_input");
    const queries = record.queries.slice(0, 8).map((query) => {
      const row = asRecord(query);
      if (typeof row.title !== "string") throw new AppError("bad_input");
      return {
        title: row.title.slice(0, 200),
        artist: typeof row.artist === "string" ? row.artist.slice(0, 200) : "",
      };
    });
    return { queries, refresh: record.refresh === true };
  })
  .handler(async ({ data }) => {
    try {
      const { matchQueries } = await import("./music.server");
      return { ok: true as const, tracks: await matchQueries(data.queries, data.refresh) };
    } catch (error) {
      return { ok: false as const, error: toCode(error, "match_failed") };
    }
  });

export const createYoutubeQueue = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const record = asRecord(input);
    if (!Array.isArray(record.videoIds) || !record.videoIds.every((id) => typeof id === "string")) {
      throw new AppError("bad_input");
    }
    return { videoIds: record.videoIds as string[] };
  })
  .handler(async ({ data }) => {
    try {
      const { buildYoutubeQueue } = await import("./music.server");
      return { ok: true as const, links: await buildYoutubeQueue(data.videoIds) };
    } catch (error) {
      return { ok: false as const, error: toCode(error, "queue_failed") };
    }
  });
