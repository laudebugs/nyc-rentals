/* The shapes of the logo, on a 64-unit square: a pigeon in a subway bullet. */
const BULLET = "M0 32a32 32 0 1 0 64 0 32 32 0 1 0-64 0z";
const PIGEON = "M19 22a12.5 12.5 0 0 1 25 0v9c0 9 7 12 9 25A32 32 0 0 1 9.4 54.6C11 43 19 41 19 31z";
const BEAK = "M43.5 17L57 23.5 44 28z";
const EYE_AND_COLLAR = "M30.5 21.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0zM18.9 32h25.2q.4 2.2 1.5 4H17.2q1.4-1.8 1.7-4z";

/** The app's logo. The name is written beside it, so it stays silent for screen readers. */
export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 64 64" aria-hidden="true">
      <path className="bullet" d={BULLET} />
      <path className="pigeon" d={PIGEON} />
      <path className="beak" d={BEAK} />
      <path className="eye-and-collar" d={EYE_AND_COLLAR} />
    </svg>
  );
}
