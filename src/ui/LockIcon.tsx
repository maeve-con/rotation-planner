/** Closed and filled: follows the chain. Open, outline only: free to go anywhere. */
export const LockIcon = ({ open }: { open: boolean }) => (
  <svg className="ico" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={open ? "M5.5 7.5V4.8a2.5 2.5 0 0 1 4.9-.7" : "M5.5 7.5V5a2.5 2.5 0 0 1 5 0v2.5"} />
    <rect x="3.5" y="7.5" width="9" height="6" rx="1" fill={open ? "none" : "currentColor"} />
  </svg>
);
