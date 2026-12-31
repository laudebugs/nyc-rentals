import type { Look } from "../lib/theme";
import { Button } from "./Button";
import { ButtonGroup } from "./ButtonGroup";
import type { IconName } from "./Icon";
import { useTheme } from "./ThemeProvider";

const CHOICES: { look: Look; label: string; icon: IconName }[] = [
  { look: "light", label: "Light", icon: "sun" },
  { look: "dark", label: "Dark", icon: "moon" },
  { look: "auto", label: "Auto", icon: "auto" },
];

/** Light, dark or like the device, and more contrast in each. The M key also changes the look. */
export function ThemePicker() {
  const { look, setLook, hasMoreContrast, setHasMoreContrast } = useTheme();
  return (
    <div className="theme-picker">
      <ButtonGroup label="Theme">
        {CHOICES.map((choice) => (
          <Button
            key={choice.look}
            icon={choice.icon}
            aria-pressed={choice.look === look}
            onClick={() => setLook(choice.look)}
          >
            {choice.label}
          </Button>
        ))}
      </ButtonGroup>
      <Button icon="contrast" aria-pressed={hasMoreContrast} onClick={() => setHasMoreContrast(!hasMoreContrast)}>
        More contrast
      </Button>
    </div>
  );
}
