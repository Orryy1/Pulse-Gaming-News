// Types for windows/ytlibrary-sync.mjs (plain Node on the PC), so the tests can import it.
export interface SyncConfig {
  dir: string;
  maxBytes: number;
  minFreeBytes: number;
  macHost: string;
  cableIp: string;
  macState: string;
  macLibs: string[];
  macMinFreeBytes: number;
  runMs: number;
  pollMs: number;
  mirrorEveryMs: number;
  wantedMaxAgeMs: number;
  ssh: string;
  scp: string;
}
export interface Entry {
  videoId: string;
  file: string;
  bytes: number;
  duration: number;
  height?: number;
  audio?: boolean;
  at?: string;
  fromPc?: string;
  pcAt?: string;
  usedAt?: number;
  [k: string]: unknown;
}
export interface MacCopy {
  dir: string;
  id: string;
  entry: Entry;
  size: number;
  usedAt: number;
}
export interface PcCopy {
  id: string;
  entry: Entry;
  usedAt: number;
}
export interface Ask {
  id: string;
  dir: string;
  ms: number;
  present: boolean;
}
export interface Polled {
  wanted: Ask[];
  free: Record<string, number>;
}
export interface Mac {
  readonly viaCable?: boolean;
  list(): Promise<string>;
  poll(heartbeat: Record<string, unknown>): Promise<string>;
  fetch(
    dir: string,
    file: string,
    toFile: string,
    bytes: number,
  ): Promise<void>;
  put(
    fromFile: string,
    dir: string,
    entry: Entry,
    statLine: string,
  ): Promise<void>;
  removeWanted(id: string): Promise<void>;
  writeMirrored(doc: unknown): Promise<void>;
}
type Log = (line: string) => Promise<void> | void;

export function config(env?: Record<string, string | undefined>): SyncConfig;
export const ID_RE: RegExp;
export function ownFile(id: string, file: unknown): boolean;
export function safeMacPath(p: unknown): boolean;
export function checkEntry(id: string, e: unknown): Entry | undefined;
export function parseListing(text: string, libs: string[]): MacCopy[];
export function parsePoll(text: string): Polled;
export function planMirror(
  macList: MacCopy[],
  pc: Map<string, PcCopy>,
): MacCopy[];
export function roomPlan(
  pcList: PcCopy[],
  need: number,
  usedAt: number,
  freeBytes: number,
  c: Pick<SyncConfig, "maxBytes" | "minFreeBytes">,
): string[] | undefined;
export function mirroredDoc(
  pc: Map<string, PcCopy>,
  now: number,
): {
  updated: string;
  ms: number;
  count: number;
  videos: Record<string, Entry>;
};
export function shellSafe(s: string): boolean;
export function shQuoteArg(s: string): string;
export function readPcLibrary(dir: string): Map<string, PcCopy>;
export function sshMac(c: SyncConfig, logf?: Log): Mac;
export function mirrorPass(
  mac: Mac,
  c: SyncConfig,
  pc: Map<string, PcCopy>,
  logf: Log,
  o?: { now?: () => number; deadline?: number; between?: () => Promise<void> },
): Promise<{ copied: number; bytes: number; left: number; macCount: number }>;
export function wantedPass(
  mac: Mac,
  c: SyncConfig,
  pc: Map<string, PcCopy>,
  polled: Polled,
  logf: Log,
  now?: () => number,
): Promise<number>;
export function runSync(
  mac: Mac,
  c: SyncConfig,
  logf: Log,
  o?: { once?: boolean; touch?: () => void },
): Promise<number>;
export function main(
  argv?: string[],
  env?: Record<string, string | undefined>,
): Promise<number>;
