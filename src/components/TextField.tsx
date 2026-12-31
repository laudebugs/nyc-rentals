import { type ComponentPropsWithRef, type ReactNode, useId } from "react";
import { FieldMessage } from "./FieldMessage";
import { Icon, type IconName } from "./Icon";

export interface TextFieldProps extends Omit<ComponentPropsWithRef<"input">, "value" | "onChange"> {
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  /** What is wrong and how to put it right. It takes the place of the help. */
  error?: string | null;
  /** Says that the value was checked. */
  success?: string;
  icon?: IconName;
  /** Follows the value inside the frame, such as "a month". */
  after?: ReactNode;
}

export function TextField({
  label,
  value,
  onChange,
  help,
  error,
  success,
  icon,
  after,
  id,
  className = "",
  ...rest
}: TextFieldProps) {
  const ownId = useId();
  const inputId = id ?? ownId;
  const messageId = `${inputId}-message`;
  const hasMessage = Boolean(error || success || help);
  const frameClass = `input ${error ? "bad" : ""} ${rest.disabled ? "off" : ""}`;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={inputId}>{label}</label>
      <span className={frameClass}>
        {icon && <Icon name={icon} />}
        <input
          type="text"
          id={inputId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={hasMessage ? messageId : undefined}
          {...rest}
        />
        {after}
      </span>
      <div id={messageId} aria-live="polite">
        {error && <FieldMessage kind="wrong">{error}</FieldMessage>}
        {!error && success && <FieldMessage kind="right">{success}</FieldMessage>}
        {!error && !success && help && <FieldMessage>{help}</FieldMessage>}
      </div>
    </div>
  );
}
