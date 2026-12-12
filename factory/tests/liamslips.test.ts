import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { clearTakes, decodedSeconds, guessedEnd, keepTakes, synthesiseLocal, takeCut, takeParts, takesToRedo } from "../src/voice/local.ts";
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

// 11 Dec 2026: the Ace Combat ranking. The aligner could not place "YF-22." or "21 missions." at a take's end, so the cut
// at its guess took them off: "YF-20" and "20" heard in every take and every redo, the audio loud right up to the cut.
test("a take is cut where its speech ends, not where the aligner guessed its last word", () => {
  // The aligner's end was right: quiet starts there, and the cut is where it always was.
  assert.equal(takeCut(2, 3, [[2, 3]]), 2.35);
  // Its guess was early: the take runs on to the quiet after it.
  assert.equal(takeCut(2, 4, [[0.5, 0.9], [3.1, 4]]), 3.1 + 0.35);
  // Speech to the very end of the file: all of it.
  assert.equal(takeCut(2, 3, []), 3);
  // Talk after a pause is not the script: cut at the pause.
  assert.equal(takeCut(2, 6, [[2.1, 2.9]]), 2.1 + 0.35);
  // No quiet and a long run past the last word: cut where it always was, at most MAX_OVERRUN on.
  assert.equal(takeCut(2, 9, []), 2.35);
  assert.equal(takeCut(2, 9, [[7, 9]]), 2 + 2.5 + 0.35);
  // A guessed end inside the breath before "21 missions.": the pause is not the end of the take.
  assert.equal(takeCut(2, 4, [[1.8, 2.3], [3.2, 4]]), 2.35);
  assert.equal(takeCut(2, 4, [[1.8, 2.3], [3.2, 4]], true), 3.2 + 0.35);
});

test("a last word the aligner could not find is known by its guessed timing", () => {
  const al = (text: string, times: Array<[number, number]>) => ({
    characters: [...text],
    character_start_times_seconds: times.map((t) => t[0]),
    character_end_times_seconds: times.map((t) => t[1]),
  });
  // "jets YF-22.": "YF" and "22" not found, 0.05 s a character from the word before.
  const guess: Array<[number, number]> = [[0, 0.1], [0.1, 0.2], [0.2, 0.31], [0.31, 0.4], [0.4, 0.4], [0.4, 0.45], [0.45, 0.5], [0.5, 0.5], [0.5, 0.55], [0.55, 0.6], [0.6, 0.6]];
  assert.equal(guessedEnd(al("jets YF-22.", guess)), true);
  const found: Array<[number, number]> = guess.map(([a, b], i) => (i >= 5 && i !== 7 && i !== 10 ? [a, b + 0.03 * i] : [a, b]));
  assert.equal(guessedEnd(al("jets YF-22.", found)), false);
});

test("a take that slipped twice is said in parts: its sentences, or else its clauses", () => {
  assert.deepEqual(takeParts("It landed on PS1. You get 24 jets across 21 missions."), ["It landed on PS1.", "You get 24 jets across 21 missions."]);
  assert.deepEqual(takeParts("The planes look futuristic too, and IGN's first look showed jets like the YF-22."), [
    "The planes look futuristic too,",
    "and IGN's first look showed jets like the YF-22.",
  ]);
  assert.equal(takeParts("A single short line."), undefined);
  // A sentence under three words rides with its neighbour.
  assert.deepEqual(takeParts("Yes. It landed on PS1. Then Dr. Mario came along later."), ["Yes. It landed on PS1.", "Then Dr. Mario came along later."]);
  assert.equal(takeParts("Short, then a line."), undefined, "never a part under three words");
});

/** A stand-in for tts_server whose aligner places the last word well before it is said: tone for the words, then quiet. */
async function lateEndingServer(dir: string) {
  const requests: string[] = [];
  const server = http.createServer(async (req, res) => {
    if (req.url === "/health") return res.writeHead(200).end("{}");
    if (req.method !== "POST") return res.writeHead(405).end();
    let body = "";
    for await (const c of req) body += c;
    const { text } = JSON.parse(body);
    requests.push(text);
    const dur = text.split(/\s+/).length * 0.3;
    const f = path.join(dir, `late_${requests.length}.mp3`);
    execFileSync(FFMPEG, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", `sine=f=220:d=${dur},apad=pad_dur=0.6`, "-ar", "44100", "-ac", "1", f]);
    const chars = [...text];
    const per = dur / 2 / chars.length; // the aligner's guess: everything said in the first half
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

test("the local voice keeps a take's ending the aligner placed too early, and says a twice-slipped take in parts", async () => {
  const dir = await tmpDir();
  const srv = await lateEndingServer(dir);
  const opts = { baseUrl: srv.url, voiceId: "TX3LPaxmHKxFdv7VOQHJ", speakingRate: 1, maxWordsPerTake: 10, keepTakes: true };
  const text = "Alpha bravo charlie delta echo. Foxtrot golf hotel india juliet.";
  const out = path.join(dir, "ep", "voice.mp3");
  await fs.mkdir(path.dirname(out), { recursive: true });
  try {
    const n = await synthesiseLocal(text, out, opts);
    assert.equal(srv.requests.length, 1);
    // Ten words of tone, 3 s: the aligner said 1.5 s. The take keeps all 3 s and its short tail, not 1.85 s.
    const whole = await decodedSeconds(out);
    assert.ok(whole > 3.2 && whole < 3.6, `kept ${whole} s`);
    // The check heard a slip in it twice running: the next voicing says it sentence by sentence.
    await keepTakes(out, [], [n.takes![0]!.key]);
    const again = await synthesiseLocal(text, out, opts);
    assert.deepEqual(srv.requests.slice(1), ["Alpha bravo charlie delta echo.", "Foxtrot golf hotel india juliet."]);
    assert.deepEqual(again.words.map((w) => w.text), n.words.map((w) => w.text), "the same words in the same order");
    assert.deepEqual(again.takes?.map((t) => t.key), n.takes?.map((t) => t.key));
    assert.ok(again.words[5]!.start > 1.5 + 0.18, "the second part's words come after the first part and the gap");
    // The mark is used once: the voicing after that rolls it whole again.
    await keepTakes(out, []);
    await synthesiseLocal(text, out, opts);
    assert.deepEqual(srv.requests.slice(3), [text]);
    await clearTakes(out);
  } finally {
    srv.close();
  }
});
