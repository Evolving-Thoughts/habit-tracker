import type { CampaignReview } from "../types/celebrations";
import { campaignMark } from "./category-mark";
import { reviewFigures } from "./celebrations";

/**
 * "Als Bild speichern" (docs/celebrations.md): the look back on a campaign
 * drawn as a picture, 1080 × 1350 (4:5, what phones show whole), in the
 * colours of the theme in use. Colours come from the tokens, never literals.
 */
const WIDTH = 1080;
const HEIGHT = 1350;
const FONT = '"Nunito Variable", ui-rounded, system-ui, sans-serif';

function token(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

/** `var(--color-mark-teal)` → its value. */
function resolved(value: string): string {
  const name = /var\((--[\w-]+)\)/.exec(value)?.[1];
  return name ? token(name) : value;
}

/** Lines of `text` that fit `width`, at most `limit`, the last one ending in "…". */
function wrap(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
  limit: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= limit) return lines;
  const kept = lines.slice(0, limit);
  kept[limit - 1] = `${kept[limit - 1]!.replace(/\s+\S*$/, "")} …`;
  return kept;
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

/** The campaign's icon, as drawn in the card, for the picture. */
function iconImage(
  svg: SVGElement | null,
  color: string,
): Promise<HTMLImageElement | null> {
  if (!svg) return Promise.resolve(null);
  const copy = svg.cloneNode(true) as SVGElement;
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("width", "96");
  copy.setAttribute("height", "96");
  copy.setAttribute("color", color);
  copy.style.color = color;
  const source = new XMLSerializer().serializeToString(copy);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
  });
}

export async function reviewImage(
  review: CampaignReview,
  icon: SVGElement | null,
): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Das Bild ließ sich nicht zeichnen.");

  const ground = token("--color-ground-deep");
  const surface = token("--color-surface-raised");
  const ink = token("--color-ink");
  const muted = token("--color-ink-muted");
  const line = token("--color-line");
  const onMark = token("--color-on-action");
  const mark = resolved(campaignMark(review.campaign)!);

  context.fillStyle = ground;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = ink;
  context.font = `800 60px ${FONT}`;
  context.textBaseline = "alphabetic";
  context.fillText("Kampagne abgeschlossen", 96, 190);

  const cardX = 72;
  const cardY = 260;
  const cardWidth = WIDTH - cardX * 2;
  const cardHeight = 960;
  roundedRect(context, cardX, cardY, cardWidth, cardHeight, 56);
  context.fillStyle = surface;
  context.fill();
  context.save();
  context.clip();
  context.fillStyle = mark;
  context.fillRect(cardX, cardY, cardWidth, 16);
  context.restore();

  const inner = cardX + 72;
  const innerWidth = cardWidth - 144;
  context.fillStyle = mark;
  context.beginPath();
  context.arc(inner + 64, cardY + 150, 64, 0, Math.PI * 2);
  context.fill();
  const drawn = await iconImage(icon, onMark);
  if (drawn) context.drawImage(drawn, inner + 16, cardY + 102, 96, 96);

  context.fillStyle = ink;
  context.font = `800 64px ${FONT}`;
  let y = cardY + 300;
  for (const text of wrap(context, review.campaign.title, innerWidth, 2)) {
    context.fillText(text, inner, y);
    y += 76;
  }
  if (review.campaign.why) {
    context.fillStyle = muted;
    context.font = `500 40px ${FONT}`;
    y += 12;
    for (const text of wrap(context, review.campaign.why, innerWidth, 3)) {
      context.fillText(text, inner, y);
      y += 54;
    }
  }

  const figuresTop = cardY + cardHeight - 3 * 104 - 40;
  context.fillStyle = line;
  context.fillRect(inner, figuresTop - 36, innerWidth, 3);
  reviewFigures(review).forEach((figure, index) => {
    const row = figuresTop + 40 + index * 104;
    context.fillStyle = muted;
    context.font = `700 40px ${FONT}`;
    context.textAlign = "left";
    context.fillText(figure.label, inner, row);
    context.fillStyle = ink;
    context.font = `800 48px ${FONT}`;
    context.textAlign = "right";
    context.fillText(figure.value, inner + innerWidth, row);
  });
  context.textAlign = "left";

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("Das Bild ließ sich nicht zeichnen.")),
      "image/png",
    ),
  );
}

/** "rueckblick-buch.png": the title in plain letters. */
export function reviewFileName(review: CampaignReview): string {
  const slug = review.campaign.title
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `rueckblick-${slug || "kampagne"}.png`;
}

/**
 * Hands the picture to the phone's share sheet where there is one (save
 * to the gallery from there), else downloads it.
 */
export async function savePicture(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
