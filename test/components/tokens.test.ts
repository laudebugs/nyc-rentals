import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../src/styles/tokens.css", import.meta.url), "utf8");

type Look = "light" | "dark";

/** The colors of one rule. A role is one color, or `light-dark(light, dark)`. */
function rolesOf(selector: string, look: Look): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`tokens.css has no rule for ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  const roles: Record<string, string> = {};
  for (const [, role = "", value = ""] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    const [light, dark = light] = value.match(/#[0-9a-f]{6}/gi) ?? [];
    const color = look === "light" ? light : dark;
    if (color) roles[role] = color;
  }
  return roles;
}

function luminance(hex: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const share = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one = "", other = ""): number {
  const [light = 0, dark = 0] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const colorsIn = (look: Look) => rolesOf(":root", look);
const moreContrastIn = (look: Look) => ({ ...colorsIn(look), ...rolesOf('[data-contrast="more"]', look) });
const THEMES = {
  light: colorsIn("light"),
  dark: colorsIn("dark"),
  "light, more contrast": moreContrastIn("light"),
  "dark, more contrast": moreContrastIn("dark"),
};
const TEXT_ROLES = ["ink", "soft", "accent-text", "link", "ok", "warn", "error"];
const SURFACES = ["paper", "panel", "hover"];

describe.each(Object.entries(THEMES))("colors in %s", (_name, roles) => {
  it("keeps words readable on every surface", () => {
    const pairs = TEXT_ROLES.flatMap((text) => SURFACES.map((surface) => [text, surface]));
    const faint = [...pairs, ["on-accent", "accent"], ["paper", "ink"]].filter(
      ([text = "", surface = ""]) => contrast(roles[text], roles[surface]) < 4.5,
    );
    expect(faint).toEqual([]);
  });

  it("keeps borders and the accent visible", () => {
    const pairs = ["edge", "accent"].flatMap((mark) => ["paper", "panel"].map((surface) => [mark, surface]));
    const faint = pairs.filter(([mark = "", surface = ""]) => contrast(roles[mark], roles[surface]) < 3);
    expect(faint).toEqual([]);
  });
});
