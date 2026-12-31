import { DEFAULT_SETTINGS, type Settings } from "../src/engine/simulate";

/** The first GCD is pressed at 0:00, so times in tests are easy to read. The app starts it earlier: see pull.test.ts. */
export const FROM_ZERO: Settings = { ...DEFAULT_SETTINGS, pullHitMs: null };
