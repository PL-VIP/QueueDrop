/**
 * Server functions never send prose to the client: they send one of these
 * codes and the UI turns it into a sentence in the user's language.
 */
export const ERROR_CODES = [
  "bad_input",
  "ocr_unavailable",
  "no_images",
  "bad_image",
  "image_too_big",
  "rate_limited",
  "ocr_failed",
  "ocr_unreadable",
  "match_failed",
  "no_videos",
  "queue_failed",
  "apple_unavailable",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  constructor(public code: ErrorCode) {
    super(code);
  }
}

export function toCode(error: unknown, fallback: ErrorCode): ErrorCode {
  return error instanceof AppError ? error.code : fallback;
}
