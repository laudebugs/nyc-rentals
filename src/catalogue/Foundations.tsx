import { Avatar } from "../components/Avatar";
import { Button } from "../components/Button";
import { Icon, type IconName } from "../components/Icon";
import { ICON_PATHS } from "../components/icon-paths";
import { ThemePicker } from "../components/ThemePicker";
import { Part, Sample, Samples } from "./Specimen";

const COLORS = [
  ["paper", "The page"],
  ["panel", "Fields, menus and dialogs"],
  ["hover", "Under the pointer"],
  ["ink", "Text and frames"],
  ["soft", "Labels and notes"],
  ["line", "Hairlines"],
  ["edge", "A quiet control"],
  ["accent", "The one thing to notice"],
  ["accent-text", "Accent as words"],
  ["link", "Links"],
  ["ok", "Good news"],
  ["warn", "Look at this"],
  ["error", "Failed"],
] as const;
const TYPE = [
  ["hero", "$4,574"],
  ["page", "Managers"],
  ["title", "250 West 50 St"],
  ["figure", "550 homes"],
  ["section", "Who to contact"],
  ["row", "10 Barclay St, 38F"],
  ["body", "The building has rent-stabilized homes. Ask if this one is."],
  ["note", "Last seen online 30 December 2026"],
  ["small", "50 St"],
] as const;
const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];

export function Foundations() {
  return (
    <>
      <Part title="Themes" note="Light, dark or like the device, each with more contrast. M changes the look.">
        <ThemePicker />
        <div className="swatches body">
          {COLORS.map(([role, use]) => (
            <div key={role} className="swatch">
              <span style={{ background: `var(--${role})` }} />
              <span>
                <span className="strong">{role}</span>
                <br />
                <span className="note">{use}</span>
              </span>
            </div>
          ))}
        </div>
      </Part>
      <Part title="Type">
        {TYPE.map(([size, words]) => (
          <div key={size} className="type-row">
            <span className="note">{size}</span>
            <span style={{ fontSize: `var(--t-${size})`, lineHeight: 1.1 }}>{words}</span>
          </div>
        ))}
      </Part>
      <Part title="Focus" note="One frame for everything the keyboard can reach: 2 px of ink, 2 px away.">
        <Samples>
          <Button kind="main" className="is-focus">
            Save
          </Button>
          <Button className="is-focus">Save</Button>
        </Samples>
      </Part>
      <Part title="Icon">
        <div className="icon-wall">
          {ICON_NAMES.map((name) => (
            <span key={name}>
              <Icon name={name} size="medium" />
              {name}
            </span>
          ))}
        </div>
      </Part>
      <Part title="Avatar">
        <Samples>
          <Sample name="Initials">
            <Avatar name="Alex Lee" />
          </Sample>
          <Sample name="No name">
            <Avatar name={null} />
          </Sample>
        </Samples>
      </Part>
    </>
  );
}
