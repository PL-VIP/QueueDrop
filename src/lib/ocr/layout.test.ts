import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLines, tidy, type OcrLine } from "./layout.ts";

/** A phone-sized queue: rows of title + artist at x=230, headers at x=48. */
function queue(rows: [string, string][], extra: OcrLine[] = []): OcrLine[] {
  const lines: OcrLine[] = [...extra];
  rows.forEach(([title, artist], index) => {
    const top = 700 + index * 192;
    lines.push({ text: title, confidence: 92, x0: 230, y0: top, x1: 700, y1: top + 44 });
    lines.push({ text: artist, confidence: 88, x0: 230, y0: top + 58, x1: 620, y1: top + 96 });
  });
  return lines;
}

const size = { width: 1170, height: 2532 };

test("reads title/artist pairs and skips the chrome around them", () => {
  const lines = queue(
    [
      ["Blinding Lights", "The Weeknd"],
      ["As It Was", "E Harry Styles"],
      ["Levitating", "Dua Lipa"],
    ],
    [
      { text: "9:41", confidence: 90, x0: 80, y0: 40, x1: 170, y1: 90 },
      { text: "Queue", confidence: 95, x0: 515, y0: 160, x1: 655, y1: 215 },
      { text: "Next in queue", confidence: 95, x0: 48, y0: 610, x1: 330, y1: 660 },
    ],
  );
  assert.deepEqual(parseLines(lines, size), [
    { title: "Blinding Lights", artist: "The Weeknd" },
    { title: "As It Was", artist: "Harry Styles" },
    { title: "Levitating", artist: "Dua Lipa" },
  ]);
});

test("keeps artist lines pushed right by an explicit badge", () => {
  const lines = queue([
    ["As It Was", "Harry Styles"],
    ["bluszcz", "sanah"],
    ["Kill Bill", "SZA"],
  ]).map((line, index) => (index % 2 && index > 1 ? { ...line, x0: line.x0 + 56 } : line));
  assert.deepEqual(
    parseLines(lines, size).map((track) => track.artist),
    ["Harry Styles", "sanah", "SZA"],
  );
});

test("drops the album and duration from YouTube Music artist lines", () => {
  const lines = queue([
    ["Flowers", "Miley Cyrus • Endless Summer Vacation"],
    ["Kill Bill", "SZA e 2:33"],
    ["Daylight", "David Kushner • 3:32"],
  ]);
  assert.deepEqual(
    parseLines(lines, size).map((track) => track.artist),
    ["Miley Cyrus", "SZA", "David Kushner"],
  );
});

test("ignores low-confidence garbage from artwork", () => {
  const lines = queue([
    ["Anti-Hero", "Taylor Swift"],
    ["Flowers", "Miley Cyrus"],
    ["Kill Bill", "SZA"],
  ]);
  lines.push({ text: "|#@ ~~", confidence: 20, x0: 60, y0: 720, x1: 180, y1: 800 });
  assert.equal(parseLines(lines, size).length, 3);
});

test("tidy strips explicit badges and icon glyphs", () => {
  assert.equal(tidy("[E] sanah"), "sanah");
  assert.equal(tidy("♥ Kill Bill ⋮"), "Kill Bill");
  assert.equal(tidy("Dawid Podsiadło e 4:01"), "Dawid Podsiadło");
  assert.equal(tidy("Harry Styles « 2:47"), "Harry Styles");
  assert.equal(tidy("Taylor Swift +"), "Taylor Swift");
});
