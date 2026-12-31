import type { Map as MapLibreMap } from "maplibre-gl";
import { ICON_PATHS } from "../../components/icon-paths";
import { FAMILY_COLORS, familyOf, letterColorOf, type SubwayLine, signsOf } from "../../lib/subway";
import type { MapPalette } from "./palettes";
import { PARK_PATTERN } from "./style";

/** The names under which a layer asks for a picture. A subway stop adds its lines, as in `subway:["A","C"]`. */
export const STOP_IMAGE = { subway: "subway:", bike: "bike", ferry: "ferry" } as const;

/** Pictures are drawn at twice their size, so they stay sharp on a dense screen. */
const SHARPNESS = 2;
const BULLET_SIZE = 17;
const BULLET_GAP = 1;
const BULLETS_IN_A_ROW = 4;
const RIM = 2;

function draw(width: number, height: number, paint: (context: CanvasRenderingContext2D) => void): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * SHARPNESS);
  canvas.height = Math.ceil(height * SHARPNESS);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.scale(SHARPNESS, SHARPNESS);
  paint(context);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

function fillCircle(context: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, 2 * Math.PI);
  context.fill();
}

/** A dark plate with the round signs of the lines that stop there, as on a station sign. */
function drawSubwayStop(lines: readonly SubwayLine[]) {
  const columns = Math.min(lines.length, BULLETS_IN_A_ROW);
  const rows = Math.ceil(lines.length / BULLETS_IN_A_ROW);
  const step = BULLET_SIZE + BULLET_GAP;
  const frame = 2 * RIM + 2;
  const width = columns * step - BULLET_GAP + 2 * frame;
  const height = rows * step - BULLET_GAP + 2 * frame;
  return draw(width, height, (context) => {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#111111";
    context.fillRect(RIM, RIM, width - 2 * RIM, height - 2 * RIM);
    context.textAlign = "center";
    context.textBaseline = "middle";
    for (const [index, line] of lines.entries()) {
      const x = frame + (index % BULLETS_IN_A_ROW) * step + BULLET_SIZE / 2;
      const y = frame + Math.floor(index / BULLETS_IN_A_ROW) * step + BULLET_SIZE / 2;
      fillCircle(context, x, y, BULLET_SIZE / 2, FAMILY_COLORS[familyOf(line)]);
      context.font = `700 ${line.length > 1 ? 7.5 : 11.5}px "Inter Tight Variable", sans-serif`;
      context.fillStyle = letterColorOf(line);
      context.fillText(line, x, y + 0.5);
    }
  });
}

/** A round sign with one of the app's icons in it. */
function drawRoundSign(icon: keyof typeof ICON_PATHS, color: string, iconColor: string) {
  const size = 24;
  const iconSize = 15;
  return draw(size, size, (context) => {
    fillCircle(context, size / 2, size / 2, size / 2, iconColor);
    fillCircle(context, size / 2, size / 2, size / 2 - 1.5, color);
    context.translate((size - iconSize) / 2, (size - iconSize) / 2);
    context.scale(iconSize / 16, iconSize / 16);
    context.strokeStyle = iconColor;
    context.lineWidth = 1.6;
    context.stroke(new Path2D(ICON_PATHS[icon]));
  });
}

function drawParkDots({ parkLine }: MapPalette) {
  return draw(12, 12, (context) => {
    context.globalAlpha = 0.55;
    fillCircle(context, 3, 3, 0.9, parkLine);
    fillCircle(context, 9, 9, 0.9, parkLine);
  });
}

function drawImage(id: string, palette: MapPalette, isDark: boolean): ImageData | null {
  const rim = isDark ? "#0e1317" : "#ffffff";
  if (id === PARK_PATTERN) return drawParkDots(palette);
  if (id === STOP_IMAGE.bike) return drawRoundSign("bike", palette.bike, rim);
  if (id === STOP_IMAGE.ferry) return drawRoundSign("ferry", palette.ferry, rim);
  if (!id.startsWith(STOP_IMAGE.subway)) return null;
  const lines: unknown = JSON.parse(id.slice(STOP_IMAGE.subway.length));
  const signs = Array.isArray(lines) ? signsOf(lines.map(String)) : [];
  return signs.length > 0 ? drawSubwayStop(signs) : null;
}

/** Draws each picture when a layer first asks for it. `readPalette` gives the colors in use at that moment. */
export function drawImagesOnDemand(map: MapLibreMap, readPalette: () => { palette: MapPalette; isDark: boolean }) {
  map.setMissingStyleImageResolver((id) => {
    if (map.hasImage(id)) return;
    const { palette, isDark } = readPalette();
    const image = drawImage(id, palette, isDark);
    if (image) map.addImage(id, image, { pixelRatio: SHARPNESS });
  });
}
