// Draws a Baby Future Fund invite card on the parent's phone (spec 003, FR-022,
// FR-023). 1080×1350 JPEG on an offscreen canvas. The photo is read locally,
// downscaled to 1000 px once on load and re-encoded, so EXIF (location, camera) is
// dropped and nothing is uploaded. Colors come from the --invite-* tokens in
// index.css; fonts are the app's Quicksand and Nunito.

import { cardFutureLine, cardHeadline, formatEventDate, type InviteDetails } from "@/lib/giftInvites";

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
export const MAX_PHOTO_BYTES = 30 * 1024 * 1024;

export type CardDesign = "garden" | "sunrise" | "lullaby";
export const CARD_DESIGNS: readonly CardDesign[] = ["garden", "sunrise", "lullaby"];
export const CARD_DESIGN_LABELS: Record<CardDesign, string> = {
  garden: "Garden",
  sunrise: "Sunrise",
  lullaby: "Lullaby",
};

export interface CardPalette {
  shadow: string;
  ink: string;
  inkSoft: string;
  paper: string;
  accent: string;
  background: string;
}

/** Reads a design's colors from the --invite-* CSS tokens as hsl() strings. */
export function cardPalette(design: CardDesign, root: Element = document.documentElement): CardPalette {
  const css = getComputedStyle(root);
  const token = (name: string) => {
    const v = css.getPropertyValue(`--invite-${name}`).trim();
    return v ? `hsl(${v})` : "";
  };
  const shadow = css.getPropertyValue("--invite-shadow").trim();
  return {
    shadow: shadow ? `hsl(${shadow} / 0.08)` : "transparent",
    ink: token("ink"),
    inkSoft: token("ink-soft"),
    paper: token("paper"),
    accent: token(design),
    background: token(`${design}-bg`),
  };
}

export class InviteCardError extends Error {
  constructor(public reason: "photo_type" | "photo_size" | "photo_read" | "render") {
    super(reason);
    this.name = "InviteCardError";
  }
}

/** Problem with a chosen photo, or null. */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!file.type.startsWith("image/")) return "Choose a photo (JPEG, PNG or HEIC).";
  if (file.size > MAX_PHOTO_BYTES) return "That photo is over 30 MB. Choose a smaller one.";
  return null;
}

/** Longest side a photo is kept at: the card draws it at 460 px. */
export const PHOTO_MAX_SIDE = 1000;

export type CardPhoto = HTMLCanvasElement;

function shrinkToCanvas(src: CanvasImageSource, w: number, h: number): CardPhoto {
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d");
  if (!ctx) throw new InviteCardError("photo_read");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/**
 * Decodes a photo (honoring its rotation) and keeps only a copy at most
 * 1000 px on its longest side, so a 48 MP camera photo doesn't sit in memory.
 * The full-size decode is released straight away. Throws InviteCardError("photo_read").
 */
export async function loadPhoto(file: Blob): Promise<CardPhoto> {
  if (typeof createImageBitmap === "function") {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return shrinkToCanvas(bitmap, bitmap.width, bitmap.height);
    } catch {
      // Fall through to <img>, which some WebKit builds decode where
      // createImageBitmap can't (HEIC on iOS).
    } finally {
      bitmap?.close();
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return shrinkToCanvas(img, img.naturalWidth, img.naturalHeight);
  } catch {
    throw new InviteCardError("photo_read");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Frees a photo's pixels now rather than at the next garbage collection. */
export function releasePhoto(photo: CardPhoto | null | undefined) {
  if (!photo) return;
  photo.width = 0;
  photo.height = 0;
}

/** Splits text into at most `maxLines` lines that fit `maxWidth`, ending with "…" if cut. */
export function wrapLines(
  measure: (s: string) => number,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (measure(next) <= maxWidth || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === maxLines) {
      line = "";
      let last = lines[maxLines - 1];
      const ellipsis = (t: string) => `${t.replace(/[\s,.;:!?]+$/, "")}…`;
      while (measure(ellipsis(last)) > maxWidth && last.includes(" ")) last = last.slice(0, last.lastIndexOf(" "));
      lines[maxLines - 1] = ellipsis(last);
      return lines;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(fallback);
      },
    );
  });
}

/** Waits up to 2 s for the brand fonts; after that the card uses system fonts. */
async function ensureFonts() {
  if (!document.fonts?.load) return;
  await withTimeout(
    Promise.all([
      document.fonts.load('700 88px "Quicksand"'),
      document.fonts.load('600 44px "Nunito"'),
      document.fonts.load('700 44px "Nunito"'),
    ]).then(() => undefined),
    2000,
    undefined,
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawHeart(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string) {
  const s = size / 2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.75);
  ctx.bezierCurveTo(cx - s * 1.2, cy - s * 0.05, cx - s * 0.6, cy - s * 0.95, cx, cy - s * 0.35);
  ctx.bezierCurveTo(cx + s * 0.6, cy - s * 0.95, cx + s * 1.2, cy - s * 0.05, cx, cy + s * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export interface CardInput extends InviteDetails {
  design: CardDesign;
  photo?: CardPhoto | null;
}

/** Draws the card onto `ctx` (CARD_WIDTH × CARD_HEIGHT). Exported for tests. */
export function drawCard(ctx: CanvasRenderingContext2D, input: CardInput, p: CardPalette) {
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  ctx.fillStyle = p.background;
  ctx.fillRect(0, 0, W, H);

  // Soft circles in the corners, in the design's accent.
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = p.accent;
  for (const [x, y, r] of [[80, 90, 170], [W - 60, 300, 120], [120, H - 160, 110], [W - 120, H - 70, 190]]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // White panel.
  const px = 80;
  const py = 80;
  const pw = W - 160;
  const ph = H - 160;
  ctx.save();
  ctx.shadowColor = p.shadow;
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = p.paper;
  roundRect(ctx, px, py, pw, ph, 56);
  ctx.fill();
  ctx.restore();

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const cx = W / 2;
  let y = py + 90;

  if (input.photo) {
    const d = 460;
    const top = py + 70;
    const img = input.photo;
    const scale = Math.max(d / img.width, d / img.height);
    const sw = d / scale;
    const sh = d / scale;
    const sx = (img.width - sw) / 2;
    const sy = (img.height - sh) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, top + d / 2, d / 2 + 14, 0, Math.PI * 2);
    ctx.fillStyle = p.background;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, top + d / 2, d / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, sx, sy, sw, sh, cx - d / 2, top, d, d);
    ctx.restore();
    y = top + d + 120;
  }

  ctx.font = '700 88px "Quicksand", system-ui, sans-serif';
  const headline = wrapLines((s) => ctx.measureText(s).width, cardHeadline(input), pw - 120, 2);
  const date = formatEventDate(input.eventDate);

  if (!input.photo) {
    // No photo: a heart mark, then the text, centred in the space above the pill.
    const block = 300 + headline.length * 100 + (date ? 60 : 0);
    const areaTop = py + 60;
    const areaBottom = py + ph - 260;
    const start = areaTop + Math.max(0, (areaBottom - areaTop - block) / 2);
    const hy = start + 120;
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(cx, hy, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawHeart(ctx, cx, hy, 120, p.accent);
    y = start + 300 + 70;
  }

  // Headline: up to 2 lines.
  ctx.fillStyle = p.ink;
  for (const line of headline) {
    ctx.fillText(line, cx, y);
    y += 100;
  }

  if (date) {
    ctx.fillStyle = p.inkSoft;
    ctx.font = '600 44px "Nunito", system-ui, sans-serif';
    ctx.fillText(date, cx, y + 10);
  }

  // "Give to Name's future" pill near the bottom.
  ctx.font = '700 44px "Nunito", system-ui, sans-serif';
  const future = wrapLines((s) => ctx.measureText(s).width, cardFutureLine(input.name), pw - 200, 1)[0] ?? "";
  const tw = ctx.measureText(future).width;
  const pillW = tw + 120;
  const pillH = 100;
  const pillY = py + ph - 230;
  ctx.fillStyle = p.accent;
  roundRect(ctx, cx - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.fillStyle = p.paper;
  ctx.fillText(future, cx, pillY + 64);

  ctx.fillStyle = p.inkSoft;
  ctx.font = '600 28px "Nunito", system-ui, sans-serif';
  ctx.fillText("Made with Grace Flare", cx, py + ph - 60);
}

// One canvas, reused: iOS WebKit caps total canvas memory, and a fresh
// 1080×1350 canvas per render (about 6 MB each) can hit that cap before
// garbage collection frees the old ones.
let sharedCanvas: HTMLCanvasElement | null = null;

/** Renders the card to a JPEG blob. Throws InviteCardError("render"), including after 8 s. */
export async function renderInviteCard(input: CardInput): Promise<Blob> {
  await ensureFonts();
  sharedCanvas ??= document.createElement("canvas");
  const canvas = sharedCanvas;
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new InviteCardError("render");
  drawCard(ctx, input, cardPalette(input.design));
  const blob = await withTimeout(
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9)),
    8000,
    null,
  );
  if (!blob) throw new InviteCardError("render");
  return blob;
}
