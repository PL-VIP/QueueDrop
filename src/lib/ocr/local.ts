/**
 * Screenshot → tracks entirely in the browser with Tesseract.js. No API key,
 * nothing uploaded. The engine (~5 MB with English and Polish data) is fetched from a CDN
 * the first time someone reads a screenshot, then cached by the browser.
 */
import type { Worker } from "tesseract.js";
import { parseLines, type OcrLine, type ParsedTrack } from "./layout";

let workerPromise: Promise<Worker> | null = null;

function getWorker(onLoad?: (progress: number) => void): Promise<Worker> {
  workerPromise ??= (async () => {
    const { createWorker, OEM, PSM } = await import("tesseract.js");
    const worker = await createWorker(["eng", "pol"], OEM.LSTM_ONLY, {
      logger: (message) => {
        if (message.status.startsWith("loading") && typeof message.progress === "number") {
          onLoad?.(message.progress);
        }
      },
    });
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      preserve_interword_spaces: "1",
    });
    return worker;
  })();
  workerPromise.catch(() => {
    workerPromise = null;
  });
  return workerPromise;
}

/** Start downloading the OCR engine before it's needed. */
export function warmUpOcr() {
  void getWorker().catch(() => {});
}

/**
 * Grayscale, dark mode flipped to dark-on-light, contrast stretched, and
 * scaled so body text is roughly 30–40 px tall, which is what Tesseract likes.
 */
async function prepare(dataUrl: string): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  // Phone screenshots are ~1080–1290 px wide with ~40 px text. Smaller
  // screenshots (or desktop crops) get scaled up.
  const scale = Math.min(2.5, Math.max(1, 1170 / image.naturalWidth));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  let total = 0;
  for (let index = 0; index < data.length; index += 4) {
    const gray = 0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2];
    data[index] = gray;
    total += gray;
  }
  const mean = total / (data.length / 4);
  const invert = mean < 128;
  for (let index = 0; index < data.length; index += 4) {
    let gray = invert ? 255 - data[index] : data[index];
    // Push light greys (secondary text on light backgrounds) towards black
    // and the background towards white.
    gray = Math.max(0, Math.min(255, (gray - 40) * 1.4));
    data[index] = data[index + 1] = data[index + 2] = gray;
    data[index + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

/** Raw OCR lines with positions, before any interpretation. */
export async function readLines(
  dataUrl: string,
  onLoad?: (progress: number) => void,
): Promise<{ lines: OcrLine[]; width: number; height: number }> {
  const worker = await getWorker(onLoad);
  const canvas = await prepare(dataUrl);
  const { data } = await worker.recognize(canvas, {}, { blocks: true, text: false });
  const lines: OcrLine[] = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        lines.push({
          text: line.text,
          confidence: line.confidence,
          x0: line.bbox.x0,
          y0: line.bbox.y0,
          x1: line.bbox.x1,
          y1: line.bbox.y1,
        });
      }
    }
  }
  return { lines, width: canvas.width, height: canvas.height };
}

export async function recognizeLocally(
  dataUrl: string,
  onLoad?: (progress: number) => void,
): Promise<ParsedTrack[]> {
  const { lines, width, height } = await readLines(dataUrl, onLoad);
  return parseLines(lines, { width, height });
}
