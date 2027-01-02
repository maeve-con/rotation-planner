// Newer versions of the app. Rust does the looking and installing (src-tauri/src/update.rs).
import { getVersion } from "@tauri-apps/api/app";
import { invoke, isTauri } from "@tauri-apps/api/core";

export interface Update { version: string; notes: string }
export const appVersion = async () => (isTauri() ? getVersion() : null);
/** null: this is the newest one, or the app runs from the project. */
export const findUpdate = async (): Promise<Update | null> => (isTauri() ? invoke<Update | null>("update_check") : null);
export const installUpdate = () => invoke<void>("update_install");
