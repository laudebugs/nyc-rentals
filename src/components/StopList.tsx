import type { SubwayLine } from "../lib/subway";
import { SubwayLines } from "./SubwayLines";

export interface Stop {
  id: string;
  name: string;
  lines: readonly SubwayLine[];
  walkMinutes: number;
}

/** The nearest stations and the walk to each. */
export function StopList({ stops }: { stops: readonly Stop[] }) {
  return (
    <ul className="plain-list">
      {stops.map((stop) => (
        <li key={stop.id} className="kv stop">
          <span>
            <SubwayLines lines={stop.lines} />
            {stop.name}
          </span>
          <span className="num strong">{stop.walkMinutes} min</span>
        </li>
      ))}
    </ul>
  );
}
