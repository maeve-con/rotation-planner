import { Icon } from "./Icon";
import { Select } from "./Select";

/** Pixels per second at 100%. */
const BASE = 36;
const STEPS = [10, 15, 25, 35, 50, 75, 100, 125, 150, 200];
export const MIN_ZOOM = (BASE * STEPS[0]!) / 100, MAX_ZOOM = (BASE * STEPS.at(-1)!) / 100;

/** Minus, a list of sizes, plus. Ctrl and the mouse wheel can land between sizes. */
export function ZoomControl({ zoom, onZoom }: { zoom: number; onZoom: (z: number) => void }) {
  const pct = Math.round((zoom / BASE) * 100);
  const set = (p: number) => onZoom((BASE * p) / 100);
  const smaller = STEPS.findLast((s) => s < pct), larger = STEPS.find((s) => s > pct);
  return (
    <span className="zoom" role="group" aria-label="Zoom">
      <button aria-label="Zoom out" title="Zoom out (Ctrl+wheel)" disabled={smaller === undefined} onClick={() => set(smaller!)}><Icon name="minus" /></button>
      <Select label="Zoom level" value={String(pct)} onChange={(v) => set(+v)} options={[...new Set([...STEPS, pct])].sort((a, b) => a - b).map((s) => ({ value: String(s), label: `${s}%` }))} />
      <button aria-label="Zoom in" title="Zoom in (Ctrl+wheel)" disabled={larger === undefined} onClick={() => set(larger!)}><Icon name="plus" /></button>
    </span>
  );
}
