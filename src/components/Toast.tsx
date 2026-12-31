import { Button } from "./Button";
import { IconButton } from "./IconButton";

interface ToastProps {
  children: string;
  onUndo?: () => void;
  onClose: () => void;
}

/** Says that something was done, and offers to undo it. It stays until it is closed, so nobody has to hurry. */
export function Toast({ children, onUndo, onClose }: ToastProps) {
  return (
    <div className="toast" role="status">
      <span>{children}</span>
      {onUndo && (
        <Button kind="text" onClick={onUndo}>
          Undo
        </Button>
      )}
      <IconButton label="Close" icon="close" kind="quiet" onClick={onClose} />
    </div>
  );
}
