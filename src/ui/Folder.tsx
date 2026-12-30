import { useState, type ReactNode } from "react";
import { Icon } from "./Icon";

const KEY = "rotation-planner:folders";
const saved = (): Record<string, boolean> => {
  try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}"); return v && typeof v === "object" ? (v as Record<string, boolean>) : {}; } catch { return {}; }
};

/** A folder in the side menu. Remembers whether it was open. `id` must be unique. */
export function Folder({ id, name, count, startOpen = true, holdsOpenItem = false, children }: { id: string; name: string; count: number; startOpen?: boolean; holdsOpenItem?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(() => saved()[id] ?? startOpen);
  const toggle = () => {
    setOpen(!open);
    try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), [id]: !open })); } catch { /* only a convenience */ }
  };
  return (
    <li className={open ? "folder open" : "folder"}>
      <button className={!open && holdsOpenItem ? "folder-name on" : "folder-name"} aria-expanded={open} onClick={toggle}><Icon name="chevron" /><span>{name}</span><small>{count}</small></button>
      {open && children}
    </li>
  );
}
