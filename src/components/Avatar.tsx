import { Icon } from "./Icon";

/** The initials of a person, or a drawing for someone without a name. */
export function Avatar({ name }: { name: string | null }) {
  const words = name?.trim().split(/\s+/) ?? [];
  const initials = [words[0], words.length > 1 ? words[words.length - 1] : undefined]
    .map((word) => word?.charAt(0).toUpperCase() ?? "")
    .join("");
  return (
    <span className="avatar" role="img" aria-label={name ?? "No name"}>
      {initials || <Icon name="person" />}
    </span>
  );
}
