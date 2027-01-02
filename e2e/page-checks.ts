import type { Page } from "@playwright/test";

/** Opens one group of the catalogue and waits until its controls work. */
export async function openGroup(page: Page, group: string): Promise<void> {
  await page.goto(`/components?group=${group}`);
  // React marks the page's elements once it has taken them over.
  await page.waitForFunction(() => {
    const main = document.querySelector("main");
    return main !== null && Object.keys(main).some((key) => key.startsWith("__reactFiber"));
  });
  // The editor opens a moment later than the rest of its page.
  if (group === "editor") await page.getByRole("textbox", { name: "Letter to the manager" }).waitFor();
}

/** How far the page itself scrolls sideways, in pixels. */
export function sidewaysScroll(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Text with too little contrast against the plain color behind it, as "ratio words". */
export function faintTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const FEWEST_RATIO = 4.5;
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    // Reading a pixel back is slow, and a page has few colors.
    const known = new Map<string, { r: number; g: number; b: number; a: number }>();
    const toRgba = (color: string) => {
      const seen = known.get(color);
      if (seen) return seen;
      if (!context) throw new Error("This browser gave no canvas to read colors with");
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
      const rgba = { r, g, b, a };
      known.set(color, rgba);
      return rgba;
    };
    const luminance = (color: string) => {
      const { r, g, b } = toRgba(color);
      const [red = 0, green = 0, blue = 0] = [r, g, b].map((channel) => {
        const share = channel / 255;
        return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const backgroundOf = (start: Element) => {
      for (let element: Element | null = start; element; element = element.parentElement) {
        const { backgroundColor } = getComputedStyle(element);
        if (toRgba(backgroundColor).a > 0) return backgroundColor;
      }
      return "white";
    };
    const faint: string[] = [];
    for (const element of document.querySelectorAll("body *")) {
      const words = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent?.trim() ?? "")
        .join(" ")
        .trim();
      const isOff = element.closest("[disabled], [aria-disabled=true], label:has(:disabled), .off") !== null;
      if (!words || isOff || !element.checkVisibility()) continue;
      const [front, back] = [luminance(getComputedStyle(element).color), luminance(backgroundOf(element))];
      const ratio = (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
      if (ratio < FEWEST_RATIO) faint.push(`${ratio.toFixed(2)} ${words.slice(0, 40)}`);
    }
    return faint;
  });
}

/** Controls that a finger would miss, as "width x height name". Links in a sentence and in the breadcrumbs are exempt. A button inside a field counts as part of the field. */
export function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const SMALLEST_PX = 44;
    const small: string[] = [];
    for (const control of document.querySelectorAll("button, summary, label:has(input), .input, select, nav a")) {
      const { width, height } = control.getBoundingClientRect();
      const isInsideAnother = control.matches(".input *");
      const isInTrail = control.closest(".crumbs") !== null;
      if (!control.checkVisibility() || isInsideAnother || isInTrail) continue;
      // Half a pixel is rounding.
      if (width < SMALLEST_PX - 0.5 || height < SMALLEST_PX - 0.5) {
        const name = control.getAttribute("aria-label") ?? control.textContent?.trim() ?? "";
        small.push(`${Math.round(width)} x ${Math.round(height)} ${name.slice(0, 30)}`);
      }
    }
    return small;
  });
}

/** Fields that Safari on an iPhone would zoom in on, because their text is under 16 px. */
export function zoomingFields(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const typed = 'input:not([type="checkbox"], [type="radio"]), textarea, [contenteditable="true"]';
    return [...document.querySelectorAll(typed)]
      .filter((field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16)
      .map((field) => field.outerHTML.slice(0, 120));
  });
}

/** Repeated ids, references to nothing, and controls or pictures without a name. */
export function brokenMarkup(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const ids = [...document.querySelectorAll("[id]")].map((element) => element.id);
    for (const id of new Set(ids)) {
      if (ids.filter((other) => other === id).length > 1) faults.push(`id used twice: ${id}`);
    }
    for (const attribute of ["aria-labelledby", "aria-describedby", "aria-controls", "aria-activedescendant", "for"]) {
      for (const element of document.querySelectorAll(`[${attribute}]`)) {
        for (const id of (element.getAttribute(attribute) ?? "").split(/\s+/)) {
          if (id && !document.getElementById(id)) faults.push(`${attribute} points at nothing: ${id}`);
        }
      }
    }
    const labelledBy = (element: Element) =>
      (element.getAttribute("aria-labelledby") ?? "")
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join("");
    for (const control of document.querySelectorAll("button, a[href], input, textarea, select, [role=img]")) {
      const labels = "labels" in control ? [...((control as HTMLInputElement).labels ?? [])] : [];
      const name =
        control.getAttribute("aria-label") ||
        labelledBy(control) ||
        labels.map((label) => label.textContent).join("") ||
        control.textContent;
      if (!name?.trim() && !control.matches("[hidden], [type=hidden]")) {
        faults.push(`no name: ${control.outerHTML.slice(0, 80)}`);
      }
    }
    return faults;
  });
}
