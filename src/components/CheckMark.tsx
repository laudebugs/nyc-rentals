import { Icon } from "./Icon";

/** The drawn box after a real checkbox or radio input. It follows the input's own state. */
export function CheckMark({ isRound = false }: { isRound?: boolean }) {
  return (
    <span className={isRound ? "box round" : "box"} aria-hidden="true">
      {!isRound && (
        <>
          <Icon name="check" className="yes" />
          <Icon name="minus" className="some" />
        </>
      )}
    </span>
  );
}
