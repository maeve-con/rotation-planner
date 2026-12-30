import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

export interface MenuItem { label: ReactNode; keys?: string; disabled?: boolean; run: () => void }

/** The right-click menu. Closes on a choice, a click elsewhere, or Esc. */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!, box = el.getBoundingClientRect();
    el.style.left = `${Math.max(4, Math.min(x, innerWidth - box.width - 4))}px`;
    el.style.top = `${Math.max(4, Math.min(y, innerHeight - box.height - 4))}px`;
    (el.querySelector<HTMLButtonElement>("button:not(:disabled)") ?? el).focus();
  }, [x, y]);
  useEffect(() => {
    const away = (e: Event) => { if (!ref.current!.contains(e.target as Node)) onClose(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("wheel", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("wheel", away); };
  }, [onClose]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); onClose(); }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const all = [...ref.current!.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (all.length) all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]!.focus();
  };
  return (
    <div className="context-menu" role="menu" tabIndex={-1} ref={ref} onKeyDown={onKeyDown} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) => <button key={i} role="menuitem" disabled={it.disabled} onClick={() => { onClose(); it.run(); }}><span>{it.label}</span>{it.keys && <kbd>{it.keys}</kbd>}</button>)}
    </div>
  );
}
