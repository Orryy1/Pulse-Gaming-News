// SHORT_PIP (owner, 9 Dec 2026, on the Samsung TV Short: "That latest version surely should be showing Samsung TVs,
// Samsung logos and stuff when it's mentioned"): picture-in-picture groups in Shorts, TVs, makers and services in the
// dictionary, the face check and the gather that only fetches the kinds it has not looked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { FFMPEG } from "../src/lib/bin.ts";
import {
  PIP_ENTITIES,
  classOfDescription,
  findPip,
  pipEntitiesSaid,
  seekStill,
} from "../src/assets/pip.ts";
import { mentionsOnWords, type MentionAsset } from "../src/assets/mentions.ts";
import {
  FRAMED_PANEL,
  boxInFrame,
  pipFaceAnchors,
  sampleFrames,
} from "../src/assets/pipfaces.ts";
import {
  PIP_MIN_FRAMES,
  SHORT_PIP_MAX_SCALE,
  boxesOverlap,
  pipAnchor,
  shortPipRect,
  shortPipScale,
  type MentionInset,
  type MentionSlot,
} from "../src/render/mentions.ts";
import {
  arbitrate,
  yieldingSpans,
  overlaySpans,
  settleMentions,
  shelfStepsBack,
  shortLayout,
  type Span,
} from "../src/render/cleanframe.ts";
import { SHELF_TOP } from "../src/render/layout.ts";
import { buildSegments, type SegmentInput } from "../src/render/timeline.ts";
import {
  mentionKinds,
  mentionPlacement,
  mentionsMissing,
  mergeMentions,
} from "../src/pipeline.ts";
import { loadConfig } from "../src/config.ts";
import { tmpDir } from "./helpers.ts";

const run = promisify(execFile);

/** The Samsung Short's own voice timings (ep_20261209_7b612578), first two lines. */
const SAMSUNG = [
  ["Can", 0],
  ["you", 0.22],
  ["play", 0.4],
  ["GTA", 0.65],
  ["6", 1.16],
  ["without", 1.53],
  ["buying", 2.04],
  ["a", 2.29],
  ["console?", 2.4],
  ["Xbox", 3.11],
  ["Cloud", 3.55],
  ["Gaming", 3.84],
  ["now", 4.31],
  ["streams", 4.49],
  ["GTA", 4.93],
  ["6", 5.51],
  ["to", 5.69],
  ["Samsung", 5.87],
  ["TVs", 6.31],
  ["from", 6.85],
  ["twenty", 7.11],
  ["twenty-one", 7.33],
  ["onward,", 7.91],
  ["and", 8.6],
  ["your", 8.71],
  ["Xbox", 8.85],
  ["copy", 9.22],
  ["works", 9.51],
  ["there.", 9.91],
  ["The", 10.49],
  ["catch", 10.6],
  ["is", 11.11],
  ["time.", 11.47],
  ["Game", 12.2],
  ["Pass", 12.49],
  ["covers", 12.85],
  ["monthly", 13.07],
  ["cloud", 13.58],
  ["hours,", 13.91],
  ["then", 14.42],
  ["you", 14.6],
  ["buy", 14.75],
  ["more", 14.96],
  ["or", 15.33],
  ["stream", 15.55],
  ["free", 15.91],
  ["with", 16.13],
  ["ads.", 16.38],
  ["That's", 17],
  ["good", 17.29],
  ["timing,", 17.44],
  ["with", 18.16],
  ["PS5", 18.31],
  ["and", 18.82],
  ["Xbox", 18.96],
  ["consoles", 19.33],
  ["scarce", 19.84],
].map(([text, start]) => ({
  text: text as string,
  start: start as number,
  end: (start as number) + 0.25,
}));

/** A dictionary entry as the gather hands it over, with made-up files: a photo and a logo (or just a logo). */
function asset(
  key: string,
  roles: Array<"photo" | "logo"> = ["photo", "logo"],
): MentionAsset {
  const e = PIP_ENTITIES.find((x) => x.key === key)!;
  return {
    kind: "hardware",
    key: `hardware:${key}`,
    aliases: e.names,
    label: e.label,
    pictures: roles.map((role) => ({
      file: `assets/pip_${key}_${role}.${role === "logo" ? "png" : "jpg"}`,
      label: e.label,
      role,
      aspect: role === "logo" ? 6.5 : 1.78,
      ...(role === "logo" ? { logo: true } : {}),
      provenance: "test",
      sourceUrl: "x",
    })),
  };
}

test("the dictionary names TVs, their makers and cloud services: the Samsung Short finds Xbox Cloud Gaming, Samsung TVs and Game Pass", () => {
  const spoken = SAMSUNG.map((w) => w.text).join(" ");
  const keys = pipEntitiesSaid(spoken).map((e) => e.key);
  assert.deepEqual(keys, ["xcloud", "samsungtv", "samsung", "gamepass", "ps5"]);
  for (const k of ["samsungtv", "lgtv"]) {
    const e = PIP_ENTITIES.find((x) => x.key === k)!;
    assert.equal(e.cls, "tv");
    assert.ok(e.photoFile && e.logoArticle, k);
  }
  const x = PIP_ENTITIES.find((e) => e.key === "xcloud")!;
  assert.equal(x.cls, "service");
  assert.match(x.photoFile!, /\.webm$/);
  assert.equal(x.photoSeek, 10);
  // A maker said bare is a logo; "Intel" opening a sentence is the everyday word, never the company.
  assert.equal(PIP_ENTITIES.find((e) => e.key === "nvidia")!.cls, "maker");
});

test("on the words: each group lands on its own name; the bare maker never at 'Samsung TVs', a bare Xbox never, a platform list never", () => {
  const items = [
    "xcloud",
    "samsungtv",
    "samsung",
    "gamepass",
    "ps5",
    "xseries",
  ].map((k) => asset(k));
  const ins = mentionsOnWords(items, SAMSUNG, { kinds: new Set(["hardware"]) });
  assert.deepEqual(
    ins.map((m) => [m.key, m.at]),
    [
      ["hardware:xcloud", 3.11],
      ["hardware:samsungtv", 5.87],
      ["hardware:gamepass", 12.2],
    ],
  );
  // "Samsung" alone is the maker: its logo.
  const bare = mentionsOnWords(
    [asset("samsung", ["logo"])],
    [
      { text: "Samsung", start: 1 },
      { text: "says", start: 1.4 },
    ],
    {
      kinds: new Set(["hardware"]),
    },
  );
  assert.deepEqual(
    bare.map((m) => m.key),
    ["hardware:samsung"],
  );
});

test("Wikidata descriptions sort services, TVs, makers and graphics cards into their classes", () => {
  assert.equal(
    classOfDescription("Xbox cloud game-streaming service by Microsoft"),
    "service",
  );
  assert.equal(classOfDescription("cloud gaming service by Nvidia"), "service");
  assert.equal(
    classOfDescription("South Korean multinational electronics corporation"),
    "maker",
  );
  assert.equal(classOfDescription("American semiconductor company"), "maker");
  assert.equal(classOfDescription("line of smart televisions by LG"), "tv");
  assert.equal(classOfDescription("graphics processing unit by Nvidia"), "pc");
  // The old classes still win where they apply.
  assert.equal(
    classOfDescription("subscription service from Microsoft"),
    "store",
  );
  assert.equal(
    classOfDescription("home video game console by Sega"),
    "console",
  );
  assert.equal(classOfDescription("American actor"), undefined);
});

test("a Commons video is shown as Commons' own still at the dictionary's second", () => {
  assert.equal(
    seekStill(
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/A_b-.webm/960px-A_b-.webm.jpg?utm_source=x",
      10,
    ),
    "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f7/A_b-.webm/960px-seek=10-A_b-.webm.jpg",
  );
  assert.equal(seekStill("https://example.com/a.jpg", 3), "");
});

async function jpeg(w: number, h: number): Promise<Buffer> {
  const f = path.join(await tmpDir(), `t_${w}x${h}.jpg`);
  await run(FFMPEG, [
    "-v",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    `testsrc=s=${w}x${h}`,
    "-frames:v",
    "1",
    f,
  ]);
  return fs.readFile(f);
}

/** Wikipedia, Wikidata and Commons for Xbox Cloud Gaming and Samsung, answering by the title asked. */
function wikimedia(jpg: Buffer, calls: string[]): typeof fetch {
  const items: Record<
    string,
    { qid: string; desc: string; p18?: string; p154?: string }
  > = {
    "Xbox Cloud Gaming": {
      qid: "Q64487188",
      desc: "Xbox cloud game-streaming service by Microsoft",
      p154: "XBOX logo 2012.svg",
    },
    "Samsung Electronics": {
      qid: "Q20718",
      desc: "South Korean multinational electronics corporation",
      p18: "Samsung headquarters.jpg",
      p154: "Samsung wordmark.svg",
    },
  };
  return (async (url: string) => {
    const u = new URL(String(url));
    calls.push(String(url));
    if (u.host === "en.wikipedia.org") {
      const t = u.searchParams.get("titles")!;
      const it = items[t];
      return Response.json({
        query: {
          pages: {
            1: it
              ? { title: t, pageprops: { wikibase_item: it.qid } }
              : { title: t },
          },
        },
      });
    }
    if (u.host === "www.wikidata.org") {
      const qid = u.searchParams.get("ids")!;
      const it = Object.values(items).find((i) => i.qid === qid)!;
      const claim = (v?: string) =>
        v ? [{ mainsnak: { datavalue: { value: v } } }] : [];
      return Response.json({
        entities: {
          [qid]: {
            descriptions: { en: { value: it.desc } },
            claims: { P18: claim(it.p18), P154: claim(it.p154) },
          },
        },
      });
    }
    if (u.host === "commons.wikimedia.org") {
      const title = u.searchParams.get("titles")!;
      const video = /\.webm$/.test(title);
      const name = title.replace(/^File:/, "").replace(/ /g, "_");
      const thumb = video
        ? `https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f7/${name}/960px-${name}.jpg?utm_source=commons`
        : `https://upload.wikimedia.org/wikipedia/commons/${name}.png`;
      const logo = /logo|wordmark/i.test(title);
      return Response.json({
        query: {
          pages: {
            1: {
              title,
              imageinfo: [
                {
                  url: thumb,
                  thumburl: thumb,
                  width: 1920,
                  height: 1080,
                  thumbwidth: logo ? 600 : 960,
                  thumbheight: logo ? 100 : 540,
                  extmetadata: {
                    LicenseShortName: {
                      value: logo
                        ? "Public domain"
                        : video
                          ? "CC BY 3.0"
                          : "CC BY-SA 4.0",
                    },
                    Artist: { value: video ? "Xbox México" : "Bretwa" },
                  },
                },
              ],
            },
          },
        },
      });
    }
    if (u.host === "upload.wikimedia.org")
      return new Response(new Uint8Array(jpg), { status: 200 });
    return new Response("", { status: 404 });
  }) as typeof fetch;
}

test("findPip: a Samsung TV shows its own Commons photo and the maker's logo; a service shows its logo, then a still of a TV running it", async () => {
  const dir = await tmpDir();
  const calls: string[] = [];
  const found = await findPip(
    {
      dir,
      spoken: "Xbox Cloud Gaming now streams GTA 6 to Samsung TVs from 2021.",
    },
    {
      fetchFn: wikimedia(await jpeg(960, 540), calls),
      cacheDir: await tmpDir(),
      pauseMs: 0,
    },
  );
  const by = new Map(found.map((g) => [g.key, g]));
  const tv = by.get("hardware:samsungtv")!;
  assert.deepEqual(
    tv.pictures.map((p) => p.role),
    ["photo", "logo"],
  );
  assert.match(
    tv.pictures[0]!.provenance,
    /Photo of Samsung Smart TV on Wikimedia Commons: File:Samsung QLED TV 8K/,
  );
  assert.equal(tv.pictures[0]!.credit, "Photo: Bretwa, CC BY-SA 4.0");
  // Not the company's headquarters (its P18): the dictionary's TV photo.
  assert.ok(!calls.some((c) => c.includes("headquarters")));
  assert.match(
    tv.pictures[1]!.provenance,
    /maker's logo as Wikidata files it \(Q20718, P154\)/,
  );
  const cloud = by.get("hardware:xcloud")!;
  assert.deepEqual(
    cloud.pictures.map((p) => p.role),
    ["logo", "photo"],
  );
  assert.match(cloud.pictures[0]!.provenance, /Xbox Cloud Gaming logo\.png/);
  const still = cloud.pictures[1]!;
  assert.equal(still.credit, "Video still: Xbox México, CC BY 3.0");
  assert.match(
    still.sourceUrl,
    /^https:\/\/upload\.wikimedia\.org\/.+\/960px-seek=10-.+\.webm\.jpg$/,
  );
  assert.ok(calls.includes(still.sourceUrl));
  for (const g of found)
    for (const p of g.pictures)
      assert.ok((await fs.stat(path.join(dir, p.file))).size > 0);
});

test("SHORT_PIP: off by default, its own switch, separate from LONG_PIP", () => {
  const before = process.env.SHORT_PIP;
  delete process.env.SHORT_PIP;
  const off = loadConfig();
  process.env.SHORT_PIP = "true";
  const on = loadConfig();
  if (before === undefined) delete process.env.SHORT_PIP;
  else process.env.SHORT_PIP = before;
  assert.equal(off.shortPip, false);
  assert.equal(on.shortPip, true);
  assert.ok(
    mentionKinds({ ...on, longPip: false }, "short").includes("hardware"),
  );
  assert.ok(mentionKinds({ ...on, longPip: false }).includes("hardware"));
  assert.ok(
    !mentionKinds({ ...on, longPip: false }, "long").includes("hardware"),
  );
  assert.ok(
    !mentionKinds({ ...off, longPip: true }, "short").includes("hardware"),
  );
});

test("a Short's groups land on their words for at least 2 s, never in the hook", () => {
  const cfg = { ...loadConfig(), shortPip: true, mentionMaxPerShort: 5 };
  const items = ["xcloud", "samsungtv", "gamepass"].map((k) => asset(k));
  const { slots } = mentionPlacement(
    cfg,
    { kinds: mentionKinds(cfg), items },
    SAMSUNG,
    { fps: 30, totalFrames: 1027 },
    "short",
    [{ from: 0, to: 80 }],
  );
  const hw = slots.filter((s) => s.m.kind === "hardware");
  assert.deepEqual(
    hw.map((s) => s.m.key),
    ["hardware:xcloud", "hardware:samsungtv", "hardware:gamepass"],
  );
  for (const s of hw) {
    assert.ok(s.to - s.from >= PIP_MIN_FRAMES, `${s.m.key} ${s.to - s.from}`);
    assert.ok(s.from >= 80);
  }
  assert.equal(hw[1]!.from, Math.round(5.87 * 30));
});

test("a Short's group: larger than an inset but inside the frame, above the lower third and captions", () => {
  const two = asset("samsungtv").pictures.map((p) => ({ ...p, src: p.file }));
  const three = [
    ...two,
    { src: "b.jpg", label: "Box", role: "box" as const, aspect: 0.75 },
  ];
  for (const pics of [two, three, two.slice(1)]) {
    const s = shortPipScale(pics);
    assert.ok(s > 1 && s <= SHORT_PIP_MAX_SCALE);
    for (const side of ["left", "right"] as const) {
      const r = shortPipRect(pics, side);
      assert.ok(r.x >= 0 && r.x + r.w <= 1080, JSON.stringify(r));
      assert.ok(r.y >= 300 && r.y + r.h < 900, JSON.stringify(r));
    }
  }
});

test("faces: a group moves to the side no face is under, and is left out with a face under both", () => {
  const logo = asset("samsung", ["logo"]).pictures.map((p) => ({
    ...p,
    src: p.file,
  }));
  const pair = asset("samsungtv").pictures.map((p) => ({ ...p, src: p.file }));
  // A face top right (frame fractions).
  const face = [{ x: 0.7, y: 0.22, w: 0.12, h: 0.07 }];
  assert.equal(pipAnchor(logo, []), "right");
  assert.equal(pipAnchor(logo, face), "left");
  assert.equal(pipAnchor(pair, face), undefined);
  // A face low in the frame is no bother.
  assert.equal(pipAnchor(pair, [{ x: 0.4, y: 0.6, w: 0.2, h: 0.1 }]), "right");
  assert.ok(boxesOverlap(face, shortPipRect(logo, "right")));
});

test("faces: a clip's face is mapped through the upright crop and the clip zoom", () => {
  const fit = { aspect: 16 / 9, cx: 0.5, zoom: 1.24 };
  const mid = boxInFrame({ x: 0.49, y: 0.45, w: 0.02, h: 0.1 }, fit)!;
  assert.ok(
    Math.abs(mid.x + mid.w / 2 - 0.5) < 0.01 &&
      Math.abs(mid.y + mid.h / 2 - 0.5) < 0.01,
  );
  // Far left of a wide clip: cropped away.
  assert.equal(
    boxInFrame({ x: 0.05, y: 0.4, w: 0.05, h: 0.1 }, fit),
    undefined,
  );
  // The crop follows the subject: centred on 0.2, a face there is in the middle.
  const left = boxInFrame(
    { x: 0.19, y: 0.45, w: 0.02, h: 0.1 },
    { ...fit, cx: 0.2 },
  )!;
  assert.ok(Math.abs(left.x + left.w / 2 - 0.5) < 0.02);
  // Every half second to a little past the end, and the middle of each shot under it.
  assert.deepEqual(sampleFrames(100, 200), [100, 115, 130, 145, 160, 175, 190, 205, 211]);
  assert.deepEqual(sampleFrames(100, 130, [{ start: 0, end: 104 }, { start: 104, end: 400 }], 0), [100, 102, 115, 117, 129]);
  // The full chrome draws a framed shot in its panel: a face in the middle of the picture is in the middle of the panel.
  const panel = boxInFrame({ x: 0.49, y: 0.49, w: 0.02, h: 0.02 }, { aspect: 16 / 9, cx: 0.5, zoom: 1.24, panel: FRAMED_PANEL })!;
  assert.ok(Math.abs((panel.y + panel.h / 2) * 1920 - (360 + 370)) < 3, JSON.stringify(panel));
  // A face near the left edge of a framed clip still shows (the panel is wide), where full bleed crops it away.
  assert.ok(boxInFrame({ x: 0.2, y: 0.4, w: 0.05, h: 0.1 }, { aspect: 16 / 9, cx: 0.5, zoom: 1.24, panel: FRAMED_PANEL }));
  assert.equal(boxInFrame({ x: 0.2, y: 0.4, w: 0.05, h: 0.1 }, { aspect: 16 / 9, cx: 0.5, zoom: 1.24 }), undefined);
});

function slot(
  m: MentionInset,
  from: number,
  to: number,
  key = m.key,
): MentionSlot {
  return { key, from, to, m };
}

test("faces: the face check reads each group's frames and places it; unread frames keep the group as placed", async () => {
  const dir = await tmpDir();
  const pair: MentionInset = {
    kind: "hardware",
    key: "hardware:samsungtv",
    at: 5.87,
    label: "Samsung Smart TV",
    pictures: asset("samsungtv").pictures.map((p) => ({ ...p, src: p.file })),
  };
  const logo: MentionInset = {
    kind: "hardware",
    key: "hardware:samsung",
    at: 1,
    label: "Samsung",
    pictures: asset("samsung", ["logo"]).pictures.map((p) => ({
      ...p,
      src: p.file,
    })),
  };
  const game: MentionInset = {
    kind: "game",
    key: "game:x",
    at: 2,
    pictures: [{ src: "g.jpg", label: "X" }],
  };
  const plan = {
    fps: 30,
    shots: [
      { start: 0, end: 600, media: { type: "clip", index: 0, trimFrom: 30 } },
    ],
  };
  const clips = [
    {
      file: "assets/c.mp4",
      crop: { aspect: 16 / 9, path: [[0, 0.5]] as Array<[number, number]> },
    },
  ];
  const grabbed: Array<[string, number]> = [];
  const grab = async (file: string, at: number, out: string) => {
    grabbed.push([file, at]);
    await fs.writeFile(out, "jpg");
    return true;
  };
  // A face top right of the frame: frame (0.73, 0.22) is source (0.559, 0.274) in a 16:9 clip zoomed 1.24.
  const faceAt = { x: 0.555, y: 0.27, w: 0.03, h: 0.05 };
  const slots = [
    slot(logo, 30, 120, "mention0"),
    slot(game, 120, 170, "mention1"),
    slot(pair, 176, 260, "mention2"),
  ];
  const r = await pipFaceAnchors({
    slots,
    plan,
    clips,
    images: [],
    dir,
    grab,
    readFaces: async (files) => new Map(files.map((f) => [f, { width: 640, height: 360, faces: [faceAt] }])),
  });
  assert.deepEqual(
    r.slots.map((s) => [s.key, s.anchor]),
    [
      ["mention0", "left"],
      ["mention1", undefined],
    ],
  );
  assert.deepEqual(
    r.report.map((x) => x.result),
    ["left", "left out"],
  );
  // The clip's own second: trim point plus the frame's place in the shot.
  assert.ok(
    grabbed.some(
      ([f, at]) =>
        f === path.resolve(dir, "assets/c.mp4") &&
        Math.abs(at - (30 + 30) / 30) < 1e-9,
    ),
  );
  // Off the Mac nothing is read: every group keeps its place.
  const unread = await pipFaceAnchors({
    slots,
    plan,
    clips,
    images: [],
    dir,
    grab,
    readFaces: async () => new Map(),
  });
  assert.deepEqual(unread.slots, slots);
  // Where Vision cannot run, no frame is even saved.
  const before = grabbed.length;
  const off = await pipFaceAnchors({ slots, plan, clips, images: [], dir, grab, ready: async () => false, readFaces: async () => new Map() });
  assert.equal(grabbed.length, before);
  assert.deepEqual(off.report.map((x) => x.result), ["not read", "not read"]);
  assert.deepEqual(
    unread.report.map((x) => x.result),
    ["not read", "not read"],
  );
});

test("the gather only fetches kinds it has not looked for, and keeps what it found before", () => {
  const old = {
    kinds: ["logo", "game"] as Array<"logo" | "game">,
    items: [
      {
        kind: "logo" as const,
        key: "logo:rockstar",
        aliases: ["Rockstar Games", "Rockstar"],
        pictures: [
          { file: "r.png", label: "Rockstar", provenance: "", sourceUrl: "" },
        ],
      },
    ],
  };
  assert.deepEqual(mentionsMissing(old, ["logo", "game", "hardware"]), [
    "hardware",
  ]);
  assert.deepEqual(mentionsMissing(undefined, ["logo"]), ["logo"]);
  const rockstarGroup: MentionAsset = {
    ...asset("samsung", ["logo"]),
    key: "hardware:rockstar",
    aliases: ["Rockstar"],
  };
  const merged = mergeMentions(
    old,
    ["logo", "game", "hardware"],
    [asset("samsungtv"), rockstarGroup, old.items[0]!],
  );
  assert.deepEqual(merged.kinds, ["logo", "game", "hardware"]);
  assert.deepEqual(
    merged.items.map((i) => i.key),
    ["logo:rockstar", "hardware:samsungtv"],
  );
  assert.equal(merged.items[0], old.items[0]);
});

test("a Short's card is never removed for a group: the one-at-a-time rule cuts it to the stretch the group leaves free", () => {
  const inputs: SegmentInput[] = [
    { kind: "hook", text: "Can you play GTA 6 without buying a console?" },
    {
      kind: "beat",
      text: "Xbox Cloud Gaming now streams GTA 6 to Samsung TVs from twenty twenty-one onward, and your Xbox copy works there. The catch is time.",
      visual: {
        kind: "specs",
        primary: "What you need",
        secondary: "TV: Samsung, 2021+",
      },
    },
    { kind: "loop", text: "Now your Wi-Fi does the console's job." },
  ];
  const words = inputs
    .flatMap((s) => s.text.split(/\s+/))
    .map((w, i) => ({ text: w, start: i * 0.36, end: i * 0.36 + 0.3 }));
  const seconds = words.at(-1)!.end + 1;
  const segments = buildSegments(inputs, words, seconds);
  const totalFrames = Math.round(seconds * 30);
  const plan = { fps: 30, totalFrames, shelf: [], craft: undefined };
  const at = words.find((w) => w.text === "Samsung")!.start;
  const group: MentionInset = {
    kind: "hardware",
    key: "hardware:samsungtv",
    at,
    label: "Samsung Smart TV",
    pictures: asset("samsungtv").pictures.map((p) => ({ ...p, src: p.file })),
  };
  const from = Math.round(at * 30);
  const mentions = [slot(group, from, from + 84, "mention0")];
  const settled = settleMentions({ segments, words, plan, mentions });
  assert.equal(settled.slots.length, 1);
  assert.equal(settled.replaced.size, 0);
  assert.equal(settled.cut.size, 1);
  const layout = shortLayout(segments, 30, totalFrames, 30);
  const kept = arbitrate(
    overlaySpans({
      segments,
      words,
      plan,
      layout,
      stamps: [],
      sting: false,
      mentions,
    }),
  );
  const card = kept.find((s) => s.key === "card1");
  const pip = kept.find((s) => s.key === "mention0")!;
  assert.ok(pip && pip.to - pip.from >= PIP_MIN_FRAMES);
  // The card keeps a stretch of its own, never under the group.
  assert.ok(card, JSON.stringify(kept));
  assert.ok(card!.to <= pip.from || card!.from >= pip.to);
  // The full chrome (no one-at-a-time rule): the card is drawn cut short and the group keeps its frames.
  const spans = overlaySpans({ segments, words, plan, layout, stamps: [], sting: false, mentions });
  const cutCard = spans.find((x) => x.key === "card1")!;
  assert.equal(cutCard.cut, true);
  const yielded = yieldingSpans(spans, ["people", "tracklist", "mention"]).find((x) => x.key === "mention0");
  assert.ok(yielded && yielded.to - yielded.from >= PIP_MIN_FRAMES, JSON.stringify(yielded));
  // A game still replaces the card (the picture is the noun).
  const game: MentionInset = { ...group, kind: "game", key: "game:x" };
  assert.equal(
    settleMentions({
      segments,
      words,
      plan,
      mentions: [slot(game, from, from + 84)],
    }).replaced.size,
    1,
  );
});

test("the full chrome's shelf runs under every frame, and a group, an inset or a people row still shows above it", () => {
  const inputs: SegmentInput[] = [
    { kind: "hook", text: "Can you play GTA 6 without buying a console?" },
    {
      kind: "beat",
      text: "Xbox Cloud Gaming now streams GTA 6 to Samsung TVs from twenty twenty-one onward, and your Xbox copy works there. The catch is time.",
      visual: { kind: "specs", primary: "What you need", secondary: "TV: Samsung, 2021+" },
    },
    { kind: "loop", text: "Now your Wi-Fi does the console's job." },
  ];
  const words = inputs
    .flatMap((s) => s.text.split(/\s+/))
    .map((w, i) => ({ text: w, start: i * 0.36, end: i * 0.36 + 0.3 }));
  const seconds = words.at(-1)!.end + 1;
  const segments = buildSegments(inputs, words, seconds);
  const totalFrames = Math.round(seconds * 30);
  // As the planner writes it (the proof Short of 9 Dec 2026): one shelf device per segment, end to end, so in the full
  // chrome some shelf device is up on every frame of the video.
  const starts = segments.map((sg, i) => (i === 0 ? 0 : Math.round(sg.start * 30)));
  const shelf = segments.map((_, i) => ({
    segment: i,
    device: i % 2 ? "gamecard" : "source",
    from: starts[i]!,
    to: i === segments.length - 1 ? totalFrames : starts[i + 1]!,
    data: {},
  }));
  const plan = { fps: 30, totalFrames, shelf, craft: undefined } as unknown as Parameters<typeof overlaySpans>[0]["plan"];
  const at = words.find((w) => w.text === "Samsung")!.start;
  const group: MentionInset = {
    kind: "hardware",
    key: "hardware:samsungtv",
    at,
    label: "Samsung Smart TV",
    pictures: asset("samsungtv").pictures.map((p) => ({ ...p, src: p.file })),
  };
  const from = Math.round(at * 30);
  const layout = shortLayout(segments, 30, totalFrames, 30);
  const spans = overlaySpans({
    segments,
    words,
    plan,
    layout,
    stamps: [],
    sting: false,
    mentions: [slot(group, from, from + 84, "mention0")],
  });
  assert.ok(spans.filter((x) => x.kind === "shelf").reduce((n, x) => n + x.to - x.from, 0) >= totalFrames);
  // The full chrome: the group keeps its word and its 2 s over the shelf (the shelf has a band of its own, y 900-1180;
  // the group, an inset and a people row sit in the hero band above it).
  const yielded = yieldingSpans(spans, ["people", "tracklist", "mention"]);
  const pip = yielded.find((x) => x.key === "mention0");
  assert.ok(pip, "the group is drawn in the full chrome: " + JSON.stringify(yielded));
  assert.equal(pip!.from, from);
  assert.ok(pip!.to - pip!.from >= PIP_MIN_FRAMES);
  // It still gives way to everything else drawn in the hero band (the hook, the cut card).
  for (const o of spans.filter((x) => x.kind !== "mention" && x.kind !== "shelf"))
    assert.ok(pip!.to <= o.from || pip!.from >= o.to, `mention0 covers ${o.key}`);
  // A people row over the same shelf shows too.
  const row = yieldingSpans(
    [...spans.filter((x) => x.kind !== "mention"), { key: "people0", kind: "people", from, to: from + 84 }],
    ["people", "tracklist", "mention"],
  );
  assert.ok(row.some((x) => x.key === "people0" && x.from === from));
});

test("in the full chrome the shelf steps back under every inset, group, people row and tracklist card (they reach its band)", () => {
  // The shelf's top rule sits at SHELF_TOP - 14 (y 910). A Short's group stays above it at its largest (three pictures at
  // 1.3x); the rest reach it (a tracklist card's third row sits at y 920-945, entry slides and shadows spill past the
  // box), so the shelf is not drawn while any of them is up.
  const rule = SHELF_TOP - 14;
  assert.equal(rule, 910);
  const three = [
    { role: "photo" as const, aspect: 16 / 9 },
    { role: "logo" as const, aspect: 4 },
    { role: "box" as const, aspect: 0.75 },
  ];
  for (const anchor of ["left", "right"] as const) {
    const r = shortPipRect(three, anchor);
    assert.ok(r.y + r.h <= rule, `a three-picture group ends at y ${r.y + r.h}`);
  }
  const total = 900;
  const shelf: Span[] = [0, 300, 600].map((a, i) => ({ key: `shelf${i}`, kind: "shelf", from: a, to: Math.min(total, a + 300) }));
  // One of each: a game capsule with its name strip, an in-world photo, a hardware group, a people row, the tracklist
  // (three rows, a title not reported on one), each on its own word.
  const insets: Span[] = [
    { key: "mention0", kind: "mention", from: 100, to: 184 }, // game:red_dead_redemption_2
    { key: "mention1", kind: "mention", from: 220, to: 304 }, // inworld:vice_city_radio
    { key: "mention2", kind: "mention", from: 340, to: 424 }, // hardware:samsungtv (1.3x)
    { key: "people0", kind: "people", from: 460, to: 560 },
    { key: "tracklist", kind: "tracklist", from: 600, to: 760 },
  ];
  const spans: Span[] = [{ key: "hook", kind: "hook", from: 0, to: 90 }, ...shelf, ...insets];
  const kept = yieldingSpans(spans, ["people", "tracklist", "mention"]);
  assert.deepEqual(
    kept.map((k) => `${k.key}:${k.from}-${k.to}`),
    insets.map((k) => `${k.key}:${k.from}-${k.to}`),
    "each keeps its frames over the shelf",
  );
  for (const k of kept)
    for (let f = k.from - 4; f < k.to + 4; f++) assert.ok(shelfStepsBack(kept, f), `the shelf shows under ${k.key} at ${f}`);
  // Elsewhere the shelf draws as planned.
  for (const f of [50, 95, 200, 440, 580, 780]) assert.equal(shelfStepsBack(kept, f), false, `frame ${f}`);
  // Only these kinds: a card or a stamp keeps its own rules.
  assert.equal(shelfStepsBack([{ key: "card1", kind: "card", from: 0, to: 100 }], 50), false);
});

test("a name that redirects to a section of another article is never looked up further (PlayStation Plus is part of PlayStation Network)", async () => {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes("en.wikipedia.org"))
      return Response.json({
        query: {
          redirects: [{ from: "GeForce Now", to: "Nvidia", tofragment: "Cloud" }],
          pages: { 1: { title: "Nvidia", pageprops: { wikibase_item: "Q182477" } } },
        },
      });
    return new Response("", { status: 404 });
  }) as typeof fetch;
  const found = await findPip({ dir: await tmpDir(), spoken: "It runs on GeForce Now." }, { fetchFn, cacheDir: await tmpDir(), pauseMs: 0 });
  assert.equal(found.length, 0);
  assert.ok(!calls.some((c) => c.includes("wikidata.org")));
  assert.ok(!PIP_ENTITIES.some((e) => e.key === "psplus"));
});

test("a kind gathered alone never repeats a name another kind already shows; receipts are words and always pass", () => {
  const old = {
    kinds: ["logo", "receipt"] as Array<"logo" | "receipt">,
    items: [
      { kind: "logo" as const, key: "logo:rockstar", aliases: ["Rockstar"], pictures: [{ file: "r.png", label: "Rockstar", provenance: "", sourceUrl: "" }] },
      { kind: "receipt" as const, key: "receipt:ign", aliases: ["IGN"], pictures: [] },
    ],
  };
  const inworld: MentionAsset = { kind: "inworld", key: "inworld:rockstar", aliases: ["Rockstar"], pictures: [{ file: "i.jpg", label: "Rockstar", provenance: "", sourceUrl: "" }] };
  const outlet: MentionAsset = { kind: "outlet", key: "outlet:ign", aliases: ["IGN"], pictures: [{ file: "o.png", label: "IGN", provenance: "", sourceUrl: "" }] };
  const merged = mergeMentions(old, ["logo", "receipt", "inworld", "outlet"], [inworld, outlet]);
  assert.deepEqual(merged.items.map((i) => i.key), ["logo:rockstar", "receipt:ign", "outlet:ign"]);
});
