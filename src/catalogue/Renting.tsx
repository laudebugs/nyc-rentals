import { useState } from "react";
import { Button } from "../components/Button";
import { CheckList } from "../components/CheckList";
import { CompareTable } from "../components/CompareTable";
import { ContactCard } from "../components/ContactCard";
import { CostList } from "../components/CostList";
import { LetterCard } from "../components/LetterCard";
import { ProgramRow } from "../components/ProgramRow";
import { StopList } from "../components/StopList";
import { Part } from "./parts";

export function Renting() {
  const [isApproved, setIsApproved] = useState(false);
  return (
    <div className="cols three">
      <div>
        <Part title="ContactCard">
          <ContactCard
            company="Vivmark Residential Management"
            phone="312-474-1300"
            phoneNote="Company line"
            checkedOn="2026-12-31"
            sourceHref="#renting"
          >
            <Button kind="main" icon="mail">
              Write to them
            </Button>
          </ContactCard>
        </Part>
        <Part title="StopList">
          <StopList
            stops={[
              { id: "50-8av", name: "50 St", lines: ["C", "E"], walkMinutes: 1 },
              { id: "50-bway", name: "50 St", lines: ["1"], walkMinutes: 3 },
              { id: "49", name: "49 St", lines: ["N", "R", "W"], walkMinutes: 4 },
            ]}
          />
        </Part>
        <Part title="ProgramRow">
          <ProgramRow
            name="River Rock"
            href="#renting"
            address="774 Rockaway Ave, Brooklyn"
            homes="29 homes, 1 and 2 beds"
            rents="$1,766 to $2,148"
            isOpen
          />
          <ProgramRow
            name="Example House"
            href="#renting"
            address="Brooklyn"
            homes="12 homes, studios"
            rents="$1,200"
            isOpen={false}
          />
        </Part>
      </div>
      <div>
        <Part title="CheckList">
          <CheckList
            checks={[
              { result: "ok", title: "The manager lists this home", note: "It is on the manager's own site." },
              { result: "ask", title: "Is this home rent-stabilized?", note: "Ask for the rent history." },
              { result: "warn", title: "The fees are not stated", note: "Ask for every fee in writing." },
            ]}
          />
        </Part>
        <Part title="CostList">
          <CostList
            costs={[
              { label: "First month", amount: 4574 },
              { label: "Deposit, one month", amount: 4574 },
              { label: "Application fee, at most", amount: 20 },
            ]}
            totalLabel="To move in, at most"
            missingNote="Broker fee not stated. Ask before you apply."
          />
        </Part>
      </div>
      <div>
        <Part title="LetterCard" note="Nothing goes out before the person approves it.">
          <LetterCard
            kicker="Letter 1 of 2, by their form"
            home="250 West 50 St, 08J"
            preview="I saw your listing at $4,574 a month. Is it still available, and what does it cost to move in?"
            isApproved={isApproved}
            onApprove={() => setIsApproved(true)}
            onUndo={() => setIsApproved(false)}
            onEdit={() => {}}
          />
        </Part>
        <Part title="CompareTable">
          <CompareTable
            label="Compare two homes"
            homes={[
              { id: "250", heading: "250 West 50 St, 08J" },
              { id: "10", heading: "10 Barclay St, 38F" },
            ]}
            rows={[
              { label: "Rent", icon: "rent", values: ["$4,574", "$4,595"], best: { index: 0, label: "Lowest" } },
              { label: "Nearest train", icon: "train", values: ["1 min", "1 min"] },
              { label: "Opens", icon: "calendar", values: ["4 Jan", null] },
              { label: "Listed by", icon: "person", values: ["Manager", "Broker"] },
            ]}
          />
        </Part>
      </div>
    </div>
  );
}
