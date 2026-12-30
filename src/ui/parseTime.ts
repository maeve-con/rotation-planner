/** Accepts 1:30, 90 or 90.5. */
export function parseTime(text: string): number | null {
  const m = /^\s*(?:(\d{1,3}):)?(\d{1,4}(?:\.\d+)?)\s*$/.exec(text);
  return m ? Math.round((+(m[1] ?? 0) * 60 + +m[2]!) * 1000) : null;
}
