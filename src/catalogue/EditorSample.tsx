import { useState } from "react";
import type { LetterFact } from "../components/editor/fact-node";
import { type Letter, RichTextEditor } from "../components/editor/RichTextEditor";
import { SentLetter } from "../components/editor/SentLetter";
import { Part } from "./Specimen";

const FIRST_FACTS: LetterFact[] = [
  { id: "home", label: "Home", value: "250 West 50 St, 08J" },
  { id: "rent", label: "Rent", value: "$4,574 a month" },
  { id: "move", label: "Move-in day", value: "1 February" },
  { id: "name", label: "Your name", value: "Alex" },
  { id: "view", label: "Viewing time", value: null },
];
const FIRST_LETTER =
  '<p>Hello,</p><p>I saw your listing for <span data-fact="home"></span> at <span data-fact="rent"></span>. ' +
  'I would like to move in on <span data-fact="move"></span>.</p><p>Could you tell me:</p>' +
  "<ul><li>Is it <strong>still available</strong>?</li><li>What does it cost to move in, with every fee?</li>" +
  '<li>Can I see it at <span data-fact="view"></span>?</li></ul>' +
  '<p>Thank you,<br><span data-fact="name"></span></p>';
const SENT_LETTER = '<p>Hello, is <span data-fact="home"></span> still open?</p>';

export function EditorSample() {
  const [facts, setFacts] = useState(FIRST_FACTS);
  const [approved, setApproved] = useState<Letter | null>(null);
  return (
    <>
      <Part
        title="RichTextEditor"
        note="Built on Tiptap. The app fills in facts about the home. Choose one to change it everywhere in the letter."
      >
        <RichTextEditor
          label="Letter to the manager"
          initialHtml={FIRST_LETTER}
          facts={facts}
          onFactChange={(id, value) => setFacts(facts.map((fact) => (fact.id === id ? { ...fact, value } : fact)))}
          mostCharacters={1200}
          onApprove={setApproved}
        />
        <p className="note" role="status">
          {approved && `Approved, with ${approved.plainText.length} characters.`}
        </p>
      </Part>
      <Part title="SentLetter">
        <SentLetter html={SENT_LETTER} facts={FIRST_FACTS} sentOn="2026-12-31" />
      </Part>
    </>
  );
}
