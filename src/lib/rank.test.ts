import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTrack, confidentCatalog, dedupeTracks, fold, scoreCatalog } from "./rank.ts";

test("fold strips accents and punctuation", () => {
  assert.equal(fold("Beyoncé & JAY-Z"), "beyonce and jay z");
});

test("cleanTrack drops player chrome and durations", () => {
  assert.equal(cleanTrack({ title: "Up next", artist: "" }), null);
  assert.deepEqual(cleanTrack({ title: "1. Blinding Lights 3:20", artist: "The Weeknd" }), {
    title: "Blinding Lights",
    artist: "The Weeknd",
  });
});

test("dedupeTracks keeps the first copy", () => {
  const { tracks, removed } = dedupeTracks([
    { title: "As It Was", artist: "Harry Styles" },
    { title: "As it was", artist: "harry styles" },
  ]);
  assert.equal(tracks.length, 1);
  assert.equal(removed, 1);
});

test("a remix doesn't pass for the original", () => {
  const original = scoreCatalog({
    title: "Levitating",
    artist: "Dua Lipa",
    queryTitle: "Levitating",
    queryArtist: "Dua Lipa",
  });
  const remix = scoreCatalog({
    title: "Levitating (Remix)",
    artist: "Dua Lipa",
    queryTitle: "Levitating",
    queryArtist: "Dua Lipa",
  });
  assert.ok(confidentCatalog(original));
  assert.ok(remix.score < original.score);
});
