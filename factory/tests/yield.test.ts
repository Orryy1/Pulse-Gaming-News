// 3 Dec 2026: 69 videos started in three days, 6 published. Two of the causes: a ranking lost whole to one line its
// fact-check blocked, and a written video lost to three crashes of the backup voice.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { mendLongDraft, realignMoments, settleMend } from "../src/longmend.ts";
import { lacksNarrator } from "../src/narratorwait.ts";
import { synthesiseLocal } from "../src/voice/local.ts";
import { FFMPEG } from "../src/lib/bin.ts";
import type { LongformScript } from "../src/editorial/longform.ts";

const none = { kind: "none", primary: "", secondary: "", items: [] };
const moment = (show: string, graphic: object = none) => ({
  show,
  keywords: ["x"],
  graphic,
  emphasis: "",
  person: "",
});

function draft(): LongformScript {
  return {
    theme: "Persona",
    title: "Every Persona",
    criterion: "story",
    intro: { narration: "Ten games. One winner.", on_screen: "Ranked" },
    entries: [
      {
        rank: 2,
        game_title: "Persona 3 Reload",
        year: 2024,
        narration:
          "Number two is Persona 3 Reload. It came out on February 1, 2024, on PS5, PS4, Xbox and PC. That date mattered. You feel every day of it.",
        moments: [
          moment("a"),
          moment("b", {
            kind: "stat",
            primary: "February 1, 2024",
            secondary: "release",
            items: [],
          }),
          moment("c"),
          moment("d"),
        ],
      },
    ],
    outro: { narration: "That is the list. Tell me yours." },
    youtube: { title: "Every Persona Ranked", description: "Ten games." },
  } as unknown as LongformScript;
}
const llm = (edits: Array<{ find: string; replace: string }>) =>
  ({ structured: async () => ({ edits }) }) as unknown as Parameters<
    typeof mendLongDraft
  >[0];

test("a blocked line the next one leans on is reworded in place, and its card goes when the line no longer says it", async () => {
  const d = draft();
  const out = await mendLongDraft(
    llm([
      {
        find: "It came out on February 1, 2024, on PS5, PS4, Xbox and PC.",
        replace: "It reached Steam early in its first year.",
      },
    ]),
    d,
    [
      'Fact-check: "It came out on February 1" - only the Steam date is supported',
    ],
  );
  assert.ok(out);
  assert.match(out.entries[0]!.narration, /reached Steam early/);
  assert.deepEqual(
    out.entries[0]!.moments.map((m) => [m.show, m.graphic.kind]),
    [
      ["a", "none"],
      ["b", "none"],
      ["c", "none"],
      ["d", "none"],
    ],
  );
  assert.match(
    d.entries[0]!.narration,
    /February 1/,
    "the caller's draft is not touched",
  );
});

test("a sentence taken out takes its moment; names and ranks are put back; nothing to apply is undefined", async () => {
  const out = await mendLongDraft(
    llm([{ find: " That date mattered.", replace: "" }]),
    draft(),
    ["x"],
  );
  assert.deepEqual(
    out?.entries[0]!.moments.map((m) => m.show),
    ["a", "b", "d"],
  );
  assert.equal(
    await mendLongDraft(
      llm([{ find: "no such line here", replace: "y" }]),
      draft(),
      ["x"],
    ),
    undefined,
  );
  assert.equal(await mendLongDraft(llm([]), draft(), ["x"]), undefined);
  assert.equal(
    await mendLongDraft(
      llm([{ find: "Number two", replace: "z" }]),
      draft(),
      Array(11).fill("x"),
    ),
    undefined,
  );
  const e = draft();
  e.entries[0]!.game_title = "Persona 4";
  assert.equal(
    settleMend(draft(), e)!.entries[0]!.game_title,
    "Persona 3 Reload",
  );
  const short = draft();
  short.entries[0]!.narration = "Number two is Persona 3 Reload. Good.";
  assert.equal(
    settleMend(draft(), short),
    undefined,
    "an entry never falls under three sentences",
  );
});

test("a reworded sentence that becomes two gets a moment for each, without a borrowed card", () => {
  const m = [
    moment("a"),
    moment("b", {
      kind: "stat",
      primary: "9 million",
      secondary: "",
      items: [],
    }),
  ] as never[];
  const out = realignMoments(
    "One here. It sold 9 million.",
    "One here. It sold well. People liked it.",
    m,
    "G",
  ) as Array<{ show: string; graphic: { kind: string } }>;
  assert.deepEqual(
    out.map((x) => x.graphic.kind),
    ["none", "none", "none"],
  );
  assert.deepEqual(
    out.map((x) => x.show),
    ["a", "b", "G: People liked it."],
  );
});

test("a lost backup voice waits; a paid voice that failed partway does not", () => {
  const el = "elevenlabs: ElevenLabs has 5973 characters left this month";
  assert.equal(
    lacksNarrator(`no narrator available (${el}; local: socket hang up)`),
    true,
  );
  assert.equal(
    lacksNarrator(`no narrator available (${el}; local: read ECONNRESET)`),
    true,
  );
  assert.equal(
    lacksNarrator(
      `no narrator available (${el}; local: local voice HTTP 500: x)`,
    ),
    false,
  );
  assert.equal(
    lacksNarrator(
      "no narrator available (elevenlabs: socket hang up; local: socket hang up)",
    ),
    false,
  );
});

/** A voice server that drops the connection on the calls in `drop` (1-based), as Liam does when its process dies. */
async function voiceServer(mp3: string, drop: (n: number) => boolean) {
  const asked: string[] = [];
  const srv = http.createServer((req, res) => {
    if (req.url === "/health")
      return void res.end(JSON.stringify({ ready: true }));
    if (req.method === "GET") return void res.writeHead(405).end();
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const text = (JSON.parse(body) as { text: string }).text;
      asked.push(text);
      if (drop(asked.length)) return void req.socket.destroy();
      const chars = [...text];
      res.end(
        JSON.stringify({
          audio_base64: mp3,
          alignment: {
            characters: chars,
            character_start_times_seconds: chars.map(
              (_, i) => (i / chars.length) * 0.9,
            ),
            character_end_times_seconds: chars.map(
              (_, i) => ((i + 1) / chars.length) * 0.9,
            ),
          },
        }),
      );
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  return {
    srv,
    asked,
    url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}`,
  };
}

test("a narration goes on from the take it lost, in the same run and in the next, and a whole one is voiced afresh", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yield-"));
  const tone = path.join(dir, "tone.mp3");
  execFileSync(FFMPEG, [
    "-v",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=200:duration=1",
    tone,
  ]);
  const mp3 = (await fs.readFile(tone)).toString("base64");
  const text =
    "One two three four five. Six seven eight nine ten. Eleven twelve thirteen fourteen fifteen.";
  const out = path.join(dir, "voice.mp3");
  const opts = {
    voiceId: "v",
    speakingRate: 1,
    maxWordsPerTake: 5,
    reconnectMs: 5,
  };
  // The second call is dropped once: the same take is asked for again, and the first is not.
  const a = await voiceServer(mp3, (n) => n === 2);
  try {
    const n = await synthesiseLocal(text, out, { ...opts, baseUrl: a.url });
    assert.equal(n.words.length, 15);
    assert.deepEqual(
      a.asked.map((t) => t.split(" ")[0]),
      ["One", "Six", "Six", "Eleven"],
    );
    // Whole, so the takes are gone: voicing again asks for all three.
    await synthesiseLocal(text, out, { ...opts, baseUrl: a.url });
    assert.equal(a.asked.length, 7);
  } finally {
    a.srv.close();
  }
  // Gone for good: it gives up after its reconnects, and the next run needs only what is missing.
  const b = await voiceServer(mp3, (n) => n > 2);
  try {
    await assert.rejects(
      synthesiseLocal(text, out, { ...opts, baseUrl: b.url }),
      /socket hang up|ECONNRESET/,
    );
    // The same take ending a second run is the line's fault, not a wait.
    await assert.rejects(
      synthesiseLocal(text, out, { ...opts, baseUrl: b.url }),
      /dies on take 3 of 3: "Eleven/,
    );
    // Another script's takes are cleared once they are a week old.
    const old = path.join(dir, "takes", "kept_0123456789abcdef.mp3");
    await fs.writeFile(old, "x");
    const when = new Date(Date.now() - 8 * 86_400_000);
    await fs.utimes(old, when, when);
  } finally {
    b.srv.close();
  }
  const c = await voiceServer(mp3, () => false);
  try {
    const n = await synthesiseLocal(text, out, { ...opts, baseUrl: c.url });
    assert.deepEqual(
      c.asked.map((t) => t.split(" ")[0]),
      ["Eleven"],
    );
    assert.deepEqual((await fs.readdir(path.join(dir, "takes"))).filter((f) => f.startsWith("kept")), []);
    assert.equal(n.words.length, 15);
  } finally {
    c.srv.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
