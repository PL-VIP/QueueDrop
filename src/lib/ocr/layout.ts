/**
 * Turns OCR'd text lines from a music-app screenshot into { title, artist }
 * rows. Pure and DOM-free, so it runs in node tests.
 *
 * Every app we care about draws a queue the same way: artwork on the left,
 * then a title line with the artist line tight underneath it, then a bigger gap
 * before the next row. So we:
 *   1. drop noise (low confidence, status bar, timestamps, player chrome),
 *   2. keep the column of text that most lines start in (the one right of the
 *      artwork; headers usually start further left),
 *   3. split the column into rows wherever the vertical gap is "big",
 *   4. read each row as title + artist.
 */
import { cleanTrack, fold, isJunkTitle } from "../rank.ts";

export type OcrLine = {
  text: string;
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
};

export type ParsedTrack = { title: string; artist: string };

const SEPARATORS = /\s+[•·|]\s+|\s+[-–—]\s+/;
const TIME = /^\d{1,2}[:.]\d{2}(\s*(am|pm))?$/i;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Fix what OCR and UI badges typically leave around a line of text. */
export function tidy(text: string): string {
  const trimEnds = (value: string) =>
    value
      // Icons read as stray symbols at either end (hearts, dots, menu glyphs).
      .replace(/^[^\p{L}\p{N}("'¿¡]+/u, "")
      .replace(/[^\p{L}\p{N})"'!?.]+$/u, "");
  let value = trimEnds(text.replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"'));
  value = value
    // Trailing duration, and the bullet before it, which OCR reads as almost
    // anything: "Artist • 3:20", "Artist e 3:20", "Artist « 3:20".
    .replace(/\s+\d{1,2}[:.]\d{2}$/, "")
    .replace(/\s+[eo]$/, "");
  value = trimEnds(value)
    // Explicit badge: "E Artist" / "[E] Artist" / "Title E".
    .replace(/^\[?E\]?\s+(?=\S)/, "")
    .replace(/\s+\[?E\]?$/, "");
  return value.replace(/\s+/g, " ").trim();
}

function isNoise(line: OcrLine, height: number): boolean {
  const text = line.text;
  if (line.confidence < 35) return true;
  if (text.length < 2) return true;
  if (!/\p{L}/u.test(text)) return true;
  if (TIME.test(text)) return true;
  // iOS / Android status bar.
  if (height > 0 && line.y1 < height * 0.05) return true;
  // Mostly garbage characters: OCR on artwork or icons.
  const letters = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
  if (letters / text.length < 0.6) return true;
  if (isJunkTitle(text, "x")) return true;
  return false;
}

/**
 * Lines whose left edge is in the most common column. Lines may start a bit
 * further right than the column (an "E" badge or a download icon before the
 * artist pushes the text over), but not further left: that's where headers sit.
 */
function mainColumn(lines: OcrLine[], width: number): OcrLine[] {
  if (lines.length < 4) return lines;
  const tolerance = Math.max(8, width * 0.025);
  let best: OcrLine[] = [];
  let left = 0;
  for (const anchor of lines) {
    const column = lines.filter((line) => Math.abs(line.x0 - anchor.x0) <= tolerance);
    if (column.length > best.length) {
      best = column;
      left = Math.min(...column.map((line) => line.x0));
    }
  }
  // A list with no clear column (e.g. centered text): keep everything.
  if (best.length < Math.max(3, lines.length * 0.4)) return lines;
  return lines.filter((line) => line.x0 >= left - tolerance && line.x0 <= left + width * 0.09);
}

/** Splits lines (sorted top to bottom) into rows at the big vertical gaps. */
function rows(lines: OcrLine[]): OcrLine[][] {
  if (lines.length <= 1) return lines.map((line) => [line]);
  const lineHeight = median(lines.map((line) => line.y1 - line.y0)) || 1;
  const gaps = lines.slice(1).map((line, index) => line.y0 - lines[index].y1);

  // Two kinds of gap: within a row (title → artist) and between rows, plus
  // the odd extra-large one before a section header. Cut at the biggest
  // *ratio* between consecutive sorted gaps: an absolute jump would pick the
  // section gap and glue whole rows together.
  const sorted = [...gaps].sort((a, b) => a - b);
  const pad = lineHeight * 0.2;
  let threshold = lineHeight * 0.6;
  let bestRatio = 1;
  for (let index = 1; index < sorted.length; index += 1) {
    const low = Math.max(0, sorted[index - 1]) + pad;
    const high = Math.max(0, sorted[index]) + pad;
    const ratio = high / low;
    if (ratio > bestRatio && sorted[index] > lineHeight * 0.45) {
      bestRatio = ratio;
      threshold = (sorted[index] + sorted[index - 1]) / 2;
    }
  }
  // Every gap looks alike (one line per row, or one row): fall back.
  if (bestRatio < 1.6) threshold = lineHeight * 0.6;

  const groups: OcrLine[][] = [[lines[0]]];
  gaps.forEach((gap, index) => {
    const line = lines[index + 1];
    if (gap > threshold) groups.push([line]);
    else groups[groups.length - 1].push(line);
  });
  return groups;
}

function readRow(group: OcrLine[]): ParsedTrack | null {
  const texts = group.map((line) => tidy(line.text)).filter(Boolean);
  if (!texts.length) return null;
  let title = texts[0];
  let artist = texts[1] ?? "";

  if (texts.length === 1) {
    // Single-line rows: "Title • Artist" or "Artist - Title". The first is far
    // more common in queues; the catalog lookup also tries the swap.
    const parts = title.split(SEPARATORS);
    if (parts.length >= 2) {
      title = parts[0];
      artist = parts[1];
    }
  } else {
    // "Artist • Album • 3:20" (YouTube Music), "Artist — Album" (Apple Music).
    artist = artist.split(SEPARATORS)[0] ?? artist;
  }
  return cleanTrack({ title, artist });
}

export function parseLines(
  lines: OcrLine[],
  size: { width: number; height: number },
): ParsedTrack[] {
  const usable = lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, " ").trim() }))
    .filter((line) => !isNoise(line, size.height))
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);

  const column = mainColumn(usable, size.width);
  const tracks: ParsedTrack[] = [];
  for (const group of rows(column)) {
    const track = readRow(group);
    if (!track) continue;
    // Section headers that slipped through ("Next in queue", "Up next"...).
    if (!track.artist && isJunkTitle(track.title, "")) continue;
    tracks.push(track);
  }
  return tracks.filter((track, index) => {
    // A lone word with no artist right at the top is almost always a page title.
    return !(index === 0 && !track.artist && fold(track.title).split(" ").length === 1);
  });
}
