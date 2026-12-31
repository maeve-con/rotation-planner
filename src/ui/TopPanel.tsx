import { useEffect, useRef, useState, type ReactNode } from "react";

/** A button that opens a small panel under it, so the timeline stays in view while you change things. */
export function TopPanel({ name, value, title, on, children }: { name: string; value: ReactNode; title: string; on: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current!.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div className="top-panel" ref={box} onKeyDown={(e) => { if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); button.current!.focus(); } }}>
      <button ref={button} className={open || on ? "on" : ""} aria-expanded={open} title={title} onClick={() => setOpen(!open)}><small>{name}</small><span className="roomy">{value}</span></button>
      {open && <section className="panel" aria-label={name}>{children}</section>}
    </div>
  );
}
