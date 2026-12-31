import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast } from "../contrast";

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
