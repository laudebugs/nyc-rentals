import { formatTime } from "../lib/days";
import { Icon } from "./Icon";

/** `savedAt` is a time such as "09:40". */
export function OfflineLine({ savedAt }: { savedAt: string }) {
  return (
    <div className="offline" role="status">
      <Icon name="clock" />
      <span>No connection. Showing what was saved at {formatTime(savedAt)}.</span>
    </div>
  );
}
