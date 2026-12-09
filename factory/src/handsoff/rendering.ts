// Whether the Mac is rendering, from its process list. Its own module, free of config.ts, so the merge gate can use
// it without loading the live .env (5 Dec 2026: importing it through pulsewatch.ts leaked the PC's settings into
// every test the gate ran).

const LIVE_STREAM_FFMPEG =
  /liveclips[\\/]buffer|rtmps:\/\/a\.rtmps\.youtube\.com\/live2|ttvnw\.net|stream-relay/i;

/** True while the Mac renders: remotion, headless Chrome, or a non-livestream ffmpeg job (pure over the probe's process list). */
export function rendering(procs: readonly string[]): boolean {
  return procs.some(
    (p) =>
      /remotion|chrome-headless-shell/i.test(p) ||
      (/ffmpeg/i.test(p) && !LIVE_STREAM_FFMPEG.test(p)),
  );
}
