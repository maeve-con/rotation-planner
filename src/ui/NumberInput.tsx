import { useState, type ChangeEvent, type ComponentProps } from "react";

/**
 * A number box that can be emptied while typing. Without this, an emptied box turns straight back into 0, and the next
 * digits land behind it ("010"). What's typed stays as it is until the box is left, then it shows the real value.
 * Empty counts as 0, or the lowest the field allows.
 */
export function NumberInput({ value, onChange, ...rest }: Omit<ComponentProps<"input">, "type" | "value" | "onChange" | "onBlur"> & { value: number; onChange: (e: ChangeEvent<HTMLInputElement>) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input {...rest} type="number" value={text ?? value} onBlur={() => setText(null)}
      onChange={(e) => {
        setText(e.target.value.replace(/^(-?)0+(?=\d)/, "$1"));
        // Halfway through something like "1.", the browser can't read a number yet.
        if (!e.target.validity.badInput) onChange(e);
      }} />
  );
}
