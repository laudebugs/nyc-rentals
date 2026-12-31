import { type KeyboardEvent, type ReactNode, useId, useState } from "react";

export interface Tab {
  id: string;
  label: string;
  content: ReactNode;
}

const STEP_BY_KEY: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

/** Changes what one part of a page shows. To change the page, use links. */
export function Tabs({ label, tabs }: { label: string; tabs: readonly Tab[] }) {
  const id = useId();
  const [chosenId, setChosenId] = useState(tabs[0]?.id);
  const chosen = tabs.find((tab) => tab.id === chosenId) ?? tabs[0];

  const moveByKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP_BY_KEY[event.key];
    if (!step || !chosen) return;
    event.preventDefault();
    const nextIndex = (tabs.indexOf(chosen) + step + tabs.length) % tabs.length;
    setChosenId(tabs[nextIndex]?.id);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[nextIndex]?.focus();
  };

  return (
    <>
      <div className="tabs" role="tablist" aria-label={label} onKeyDown={moveByKey}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`${id}-${tab.id}`}
            aria-selected={tab === chosen}
            aria-controls={`${id}-panel`}
            tabIndex={tab === chosen ? 0 : -1}
            onClick={() => setChosenId(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div id={`${id}-panel`} className="tab-panel" role="tabpanel" aria-labelledby={`${id}-${chosen?.id}`}>
        {chosen?.content}
      </div>
    </>
  );
}
