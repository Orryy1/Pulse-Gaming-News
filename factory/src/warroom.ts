// Event War Room Mode (tentpole first-mover accelerator).
// For major gaming events (GTA VI trailers/launches, The Game Awards, Nintendo Direct,
// PlayStation State of Play, Xbox Showcase, Steam Next Fest): suspends filler lanes and
// experiments, reserves 100% of LLM/GPU capacity for 15-minute first-mover Shorts, and
// schedules a 12-minute synthesis long-form video 4 hours into the event.

export interface WarRoomConfig {
  enabled: boolean;
  eventName: string;
  /** Focus games/franchises prioritised above all routine slots. */
  games: string[];
  /** Auto-expiry ISO timestamp so War Room can never get stuck on after an event. */
  untilIso?: string;
  /** Optional ISO start time of the showcase for scheduling the +4h synthesis long video. */
  startedAtIso?: string;
}

export interface WarRoomPolicy {
  active: boolean;
  expired: boolean;
  eventName: string;
  games: string[];
  untilIso: string | null;
  /** Suspended routine lanes while War Room holds priority. */
  suspendedLanes: string[];
  /** Raised daily breaking allowance during tentpoles. */
  breakingPerDay: number;
  /** Compressed upload gap (minutes) for rapid first-mover reactions. */
  minUploadGapMinutes: number;
  /** Suspends all split-arm experiments to keep 100% LLM/GPU budget on tentpole coverage. */
  pauseExperiments: boolean;
  /** Planned ISO timestamp for the 12-minute "Everything Revealed" long-form synthesis. */
  synthesisSlotAt: string | null;
}

const DEFAULT_SUSPENDED = ["deals", "evergreen", "spare", "retro"];

/** Parses WAR_ROOM* environment variables into a typed WarRoomConfig (pure). */
export function parseWarRoomEnv(
  env: Record<string, string | undefined>,
): WarRoomConfig {
  const enabled = (env.WAR_ROOM ?? "").trim().toLowerCase() === "true";
  const eventName = (env.WAR_ROOM_EVENT ?? "Gaming Tentpole").trim();
  const games = (env.WAR_ROOM_GAMES ?? "")
    .split(/[;|,]/)
    .map((g) => g.trim())
    .filter(Boolean);
  const untilIso = (env.WAR_ROOM_UNTIL ?? "").trim() || undefined;
  const startedAtIso = (env.WAR_ROOM_START ?? "").trim() || undefined;
  return { enabled, eventName, games, untilIso, startedAtIso };
}

/**
 * Computes the active War Room operational policy at `now` (pure).
 * Auto-deactivates cleanly once `untilIso` passes.
 */
export function evaluateWarRoom(
  cfg: WarRoomConfig,
  now: Date = new Date(),
): WarRoomPolicy {
  const untilMs = cfg.untilIso ? Date.parse(cfg.untilIso) : NaN;
  const expired = cfg.enabled && Number.isFinite(untilMs) && now.getTime() >= untilMs;
  const active = cfg.enabled && !expired;

  if (!active) {
    return {
      active: false,
      expired,
      eventName: cfg.eventName,
      games: cfg.games,
      untilIso: Number.isFinite(untilMs) ? new Date(untilMs).toISOString() : null,
      suspendedLanes: [],
      breakingPerDay: 1,
      minUploadGapMinutes: 60,
      pauseExperiments: false,
      synthesisSlotAt: null,
    };
  }

  const startMs = cfg.startedAtIso ? Date.parse(cfg.startedAtIso) : now.getTime();
  const synthesisMs = (Number.isFinite(startMs) ? startMs : now.getTime()) + 4 * 3_600_000;

  return {
    active: true,
    expired: false,
    eventName: cfg.eventName,
    games: cfg.games,
    untilIso: Number.isFinite(untilMs) ? new Date(untilMs).toISOString() : null,
    suspendedLanes: DEFAULT_SUSPENDED,
    breakingPerDay: 6,
    minUploadGapMinutes: 20,
    pauseExperiments: true,
    synthesisSlotAt: new Date(synthesisMs).toISOString(),
  };
}

/** True when a story headline/game matches an active War Room focus title (pure). */
export function matchesWarRoomTopic(
  policy: WarRoomPolicy,
  text: string,
): boolean {
  if (!policy.active) return false;
  if (policy.games.length === 0) return true;
  const hay = text.toLowerCase();
  return policy.games.some((g) => hay.includes(g.toLowerCase()));
}

/** Mutable in-process override controlled via POST /admin/war-room (auto-expires via untilIso). */
let runtimeOverride: WarRoomConfig | undefined;

export function setWarRoomOverride(cfg: WarRoomConfig | undefined): void {
  runtimeOverride = cfg;
}

export function currentWarRoomPolicy(
  env: Record<string, string | undefined> = process.env,
  now: Date = new Date(),
): WarRoomPolicy {
  return evaluateWarRoom(runtimeOverride ?? parseWarRoomEnv(env), now);
}
