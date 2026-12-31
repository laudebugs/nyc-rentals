import { ICON_PATHS } from "./icon-paths";

export type IconName = keyof typeof ICON_PATHS;

interface IconProps {
  name: IconName;
  /** 16, 20 or 24 px. */
  size?: "small" | "medium" | "large";
  className?: string;
}

const SIZE_CLASS = { small: "", medium: "m", large: "l" } as const;

/** A drawing in the color of the words around it. Screen readers skip it, so a word or label always goes with it. */
export function Icon({ name, size = "small", className = "" }: IconProps) {
  return (
    <svg className={`i ${SIZE_CLASS[size]} ${className}`} viewBox="0 0 16 16" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
