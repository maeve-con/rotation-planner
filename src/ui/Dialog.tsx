import { Icon } from "./Icon";
import { useEffect, useRef, type ReactNode } from "react";

export function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className={wide ? "wide-dialog" : undefined} aria-label={title} onClose={onClose} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog"><header><h2>{title}</h2><button className="icon" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>{children}</div>
    </dialog>
  );
}
