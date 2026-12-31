import { useState } from "react";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { Button } from "../components/Button";
import { ExpansionPanel } from "../components/ExpansionPanel";
import { FailedPage } from "../components/FailedPage";
import { InstallLine } from "../components/InstallLine";
import { LetterSteps } from "../components/LetterSteps";
import { PageHead } from "../components/PageHead";
import { PhotoStrip } from "../components/PhotoStrip";
import { SettingRow } from "../components/SettingRow";
import { SourceLine } from "../components/SourceLine";
import { Switch } from "../components/Switch";
import { UpdateLine } from "../components/UpdateLine";
import { Part } from "./Specimen";

const ignore = () => {};

export function PageParts() {
  const [isDaily, setIsDaily] = useState(true);
  return (
    <>
      <Part title="PageHead">
        <PageHead
          title="250 West 50 St, 08J"
          summary="1 bed, 666 square feet. Opens 4 January."
          breadcrumbs={
            <Breadcrumbs
              label="Where you are, page example"
              parents={[{ label: "Midtown West", href: "#pages" }]}
              current="250 West 50 St"
            />
          }
          actions={
            <>
              <Button kind="main" icon="mail">
                Write to them
              </Button>
              <Button icon="compare">Compare</Button>
            </>
          }
        />
      </Part>
      <div className="cols">
        <div>
          <Part title="PhotoStrip" note="Real photos of the home, and never a stand-in from another one.">
            <PhotoStrip photos={[]} onOpenAll={ignore} />
          </Part>
          <Part title="SourceLine">
            <SourceLine source="the city's building records" date="2026-12-30" href="#pages" />
          </Part>
          <Part title="LetterSteps">
            <LetterSteps
              steps={[
                { label: "You approved the letter", when: "31 Dec, 10:04", state: "done" },
                { label: "Sent by their form", when: "31 Dec, 10:05", state: "done" },
                { label: "Waiting for a reply", when: "Since 31 Dec", state: "now" },
                { label: "Follow up, if they are quiet", when: "4 Jan", state: "next" },
              ]}
            />
          </Part>
          <Part title="ExpansionPanel">
            <ExpansionPanel title="Violations" summary="2 open">
              Heat not adequate, and a broken door closer.
            </ExpansionPanel>
            <ExpansionPanel title="Elevators" summary="4 inspected" startsOpen>
              Last inspected in March 2026. All passed.
            </ExpansionPanel>
          </Part>
          <Part title="SettingRow">
            <SettingRow title="Letters go out" note="You see each one first.">
              <span className="strong">Only after I approve</span>
            </SettingRow>
            <SettingRow title="Tell me about new homes" note="By email, once a day.">
              <Switch label="Tell me about new homes" isLabelHidden isOn={isDaily} onChange={setIsDaily} />
            </SettingRow>
          </Part>
        </div>
        <div>
          <Part title="FailedPage">
            <FailedPage
              kind="not-found"
              title="This page is not here"
              text="The home may have left the market. Its building page stays."
              actions={<Button kind="main">Search homes</Button>}
            />
            <FailedPage
              kind="error"
              title="The page did not load"
              text="Your lists and letters are safe."
              actions={<Button kind="main">Load it again</Button>}
            />
          </Part>
          <Part title="InstallLine and UpdateLine">
            <InstallLine onInstall={ignore} onDismiss={ignore} />
            <UpdateLine onUpdate={ignore} />
          </Part>
        </div>
      </div>
    </>
  );
}
