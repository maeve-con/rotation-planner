// Everything that ships with the app.
import drk from "../data/jobs/drk.reborn.json";
import drkGear from "../data/gear/drk.json";
import umad from "../data/fights/umad-placeholder.json";
import dummy from "../data/fights/striking-dummy.json";
import ghost from "../data/fights/ghosting-test.json";
import { FightSchema, GearSetSchema, type JobData } from "./engine/types";

export const JOBS: Record<string, JobData> = { DRK: drk as unknown as JobData };
export const PRESET_FIGHTS = [umad, dummy, ghost].map((f) => FightSchema.parse(f));
export const DEFAULT_GEAR = drkGear.map((g) => GearSetSchema.parse(g));
