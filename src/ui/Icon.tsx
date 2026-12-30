const PATHS = {
  undo: "M6 4 3 7l3 3M3 7h6.5a3.5 3.5 0 0 1 0 7H7",
  redo: "m10 4 3 3-3 3M13 7H6.5a3.5 3.5 0 0 0 0 7H9",
  menu: "M2.5 3.5h11v9h-11zM10 3.5v9",
  copy: "M5.5 5.5h7v7h-7zM3.5 10.5v-7h7",
  close: "m4 4 8 8M12 4l-8 8",
  export: "M8 2.5v7M5 7l3 3 3-3M3 13h10",
  plus: "M8 3v10M3 8h10",
  chevron: "m6 4 4 4-4 4",
  minus: "M3 8h10",
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="ico" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
