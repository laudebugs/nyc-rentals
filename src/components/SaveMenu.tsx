import { useState } from "react";
import { Button } from "./Button";
import { Checkbox } from "./Checkbox";
import { Icon } from "./Icon";
import { usePopup } from "./usePopup";

export interface SaveList {
  id: string;
  name: string;
  hasHome: boolean;
}

interface SaveMenuProps {
  lists: readonly SaveList[];
  onToggle: (listId: string, hasHome: boolean) => void;
  /** Makes a list with this name and puts the home in it. */
  onAdd: (name: string) => void;
}

/** Saves a home to one or more lists. */
export function SaveMenu({ lists, onToggle, onAdd }: SaveMenuProps) {
  const { isOpen, toggle, boxProps } = usePopup();
  const [newName, setNewName] = useState("");
  const savedCount = lists.filter((list) => list.hasHome).length;

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    // A name that exists already means that list, not a second one.
    const existing = lists.find((list) => list.name.toLowerCase() === name.toLowerCase());
    if (existing) onToggle(existing.id, true);
    else onAdd(name);
    setNewName("");
  };

  return (
    <div className="pop" {...boxProps}>
      <button
        type="button"
        className="btn line save"
        aria-pressed={savedCount > 0}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={toggle}
      >
        <Icon name="bookmark" />
        {savedCount > 0 ? `Saved in ${savedCount}` : "Save"}
        <Icon name="down" />
      </button>
      {isOpen && (
        <div className="float save-list" role="dialog" aria-label="Save to a list">
          <p className="menu-head">Save to</p>
          {lists.map((list) => (
            <Checkbox
              key={list.id}
              look="option"
              label={list.name}
              checked={list.hasHome}
              onChange={(isChecked) => onToggle(list.id, isChecked)}
            />
          ))}
          <hr className="rule" />
          <form
            className="new-list"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <span className="input">
              <input
                type="text"
                aria-label="Name of a new list"
                placeholder="New list"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
              />
            </span>
            <Button type="submit">Add</Button>
          </form>
        </div>
      )}
    </div>
  );
}
