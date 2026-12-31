import { focusAfterRedraw } from "../../components/focus-after-redraw";

export const rowId = (bbl: string) => `saved-${bbl}`;

const find = (selector: string) => document.querySelector<HTMLElement>(selector);
const findPage = () => find("#main");

/** After a row moved or changed. `part` is the control inside it that takes the keyboard. */
export const focusInRow = (bbl: string, part: string) => focusAfterRedraw(() => find(`#${rowId(bbl)} ${part}`));

/** After one of several went away: the one that took its place, else the last, else what the empty page offers. */
export const focusNeighbour = (selector: string, index: number) =>
  focusAfterRedraw(() => {
    const left = document.querySelectorAll<HTMLElement>(selector);
    return left[Math.min(index, left.length - 1)] ?? find(".saved .empty .btn") ?? findPage();
  });

/** After Undo or Close took the message away: the building's own row or Save button, else the page. */
export const focusBuildingOrPage = (bbl: string) =>
  focusAfterRedraw(() => find(`#${rowId(bbl)} .name`) ?? find(`[data-saves="${bbl}"]`) ?? findPage());

export const focusSavedView = () => focusAfterRedraw(() => find('.saved [aria-pressed="true"]') ?? findPage());
