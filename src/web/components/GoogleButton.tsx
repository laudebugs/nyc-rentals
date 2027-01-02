import { useState } from "react";
import { Button } from "../../components/Button";
import { GoogleMark } from "../../components/brand-marks/GoogleMark";
import { FieldMessage } from "../../components/FieldMessage";
import { signInWithGoogle } from "../account/account-store";

/** Leaves for Google's own page. `after` brings the person back to where they were. */
export function GoogleButton({ after }: { after?: Parameters<typeof signInWithGoogle>[0] }) {
  const [isLeaving, setIsLeaving] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const leave = async () => {
    setIsLeaving(true);
    const problem = await signInWithGoogle(after);
    setFault(problem);
    if (problem) setIsLeaving(false);
  };
  return (
    <div className="google-sign-in">
      <Button className="google" isBusy={isLeaving} onClick={() => void leave()}>
        {!isLeaving && <GoogleMark />}
        {isLeaving ? "Going to Google" : "Continue with Google"}
      </Button>
      <div aria-live="polite">{fault && <FieldMessage kind="wrong">{fault}</FieldMessage>}</div>
    </div>
  );
}
