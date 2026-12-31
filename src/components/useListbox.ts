import { type KeyboardEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import type { IconName } from "./Icon";

export interface Choice<Value> {
  value: Value;
  label: string;
  /** Tells apart choices that read the same, such as two buildings on one street without a number. */
  id?: string;
  /** Drawn in the place of the label, such as the sign of a train line. */
  look?: ReactNode;
  icon?: IconName;
  /** Smaller words below the label. */
  detail?: string;
  /** What kind of thing it is, for a list that mixes several. */
  tag?: { icon: IconName; word: string };
  /** A short word on the right, such as a count. */
  note?: string;
}

interface ListboxOptions<Value> {
  choices: readonly Choice<Value>[];
  isChosen: (value: Value) => boolean;
  onPick: (value: Value) => void;
  /** A list where several can be chosen stays open after each pick. */
  staysOpen?: boolean;
}

/**
 * The keyboard and highlight of a list of choices. The control that opens the list keeps the focus, and
 * `aria-activedescendant` names the highlighted choice.
 */
export function useListbox<Value>({ choices, isChosen, onPick, staysOpen = false }: ListboxOptions<Value>) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [wantedIndex, setWantedIndex] = useState(0);
  // The list can shrink while it is open, so the wanted place may be past its end.
  const activeIndex = Math.min(wantedIndex, choices.length - 1);
  const optionId = (index: number) => `${listId}-${index}`;

  const close = useCallback(() => setIsOpen(false), []);
  // A long list opens with the chosen one in view.
  useEffect(() => {
    if (isOpen) listRef.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [isOpen]);
  const open = () => {
    const firstChosen = choices.findIndex((choice) => isChosen(choice.value));
    setWantedIndex(Math.max(0, firstChosen));
    setIsOpen(true);
  };
  const highlight = (index: number) => {
    const next = Math.max(0, Math.min(choices.length - 1, index));
    setWantedIndex(next);
    listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const pick = (choice: Choice<Value>) => {
    onPick(choice.value);
    if (!staysOpen) close();
  };
  /** The same letter again goes to the next match, and round to the first. */
  const jumpToLetter = (letter: string) => {
    const indexes = choices.map((_, offset) => (activeIndex + 1 + offset) % choices.length);
    const found = indexes.find((index) => choices[index]?.label.toLowerCase().startsWith(letter.toLowerCase()));
    if (found !== undefined) highlight(found);
  };

  /** Handles a key that works the same in a button and in a text field. Returns whether it did. */
  const handleListKey = (event: KeyboardEvent): boolean => {
    if (!isOpen) {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return false;
      event.preventDefault();
      open();
      return true;
    }
    if (event.key === "Tab") {
      close();
      return true;
    }
    const active = choices[activeIndex];
    if (event.key === "ArrowDown") highlight(activeIndex + 1);
    else if (event.key === "ArrowUp") highlight(activeIndex - 1);
    else if (event.key === "Enter" && active) pick(active);
    else if (event.key === "Escape") {
      event.stopPropagation();
      close();
    } else return false;
    event.preventDefault();
    return true;
  };

  /** The keys of a button that opens a list: also Space, Home, End and the first letter. */
  const handleButtonKey = (event: KeyboardEvent) => {
    if (handleListKey(event) || !isOpen) return;
    const active = choices[activeIndex];
    if (event.key === " " && active) pick(active);
    else if (event.key === "Home") highlight(0);
    else if (event.key === "End") highlight(choices.length - 1);
    else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey) jumpToLetter(event.key);
    else return;
    event.preventDefault();
  };

  return {
    isOpen,
    open,
    close,
    pick,
    listId,
    listRef,
    optionId,
    activeIndex,
    activeId: isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined,
    highlightFirst: () => setWantedIndex(0),
    clearHighlight: () => setWantedIndex(-1),
    handleListKey,
    handleButtonKey,
  };
}
