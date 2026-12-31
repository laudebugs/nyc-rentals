import type { Editor } from "@tiptap/react";
import { type FormEvent, useCallback, useRef, useState } from "react";
import { readLink } from "../../lib/links";
import { Button } from "../Button";
import { Icon } from "../Icon";
import { TextField } from "../TextField";
import { Tooltip } from "../Tooltip";
import { useOutsidePress } from "../useOutsidePress";
import type { ToolProps } from "./tool-props";
import { useFocusAfterClick } from "./useFocusAfterClick";

interface LinkToolProps {
  editor: Editor;
  isLink: boolean;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  toolProps: ToolProps;
}

/** Adds, changes and removes a link. */
export function LinkTool({ editor, isLink, isOpen, onOpenChange, toolProps }: LinkToolProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  useOutsidePress(boxRef, isOpen, close);

  const closeAndFocusLetter = () => {
    onOpenChange(false);
    editor.commands.focus();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only listens for Escape and Tab from the controls inside.
    <div
      className="pop"
      ref={boxRef}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !isOpen) return;
        event.stopPropagation();
        closeAndFocusLetter();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onOpenChange(false);
      }}
    >
      <button
        type="button"
        className="btn quiet icon"
        aria-label="Link"
        aria-pressed={isLink}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => (isOpen ? closeAndFocusLetter() : onOpenChange(true))}
        {...toolProps}
      >
        <Icon name="link" />
        <Tooltip text="Link (Cmd K)" />
      </button>
      {isOpen && <LinkForm editor={editor} isLink={isLink} onDone={closeAndFocusLetter} />}
    </div>
  );
}

function LinkForm({ editor, isLink, onDone }: { editor: Editor; isLink: boolean; onDone: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState(String(editor.getAttributes("link").href ?? ""));
  const [isRefused, setIsRefused] = useState(false);
  useFocusAfterClick(inputRef);

  const save = (event: FormEvent) => {
    event.preventDefault();
    // The letter may sit in a form of its own, which this must not send.
    event.stopPropagation();
    const href = readLink(address);
    if (!href) {
      setIsRefused(true);
      return;
    }
    const chain = editor.chain().focus().extendMarkRange("link");
    if (editor.state.selection.empty && !isLink) {
      // With nothing selected there is no text to carry the link, so the address becomes the text.
      const text = { type: "text", text: address.trim(), marks: [{ type: "link", attrs: { href } }] };
      chain.insertContent(text).run();
    } else {
      chain.setLink({ href }).run();
    }
    onDone();
  };

  return (
    <form className="float link-panel" role="dialog" aria-label="Link" onSubmit={save}>
      <TextField
        ref={inputRef}
        label="Web, email or phone link"
        placeholder="example.com"
        value={address}
        error={isRefused ? "That address does not work. Try one like example.com." : null}
        onChange={(typed) => {
          setAddress(typed);
          setIsRefused(false);
        }}
      />
      <div className="actions">
        <Button type="submit" kind="main">
          Save the link
        </Button>
        {isLink && (
          <Button
            kind="text"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              onDone();
            }}
          >
            Remove it
          </Button>
        )}
      </div>
    </form>
  );
}
