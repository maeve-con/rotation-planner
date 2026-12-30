// Folders are only for tidiness: icons are found by number.
// Only images that have been downloaded are listed, so missing ones fall back to initials.
const files = import.meta.glob<string>("../assets/icons/**/*.png", { eager: true, query: "?url", import: "default" });
const byId = new Map(Object.entries(files).map(([path, url]) => [Number(/(\d+)\.png$/.exec(path)?.[1]), url]));
export const iconFor = (a: { iconId?: number | null }): string | null => byId.get(a.iconId ?? -1) ?? null;
