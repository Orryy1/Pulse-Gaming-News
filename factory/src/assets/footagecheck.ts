// LONG_FOOTAGE_PRECHECK (11 Dec 2026): how much moving footage a long video can really get, measured before anything
// is written past the plan or voiced. Three long videos died at the render in two days on the empty slate (Cyberpunk,
// Final Fantasy, "12 Top-Down Zelda Games, Ranked" at 27%, 23% and 32% slate) after hours spent on the local narrator:
// YouTube fetching is scarce for good (the Mac uses only the signed-in lane and the whole-video library), and older
// and Nintendo games have no Steam footage, so a topic was picked, written and voiced that no gather could picture.
//
// The projection asks only what can be had now without a YouTube request: the game's Steam page's trailers (or the
// platform stores' when it has none), whole local copies of its playthroughs and game movies (scene index proxies and
// the YouTube library, the PC's mirror included), the owner's own recordings and its archive.org longplays
// (src/assets/archivelongplay.ts). Each source counts what the gather would really keep of it (a trailer gives about
// 40 usable seconds, the publisher's allowance caps a chapter's trailers, a longplay gives what its windows hold),
// shared between the chapters of one game, against each chapter's narrated seconds.
//
// projectFootage is pure and tested; probeSupply runs the lookups through injected calls. Settings:
// LONG_FOOTAGE_PRECHECK (default on), LONG_MOVING_MIN (the share the projection must reach), LONG_FOOTAGE_BARE_MAX
// (the share of entries allowed to have nothing moving, default 0.25), LONG_FOOTAGE_SKIP_DAYS (how long a topic that
// failed it stays off the long ranking's list, default 14).

import { canonicalGame } from "../sceneindex/gamenames.ts";

/** Usable seconds the gather keeps from one store or Steam trailer (text cards, logos and repeats cut). */
export const TRAILER_USABLE_SECONDS = 40;
/** Share of a whole local playthrough or game movie the gather can use for one game's lines. */
export const SCENE_YIELD = 0.3;
/** Share of the owner's recordings that ends up on screen. */
export const OWN_YIELD = 0.5;
/** Share of a longplay's windows that passes the clip checks and the line match. */
export const ARCHIVE_WINDOW_YIELD = 0.5;
/** Below this share of its own narration on moving footage an entry counts as bare. */
export const BARE_SHARE = 0.1;
/** Narrated seconds of a ranking entry before its words exist (12 entries in a 20-minute video). */
export const DEFAULT_ENTRY_SECONDS = 100;

export interface EntrySupply {
  /** The entry's game (chapters of one game share its footage). */
  game: string;
  /** Its release year: a remake of the same name is another pool of footage. */
  year?: number;
  /** Narrated seconds the entry needs pictures for. */
  seconds: number;
  /** Trailers on the matched Steam page (undefined: no page for this game). */
  steamMovies?: number;
  /** Trailers the platform stores list for it (asked only without a Steam page). */
  storeVideos?: number;
  /** The publisher's allowance of trailer footage per chapter (PUBLISHER_FOOTAGE_SECONDS). */
  trailerCapSeconds: number;
  /** Seconds of whole local copies of the game's playthroughs and movies. */
  sceneSeconds?: number;
  /** Seconds of the owner's own recordings of it. */
  ownSeconds?: number;
  /** Seconds of its matched archive.org longplays. */
  archiveSeconds?: number;
  /** The lookups that failed (an outage, a refusal): their footage is not known, so it was not counted. */
  unknown?: string[];
}

export interface ProjectOptions {
  /** The moving share the video must reach (LONG_MOVING_MIN). */
  min: number;
  /** The share of entries that may be bare (LONG_FOOTAGE_BARE_MAX). */
  bareMax: number;
  /** One chapter's longplay windows: how many and how long (the gather's own numbers). */
  archiveWindows?: number;
  archiveWindowSeconds?: number;
}

export interface EntryProjection {
  game: string;
  seconds: number;
  /** Seconds of moving footage the entry can be given. */
  moving: number;
  share: number;
  /** Seconds from each source. */
  from: { trailers: number; scene: number; own: number; archive: number };
  bare: boolean;
  /** The lookups that failed for this entry. */
  unknown?: string[];
}

export interface Projection {
  /** The projected moving share of the whole video's entries. */
  share: number;
  entries: EntryProjection[];
  bare: number;
  pass: boolean;
  /** Why it fails, in plain words (empty when it passes). */
  reasons: string[];
  /** Entries a lookup failed for. */
  unknown: number;
  /**
   * It fails, but a lookup failed: the footage is not known, so the video is never dropped on it (a check that cannot
   * run never stops a video; the render's own gates still stand).
   */
  inconclusive: boolean;
}

/**
 * The moving share a long video can reach with the footage there is now (pure). Each game's footage is a pool its
 * chapters draw on in order, trailers capped per chapter by the publisher's allowance and longplays by one gather's
 * windows; an entry never counts more footage than its narration.
 */
export function projectFootage(entries: EntrySupply[], o: ProjectOptions): Projection {
  const windowCap = (o.archiveWindows ?? 4) * (o.archiveWindowSeconds ?? 150) * ARCHIVE_WINDOW_YIELD;
  const pools = new Map<string, { trailers: number; scene: number; own: number; archive: number }>();
  const poolKey = (e: EntrySupply) => `${canonicalGame(e.game) || e.game.toLowerCase()}|${e.year ?? ""}`;
  for (const e of entries) {
    const k = poolKey(e);
    if (pools.has(k)) continue;
    const movies = e.steamMovies ?? e.storeVideos ?? 0;
    pools.set(k, {
      trailers: Math.max(0, movies) * TRAILER_USABLE_SECONDS,
      scene: Math.max(0, e.sceneSeconds ?? 0) * SCENE_YIELD,
      own: Math.max(0, e.ownSeconds ?? 0) * OWN_YIELD,
      // A longplay's every window is new footage, so its pool is the whole playthrough's usable share.
      archive: Math.max(0, e.archiveSeconds ?? 0) * ARCHIVE_WINDOW_YIELD,
    });
  }
  const out: EntryProjection[] = [];
  for (const e of entries) {
    const pool = pools.get(poolKey(e))!;
    let left = Math.max(0, e.seconds);
    const take = (have: number, cap = Infinity) => {
      const got = Math.max(0, Math.min(left, have, cap));
      left -= got;
      return got;
    };
    // The owner's play first, then whole local copies, then trailers, then longplays: the gather's own order.
    const own = take(pool.own);
    pool.own -= own;
    const scene = take(pool.scene);
    pool.scene -= scene;
    const trailers = take(pool.trailers, Math.max(0, e.trailerCapSeconds));
    pool.trailers -= trailers;
    const archive = take(pool.archive, windowCap);
    pool.archive -= archive;
    const moving = own + scene + trailers + archive;
    const share = e.seconds > 0 ? moving / e.seconds : 1;
    out.push({
      game: e.game,
      seconds: Math.round(e.seconds),
      moving: Math.round(moving),
      share: Math.round(share * 1000) / 1000,
      from: { trailers: Math.round(trailers), scene: Math.round(scene), own: Math.round(own), archive: Math.round(archive) },
      bare: share < BARE_SHARE,
      ...(e.unknown?.length ? { unknown: e.unknown } : {}),
    });
  }
  const need = entries.reduce((n, e) => n + Math.max(0, e.seconds), 0);
  const have = out.reduce((n, e) => n + Math.min(e.moving, e.seconds), 0);
  const share = need > 0 ? Math.min(1, have / need) : 0;
  const bare = out.filter((e) => e.bare).length;
  const reasons: string[] = [];
  if (!entries.length) reasons.push("no entries to picture");
  if (share < o.min)
    reasons.push(`about ${Math.round(share * 100)}% of the entries' narration could be moving footage (at least ${Math.round(o.min * 100)}% is needed)`);
  if (entries.length && bare / entries.length > o.bareMax)
    reasons.push(`${bare} of ${entries.length} entries have no moving footage to be had (at most ${Math.round(o.bareMax * 100)}% may)`);
  const unknown = out.filter((e) => e.unknown?.length).length;
  const pass = reasons.length === 0;
  return { share: Math.round(share * 1000) / 1000, entries: out, bare, pass, reasons, unknown, inconclusive: !pass && unknown > 0 };
}

/** The per-entry counts in one line each, for the log and the owner's note (pure). */
export function projectionLines(p: Projection): string[] {
  return p.entries.map((e) => {
    const src = Object.entries(e.from)
      .filter(([, s]) => s > 0)
      .map(([k, s]) => `${k} ${s}s`)
      .join(", ");
    return `${e.game}: ${e.moving}s of ${e.seconds}s${src ? ` (${src})` : " (nothing moving)"}${e.unknown?.length ? ` [lookup failed: ${e.unknown.join(", ")}]` : ""}`;
  });
}

// ---------------------------------------------------------------------------------------------------------
// The lookups, injected.

export interface SupplyEntry {
  game_title: string;
  year?: number;
  platforms?: string;
  steam_search_term?: string;
  /** Narrated seconds (from its words); absent before the entry is written. */
  seconds?: number;
}

export interface SupplyDeps {
  /** Trailers on the game's matched Steam page, its publisher allowance per chapter; undefined without a page. */
  steam(e: SupplyEntry): Promise<{ movies: number; capSeconds: number } | undefined>;
  /** Trailers the platform stores list for a game without a Steam page (none when off). */
  store?(e: SupplyEntry): Promise<number>;
  /** Seconds of whole local copies of the game's playthroughs and movies. */
  scene?(game: string): Promise<number>;
  /** Seconds of the owner's own recordings of it. */
  own?(game: string): Promise<number>;
  /** Seconds of its matched archive.org longplays (none when off). */
  archive?(e: SupplyEntry): Promise<number>;
  /** The allowance per chapter when there is no Steam page (the default publisher's). */
  defaultCapSeconds: number;
}

/**
 * Every entry's supply, one lookup failure never failing the rest: it counts as nothing and is named in `unknown`, so
 * the projection can tell "none there" from "could not ask". The stores' answers are left out of that (a store that
 * refuses, as Xbox's does, would make every check inconclusive); they count as nothing when they fail. Every lookup is
 * made once per game and year (a documentary's nine chapters of one game ask Steam, the stores and archive.org once).
 */
export async function probeSupply(entries: SupplyEntry[], d: SupplyDeps): Promise<EntrySupply[]> {
  const out: EntrySupply[] = [];
  type GameSupply = {
    steam?: { movies: number; capSeconds: number };
    store?: number;
    scene: number;
    own: number;
    archive: number;
    unknown: string[];
  };
  const perGame = new Map<string, Promise<GameSupply>>();
  for (const e of entries) {
    // Per game and release: a remake of the same name (Resident Evil 2 of 1998 and of 2019) is asked about on its own.
    const k = `${canonicalGame(e.game_title) || e.game_title.toLowerCase()}|${e.year ?? ""}|${(e.steam_search_term ?? "").toLowerCase()}`;
    if (!perGame.has(k))
      perGame.set(
        k,
        (async () => {
          const unknown: string[] = [];
          const failed = (what: string) => () => (unknown.push(what), undefined);
          const steam = await d.steam(e).catch(failed("steam"));
          const store = steam ? undefined : await (d.store?.(e) ?? Promise.resolve(0)).catch(() => 0);
          const scene = await (d.scene?.(e.game_title) ?? Promise.resolve(0)).catch(() => (unknown.push("scene"), 0));
          const own = await (d.own?.(e.game_title) ?? Promise.resolve(0)).catch(() => (unknown.push("own"), 0));
          const archive = (await (d.archive?.(e) ?? Promise.resolve(0)).catch(failed("archive"))) ?? 0;
          return { ...(steam ? { steam } : {}), ...(store ? { store } : {}), scene, own, archive, unknown };
        })(),
      );
    const { steam, store, scene, own, archive, unknown } = await perGame.get(k)!;
    out.push({
      game: e.game_title,
      ...(e.year ? { year: e.year } : {}),
      seconds: e.seconds && e.seconds > 0 ? e.seconds : DEFAULT_ENTRY_SECONDS,
      ...(steam ? { steamMovies: steam.movies } : {}),
      ...(store ? { storeVideos: store } : {}),
      trailerCapSeconds: steam?.capSeconds ?? d.defaultCapSeconds,
      sceneSeconds: scene,
      ownSeconds: own,
      archiveSeconds: archive,
      ...(unknown.length ? { unknown: [...unknown] } : {}),
    });
  }
  return out;
}
