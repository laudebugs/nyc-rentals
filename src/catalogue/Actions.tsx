import { useState } from "react";
import { Button, type ButtonProps } from "../components/Button";
import { ButtonGroup } from "../components/ButtonGroup";
import { CopyButton } from "../components/CopyButton";
import { IconButton } from "../components/IconButton";
import { Link } from "../components/Link";
import { MoreMenu } from "../components/MoreMenu";
import { type SaveList, SaveMenu } from "../components/SaveMenu";
import { ShortcutKey } from "../components/ShortcutKey";
import { Tooltip } from "../components/Tooltip";
import { Part, Sample, Samples } from "./parts";

const KINDS: { kind: ButtonProps["kind"]; words: string; busyWords: string }[] = [
  { kind: "main", words: "Send the letter", busyWords: "Sending" },
  { kind: "line", words: "Ask about it", busyWords: "Opening" },
  { kind: "text", words: "See all 23", busyWords: "Loading" },
  { kind: "danger", words: "Delete the list", busyWords: "Deleting" },
];

export function Actions() {
  const [lists, setLists] = useState<SaveList[]>([
    { id: "top", name: "Top picks", hasHome: true },
    { id: "work", name: "Near work", hasHome: false },
  ]);
  const [isCompared, setIsCompared] = useState(false);
  const [lastAction, setLastAction] = useState("Nothing chosen yet");
  return (
    <>
      <Part title="Button" note="One main button to a page. The rest are lines or text.">
        {KINDS.map(({ kind, words, busyWords }) => (
          <Samples key={kind}>
            <Sample name="Rest">
              <Button kind={kind}>{words}</Button>
            </Sample>
            <Sample name="Hover">
              <Button kind={kind} className="is-hover">
                {words}
              </Button>
            </Sample>
            <Sample name="Focus">
              <Button kind={kind} className="is-focus">
                {words}
              </Button>
            </Sample>
            <Sample name="Pressed">
              <Button kind={kind} className="is-press">
                {words}
              </Button>
            </Sample>
            <Sample name="Busy">
              <Button kind={kind} isBusy>
                {busyWords}
              </Button>
            </Sample>
            <Sample name="Off">
              <Button kind={kind} disabled>
                {words}
              </Button>
            </Sample>
          </Samples>
        ))}
      </Part>
      <Part title="IconButton, ButtonGroup and Tooltip" note="A button with no word always has a name.">
        <Samples>
          <Sample name="Rest">
            <IconButton label="Close" icon="close" />
          </Sample>
          <Sample name="Quiet">
            <IconButton label="Search" icon="search" kind="quiet" />
          </Sample>
          <Sample name="Off">
            <IconButton label="Close, off" icon="close" disabled />
          </Sample>
          <Sample name="ButtonGroup">
            <ButtonGroup label="Zoom">
              <IconButton label="Zoom in" icon="plus" />
              <IconButton label="Zoom out" icon="minus" />
            </ButtonGroup>
          </Sample>
          <Sample name="Tooltip">
            <Tooltip text="Zoom in" isShown />
          </Sample>
          <Sample name="ShortcutKey">
            <ShortcutKey keys="/" />
          </Sample>
        </Samples>
      </Part>
      <Part title="Menus and toggles">
        <Samples>
          <Sample name="SaveMenu">
            <SaveMenu
              lists={lists}
              onToggle={(id, hasHome) => setLists(lists.map((list) => (list.id === id ? { ...list, hasHome } : list)))}
              onAdd={(name) => setLists([...lists, { id: name, name, hasHome: true }])}
            />
          </Sample>
          <Sample name="MoreMenu">
            <MoreMenu
              label="More for this home"
              actions={[
                { label: "Ask about it", icon: "mail", shortcut: "E", onSelect: () => setLastAction("Asked") },
                { label: "Copy the address", icon: "copy", onSelect: () => setLastAction("Copied") },
              ]}
              dangerAction={{
                label: "Remove from the list",
                icon: "trash",
                onSelect: () => setLastAction("Removed"),
              }}
            />
            <span className="note" role="status">
              {lastAction}
            </span>
          </Sample>
          <Sample name="Toggle">
            <Button icon="compare" aria-pressed={isCompared} onClick={() => setIsCompared(!isCompared)}>
              {isCompared ? "In compare" : "Compare"}
            </Button>
          </Sample>
          <Sample name="CopyButton">
            <CopyButton text="312-474-1300">Copy number</CopyButton>
          </Sample>
        </Samples>
      </Part>
      <Part title="Link">
        <Samples>
          <Sample name="Rest">
            <Link href="#actions">See the source</Link>
          </Sample>
          <Sample name="Hover">
            <Link href="#actions" className="is-hover">
              See the source
            </Link>
          </Sample>
          <Sample name="Focus">
            <Link href="#actions" className="is-focus">
              See the source
            </Link>
          </Sample>
          <Sample name="Leaves the app">
            <Link href="https://www.nyc.gov">nyc.gov</Link>
            <Link href="tel:+13124741300" className="btn main">
              Call
            </Link>
          </Sample>
          <Sample name="Phone">
            <Link href="tel:+13124741300">312-474-1300</Link>
          </Sample>
        </Samples>
      </Part>
    </>
  );
}
