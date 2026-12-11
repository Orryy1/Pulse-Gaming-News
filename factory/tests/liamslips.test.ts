import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { clearTakes, keepTakes, synthesiseLocal, takesToRedo } from "../src/voice/local.ts";
import { FFMPEG } from "../src/lib/bin.ts";
import { tmpDir } from "./helpers.ts";

// 10 Dec 2026: the Zelda ranking (ep_20261210_1449428c), 111 takes of Liam, failed its narration check twice on four or
// five slips, each inside one take, and every retry voiced all 111 takes again and rolled new slips elsewhere.

/** Takes of words 0.33 s apart, each take's 0.35 s tail and 0.18 s gap between them, and their spans. */
function narration(sizes: number[]) {
  const words: Array<{ text: string; start: number; end: number }> = [];
  const takes: Array<{ key: string; first: number; last: number }> = [];
  let t = 0;
  sizes.forEach((n, k) => {
    const first = words.length;
    for (let i = 0; i < n; i++, t += 0.33) words.push({ text: `w${k}_${i}`, start: t, end: t + 0.3 });
    takes.push({ key: `k${k}`, first, last: words.length - 1 });
    t += 0.5; // the last word ends 0.03 s after its step: 0.53 s to the next take
  });
  return { words, takes };
}

test("a slip is voiced again in its own take only", () => {
  const { words, takes } = narration([10, 10, 10, 10, 10]);
  const takeTwoStart = words[10]!.start;
  // An extra word heard just after a take's first word (the "But" before "Density" at 4:05).
  assert.deepEqual(takesToRedo(takes, words, { issues: [{ at: takeTwoStart + 0.13 }], drift: 0 }), [1]);
  // A word missed in the middle of the third take.
  assert.deepEqual(takesToRedo(takes, words, { issues: [{ at: words[25]!.start }], drift: 0 }), [2]);
  // A slip in the silence at the join may be either side's: both takes go.
  assert.deepEqual(takesToRedo(takes, words, { issues: [{ at: words[9]!.end + 0.3 }], drift: 0 }), [0, 1]);
});

test("a check a few takes cannot mend is left to the whole re-voice", () => {
  const { words, takes } = narration([10, 10, 10, 10]);
  assert.equal(takesToRedo(takes, words, { issues: [{ at: 1 }], drift: 0.6 }), undefined, "timings that drift");
  assert.equal(takesToRedo(takes, words, { issues: [{ at: 99 }], drift: 0 }), undefined, "a fault outside every take");
  assert.equal(takesToRedo(takes, words.slice(0, 39), { issues: [{ at: 1 }], drift: 0 }), undefined, "words that do not match the takes");
  assert.equal(
    takesToRedo(takes, words, { issues: [{ at: words[0]!.start }, { at: words[15]!.start }, { at: words[25]!.start }], drift: 0 }),
    undefined,
    "slips in more than half the takes",
  );
  assert.equal(takesToRedo(undefined, words, { issues: [{ at: 1 }], drift: 0 }), undefined, "no takes (ElevenLabs)");
  assert.equal(takesToRedo(takes, words, { issues: [], drift: 0 }), undefined);
});

/** A stand-in for tts_server: 0.25 s of tone per word, with character timings. */
async function fakeVoiceServer(dir: string) {
  const requests: string[] = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/health") return res.writeHead(200).end("{}");
    if (req.method !== "POST") return res.writeHead(405).end();
    let body = "";
    for await (const c of req) body += c;
    const { text } = JSON.parse(body);
    requests.push(text);
    const dur = text.split(/\s+/).length * 0.25;
    const f = path.join(dir, `fake_${requests.length}.mp3`);
    execFileSync(FFMPEG, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=f=220:d=${dur}`, "-ar", "44100", "-ac", "1", f]);
    const chars = [...text];
    const per = dur / chars.length;
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        audio_base64: (await fs.readFile(f)).toString("base64"),
        alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i * per), character_end_times_seconds: chars.map((_, i) => (i + 1) * per) },
      }),
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, close: () => server.close() };
}

test("the local voice keeps a whole narration's takes, and voices again only those not kept", async () => {
  const dir = await tmpDir();
  const srv = await fakeVoiceServer(dir);
  const opts = { baseUrl: srv.url, voiceId: "TX3LPaxmHKxFdv7VOQHJ", speakingRate: 1, maxWordsPerTake: 6, keepTakes: true };
  const text = "Alpha bravo charlie delta echo. Foxtrot golf hotel india juliet. Kilo lima mike november oscar.";
  const out = path.join(dir, "ep", "voice.mp3");
  await fs.mkdir(path.dirname(out), { recursive: true });
  try {
    const n = await synthesiseLocal(text, out, opts);
    assert.equal(srv.requests.length, 3);
    assert.deepEqual(n.takes?.map((t) => [t.first, t.last]), [[0, 4], [5, 9], [10, 14]]);
    assert.equal(n.words.length, 15);
    // The check heard a slip in the second take: the other two are kept.
    await keepTakes(out, [n.takes![0]!.key, n.takes![2]!.key]);
    const again = await synthesiseLocal(text, out, opts);
    assert.deepEqual(srv.requests.slice(3), ["Foxtrot golf hotel india juliet."], "only the second take is voiced again");
    assert.equal(again.words.length, 15);
    assert.deepEqual(again.takes?.map((t) => t.key), n.takes?.map((t) => t.key));
    // Nobody asked to keep anything: the narration is voiced afresh, as before.
    await synthesiseLocal(text, out, opts);
    assert.equal(srv.requests.length, 3 + 1 + 3);
    // Heard and done: its takes go.
    await clearTakes(out);
    const left = async () => (await fs.readdir(path.join(dir, "ep", "takes"))).filter((f) => f.startsWith("kept_") || f.startsWith("takes_"));
    assert.deepEqual(await left(), []);
    // A caller that did not ask (a funnel line, a stream recap) keeps nothing, as before.
    const plain = await synthesiseLocal(text, out, { ...opts, keepTakes: false });
    assert.equal(plain.takes, undefined);
    assert.deepEqual(await left(), []);
  } finally {
    srv.close();
  }
});
