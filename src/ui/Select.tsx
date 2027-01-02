import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ContextMenu } from "./ContextMenu";
import { Icon } from "./Icon";

/**
 * A drop-down list, drawn by the page. The browser's own <select> opens a separate system window, and that is the likely cause of a freeze in the
 * desktop app on Windows. So don't use that one.
 */
export function Select({ value, options, onChange, label }: { value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; /** Only if it isn't inside a <label>. */ label?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number; width: number } | null>(null);
  const open = () => { const box = button.current!.getBoundingClientRect(); setAt({ x: box.left, y: box.bottom + 2, width: box.width }); };
  const now = options.find((o) => o.value === value)?.label ?? "";
  return (
    <>
      <button ref={button} type="button" className="select" aria-label={label} aria-description={now} aria-haspopup="menu" aria-expanded={!!at}
        onClick={() => (at ? setAt(null) : open())} onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(); } }}>
        <span>{now}</span><Icon name="chevron" />
      </button>
      {/* Outside the label, which would pass clicks on. Inside the dialog, which covers everything else. */}
      {at && createPortal(
        <ContextMenu x={at.x} y={at.y} minWidth={at.width} opener={button.current} onClose={() => { setAt(null); button.current?.focus(); }}
          items={options.map((o) => ({ label: o.label, on: o.value === value, run: () => { if (o.value !== value) onChange(o.value); } }))} />,
        button.current!.closest("dialog") ?? document.body,
      )}
    </>
  );
}
