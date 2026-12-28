import { createStore } from "../../lib/store";
import { DEFAULT_GOAL } from "./focusStats";

/** Explicit opt-in independent of Screen Time/Day timeline; included in existing backups. */
export const focusTracking = createStore(false, { persist: "focus-tracking" });
export const focusGoal = createStore(DEFAULT_GOAL, { persist: "focus-daily-goal" });
