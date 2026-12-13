import { cleanTrack } from "@/lib/rank";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env.server";

const PROMPT = `You extract songs from screenshots of music player queues (Spotify, YouTube Music, Apple Music, Deezer, Tidal, and similar).

Read the image from top to bottom. That order is the playlist order.

Return only JSON with this shape:
{"tracks":[{"title":"string","artist":"string"}]}

Rules:
- Include only song rows that are visibly listed.
- title = song name. artist = performing artist. Keep original spelling and language. Do not translate.
- If a row shows the song and the artist on separate lines, split them correctly. Spotify and YouTube Music usually show the title first and the artist under it.
- If the artist is not visible, use an empty string.
- Skip interface chrome: navigation, buttons, timestamps and durations, "Queue", "Kolejka", "Up next", "Następne", "Lyrics", "Shuffle", "Devices", likes, share, download, explicit badges, headers, "Playing from", playlist titles that are not songs, ads, user names, and section labels.
- Do not invent songs that are not on screen.
- Do not deduplicate and do not sort.
- No markdown and no commentary.`;

// Vercel caps a function request body at 4.5 MB; the client sends one
// compressed screenshot per call, so this is far more than it needs.
const MAX_CHARS = 3_500_000;

function responseText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const root = payload as { output_text?: unknown; output?: unknown };
  if (typeof root.output_text === "string" && root.output_text.trim()) return root.output_text;
  if (!Array.isArray(root.output)) return "";
  const chunks: string[] = [];
  for (const item of root.output) {
    if (!item || typeof item !== "object") continue;
    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part || typeof part !== "object") continue;
      const text = (part as { text?: unknown }).text;
      if (typeof text === "string") chunks.push(text);
    }
  }
  return chunks.join("\n");
}

function parseTracks(text: string): { title: string; artist: string }[] {
  const stripped = text.replace(/```json|```/g, "").trim();
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new AppError("ocr_unreadable");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripped.slice(start, end + 1));
  } catch {
    throw new AppError("ocr_unreadable");
  }
  const rows = (parsed as { tracks?: unknown }).tracks;
  if (!Array.isArray(rows)) {
    throw new AppError("ocr_unreadable");
  }
  const cleaned: { title: string; artist: string }[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const title = (row as { title?: unknown }).title;
    const artist = (row as { artist?: unknown }).artist;
    if (typeof title !== "string") continue;
    const track = cleanTrack({ title, artist: typeof artist === "string" ? artist : "" });
    if (track) cleaned.push(track);
  }
  return cleaned;
}

export function ocrAvailable(): boolean {
  return Boolean(env("XAI_API_KEY"));
}

export async function recognizeImage(image: string): Promise<{ title: string; artist: string }[]> {
  const apiKey = env("XAI_API_KEY");
  if (!apiKey) throw new AppError("ocr_unavailable");
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=\s]+$/i.test(image)) {
    throw new AppError("bad_image");
  }
  if (image.length > MAX_CHARS) throw new AppError("image_too_big");

  const response = await fetch(`${env("XAI_BASE_URL") ?? "https://api.x.ai/v1"}/responses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: env("XAI_MODEL") ?? "grok-4.7",
      store: false,
      temperature: 0,
      max_output_tokens: 4000,
      reasoning: { effort: "low" },
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: PROMPT },
            { type: "input_image", image_url: image, detail: "high" },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!response.ok) {
    if (response.status === 429) throw new AppError("rate_limited");
    console.error("[ocr] xAI responded", response.status, await response.text().catch(() => ""));
    throw new AppError("ocr_failed");
  }

  const text = responseText(await response.json());
  if (!text.trim()) throw new AppError("ocr_unreadable");
  return parseTracks(text).slice(0, 60);
}
