import { DEFAULT_SETTINGS as APP, type Settings } from "../src/engine/simulate";

/** 100ms ping, so the times in the tests stay round whatever the app's own default is. */
export const DEFAULT_SETTINGS: Settings = { ...APP, extraLockMs: 100 };

/** The first GCD is pressed at 0:00, so times in tests are easy to read. The app starts it earlier: see pull.test.ts. */
export const FROM_ZERO: Settings = { ...DEFAULT_SETTINGS, pullHitMs: null };
