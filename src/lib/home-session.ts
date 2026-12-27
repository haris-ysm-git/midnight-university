import { newSeed } from "./shuffle";

/* Which order the home page is in, and which article is centred. Kept so that
   Back from an article returns to the same place; opening or reloading the home
   page starts a new shuffle. */

export type HomeMode = "shuffled" | "number";

export interface HomeSession {
  mode: HomeMode;
  seed: number;
  /** The centred article; null = start of the order. */
  id: string | null;
}

const SESSION_KEY = "midnight_home_session";
const MODE_KEY = "midnight_home_mode";

let current: HomeSession | null = null;

/** True when this tab was opened on, or reloaded at, the home page itself. */
function isFreshVisit(): boolean {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return !!nav && nav.type !== "back_forward" && new URL(nav.name).pathname === "/";
}

export function getHomeSession(): HomeSession {
  if (current) return current;
  let mode: HomeMode = "shuffled";
  try {
    if (localStorage.getItem(MODE_KEY) === "number") mode = "number";
    if (!isFreshVisit()) {
      const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      if (s && (s.mode === "shuffled" || s.mode === "number") && Number.isFinite(s.seed)) {
        return (current = { mode: s.mode, seed: s.seed, id: typeof s.id === "string" ? s.id : null });
      }
    }
  } catch {
    // Storage is optional.
  }
  return (current = { mode, seed: newSeed(), id: null });
}

export function saveHomeSession(session: HomeSession) {
  current = session;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    localStorage.setItem(MODE_KEY, session.mode);
  } catch {
    // Storage is optional.
  }
}
