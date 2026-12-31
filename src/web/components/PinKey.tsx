import { MapPin, type Pin } from "../../components/MapPin";

export interface PinMeaning {
  pin: Pin;
  meaning: string;
}

/** Says what each look of a pin means. */
export function PinKey({ entries }: { entries: readonly PinMeaning[] }) {
  return (
    <ul className="pin-key" aria-label="What the pins mean">
      {entries.map(({ pin, meaning }) => (
        <li key={meaning}>
          <MapPin pin={pin} /> {meaning}
        </li>
      ))}
    </ul>
  );
}
