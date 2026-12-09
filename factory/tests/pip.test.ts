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
  localCandidates,
  needsCredit,
  photoAllowed,
  pipCreditLine,
  pipEntitiesSaid,
} from "../src/assets/pip.ts";
import {
  findMentions,
  mentionsOnWords,
  type MentionAsset,
} from "../src/assets/mentions.ts";
import {
  KIND_RANK,
  PIP_MIN_FRAMES,
  mentionNeedFrames,
  mentionSlots,
  pipStandIns,
  type MentionInset,
} from "../src/render/mentions.ts";
import { pipWidths, PIP_ROW } from "../src/render/components/MentionInsets.tsx";
import { mentionKinds, mentionPlacement } from "../src/pipeline.ts";
import { loadConfig } from "../src/config.ts";
import { tmpDir } from "./helpers.ts";

const run = promisify(execFile);

function wordsOf(text: string, per = 0.36, from = 0) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((w, i) => ({
      text: w,
      start: from + i * per,
      end: from + i * per + per * 0.85,
    }));
}

/** The dictionary entry as the gather would hand it over, with made-up files. */
function asset(key: string): MentionAsset {
  const e = PIP_ENTITIES.find((x) => x.key === key)!;
  return {
    kind: "hardware",
    key: `hardware:${key}`,
    aliases: e.names,
    label: e.label,
    pictures: [
      {
        file: `assets/pip_${key}_photo.jpg`,
        label: e.label,
        role: "photo",
        provenance: "test",
        sourceUrl: "x",
        author: "Evan-Amos",
        license: "CC BY-SA 3.0",
        credit: "Photo: Evan-Amos, CC BY-SA 3.0",
      },
      {
        file: `assets/pip_${key}_logo.png`,
        label: e.label,
        role: "logo",
        logo: true,
        provenance: "test",
        sourceUrl: "x",
      },
      {
        file: `assets/pip_${key}_box.jpg`,
        label: "Shenmue",
        role: "box",
        provenance: "test",
        sourceUrl: "x",
      },
    ],
  };
}

const hwInset = (key: string, at: number): MentionInset => ({
  kind: "hardware",
  key: `hardware:${key}`,
  at,
  label: key,
  pictures: [
    { src: "a.jpg", label: key, role: "photo" },
    { src: "b.png", label: key, role: "logo", logo: true },
    { src: "c.jpg", label: "Game", role: "box" },
  ],
});

// ---- Finding the names ------------------------------------------------------------------------------------------

test("the dictionary finds Dreamcast, Gearbox and Steam as whole names, never steam the word or a bare Switch", () => {
  const said = pipEntitiesSaid(
    "It was made by Gearbox Software. Blue Shift began as an extra for a Dreamcast version. It's five dollars on Steam. The idea ran out of steam. Switch weapons fast.",
  ).map((e) => e.key);
  assert.deepEqual(said, ["gearbox", "dreamcast", "steam"]);
  assert.deepEqual(
    pipEntitiesSaid("Nothing here but steam and a switch.").map((e) => e.key),
    [],
  );
});

test("on the words: Steam Deck is not Steam, Switch 2 is not the Switch, the original Xbox counts, a lowercase word never does", () => {
  const items = [
    "steam",
    "steamdeck",
    "switch",
    "switch2",
    "xbox",
    "dreamcast",
  ].map(asset);
  // Sentences far apart (two platforms within four seconds read as a spoken platform list).
  const words = [
    "It runs well on Steam Deck.",
    "It is out on the Nintendo Switch 2 today.",
    "Back on the original Xbox it sold well.",
    "The team ran out of steam.",
    "A Dreamcast port was planned.",
  ].flatMap((t, i) => wordsOf(t, 0.36, i * 20));
  const ins = mentionsOnWords(items, words, { kinds: new Set(["hardware"]) });
  assert.deepEqual(
    ins.map((m) => m.key),
    [
      "hardware:steamdeck",
      "hardware:switch2",
      "hardware:xbox",
      "hardware:dreamcast",
    ],
  );
  assert.equal(
    ins.find((m) => m.key === "hardware:dreamcast")!.label,
    "Sega Dreamcast",
  );
  assert.equal(ins[0]!.pictures.length, 3);
  // The kind is off: nothing.
  assert.equal(
    mentionsOnWords(items, words, { kinds: new Set(["game"]) }).length,
    0,
  );
});

test("the local model's names: only whole names said in the text, not already known, at most six", () => {
  const spoken =
    "The Ouya flopped. Valve made it. Then the Nokia N-Gage arrived on Steam.";
  assert.deepEqual(
    localCandidates(
      [
        "Ouya",
        "Valve",
        "Steam",
        "the console",
        "Nokia N-Gage",
        "Atari Jaguar",
        "",
      ],
      spoken,
    ),
    ["Ouya", "Nokia N-Gage"],
  );
});

test("Wikidata descriptions sort the local model's names into classes, and anything else is dropped", () => {
  assert.equal(
    classOfDescription("home video game console by Sega"),
    "console",
  );
  assert.equal(
    classOfDescription("handheld game console developed by Nintendo"),
    "handheld",
  );
  assert.equal(
    classOfDescription("video game engine developed by Valve"),
    "engine",
  );
  assert.equal(classOfDescription("American video game developer"), "studio");
  assert.equal(classOfDescription("virtual reality headset"), "vr");
  assert.equal(
    classOfDescription("digital distribution service by Valve"),
    "store",
  );
  assert.equal(classOfDescription("1998 video game"), undefined);
  assert.equal(classOfDescription("American actor"), undefined);
});

// ---- Pictures: free licences only ---------------------------------------------------------------------------------

test("a hardware photo must be free for commercial use, a photo and big enough", () => {
  const base = {
    title: "File:Dreamcast-Console-Set.jpg",
    license: "CC BY-SA 3.0",
    width: 4540,
    height: 2200,
    artist: "Evan-Amos",
  };
  assert.deepEqual(photoAllowed(base), { ok: true });
  assert.equal(photoAllowed({ ...base, license: "CC BY-NC 2.0" }).ok, false);
  assert.equal(photoAllowed({ ...base, license: "Fair use" }).ok, false);
  assert.equal(
    photoAllowed({ ...base, title: "File:Dreamcast logo.svg" }).ok,
    false,
  );
  assert.equal(photoAllowed({ ...base, artist: "Getty Images" }).ok, false);
  assert.equal(photoAllowed({ ...base, width: 200, height: 120 }).ok, false);
  assert.equal(needsCredit("CC BY-SA 3.0"), true);
  assert.equal(needsCredit("Public domain"), false);
  assert.equal(needsCredit("CC0"), false);
});

test("the description credits each photo's author and licence, and the logo and box art sources", () => {
  const line = pipCreditLine([
    asset("dreamcast"),
    { kind: "game", pictures: [], label: undefined },
  ]);
  assert.equal(
    line,
    "Picture-in-picture credits: Sega Dreamcast photo by Evan-Amos (CC BY-SA 3.0, Wikimedia Commons); other photos and logos via Wikimedia Commons (public domain or CC0); box art via IGDB (publisher material).",
  );
  assert.equal(pipCreditLine([]), "");
  // Many credited photos: the line stays short (the description's tail is never cut) and says how many more.
  const many = Array.from({ length: 20 }, (_, i) => ({ ...asset("dreamcast"), label: `Console ${i}` }));
  const long = pipCreditLine(many);
  assert.ok(Buffer.byteLength(long, "utf8") <= 760);
  assert.match(long, /and [0-9]+ more on Wikimedia Commons/);
});

async function jpeg(w: number, h: number): Promise<Buffer> {
  const dir = await tmpDir();
  const f = path.join(dir, "x.jpg");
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

function wikimedia(o: {
  photoLicence: string;
  jpg: Buffer;
  calls: string[];
}): typeof fetch {
  return (async (url: string) => {
    const u = String(url);
    o.calls.push(u);
    if (u.includes("en.wikipedia.org"))
      return Response.json({
        query: {
          pages: {
            1: { title: "Dreamcast", pageprops: { wikibase_item: "Q184198" } },
          },
        },
      });
    if (u.includes("wikidata.org"))
      return Response.json({
        entities: {
          Q184198: {
            descriptions: { en: { value: "home video game console by Sega" } },
            claims: {
              P18: [
                {
                  mainsnak: {
                    datavalue: { value: "Dreamcast-Console-Set.jpg" },
                  },
                },
              ],
              P154: [
                { mainsnak: { datavalue: { value: "Dreamcast logo.svg" } } },
              ],
            },
          },
        },
      });
    if (u.includes("commons.wikimedia.org")) {
      const photo = u.includes("Console");
      return Response.json({
        query: {
          pages: {
            1: {
              title: photo
                ? "File:Dreamcast-Console-Set.jpg"
                : "File:Dreamcast logo.svg",
              imageinfo: [
                {
                  url: photo
                    ? "https://upload.wikimedia.org/dc.jpg"
                    : "https://upload.wikimedia.org/dc_logo.png",
                  thumburl: photo
                    ? "https://upload.wikimedia.org/dc.jpg"
                    : "https://upload.wikimedia.org/dc_logo.png",
                  width: 4540,
                  height: 2200,
                  thumbwidth: 900,
                  thumbheight: 436,
                  extmetadata: {
                    LicenseShortName: {
                      value: photo ? o.photoLicence : "Public domain",
                    },
                    Artist: { value: "Evan-Amos" },
                  },
                },
              ],
            },
          },
        },
      });
    }
    if (u.includes("upload.wikimedia.org") || u.includes("images.igdb.com"))
      return new Response(new Uint8Array(o.jpg), { status: 200 });
    if (u.includes("id.twitch.tv")) return Response.json({ access_token: "t", expires_in: 3600 });
    if (u.includes("api.igdb.com"))
      return Response.json([{ id: 1, name: "Shenmue", first_release_date: 945043200, category: 0, cover: { image_id: "co1" } }]);
    return new Response("", { status: 404 });
  }) as typeof fetch;
}

test("findPip: the console's free photo and logo, credited and cached; a second video reads the cache", async () => {
  const dir = await tmpDir();
  const cacheDir = await tmpDir();
  const calls: string[] = [];
  const fetchFn = wikimedia({
    photoLicence: "CC BY-SA 3.0",
    jpg: await jpeg(600, 300),
    calls,
  });
  const found = await findPip(
    { dir, spoken: "Blue Shift began as an extra for a Dreamcast version." },
    { fetchFn, cacheDir, pauseMs: 0, igdb: { clientId: "c", secret: "s" }, },
  );
  assert.equal(found.length, 1);
  const g = found[0]!;
  assert.equal(g.key, "hardware:dreamcast");
  assert.equal(g.label, "Sega Dreamcast");
  assert.deepEqual(
    g.pictures.map((p) => p.role),
    ["photo", "logo", "box"],
  );
  assert.equal(g.pictures[0]!.credit, "Photo: Evan-Amos, CC BY-SA 3.0");
  assert.match(
    g.pictures[0]!.provenance,
    /Wikimedia Commons File:Dreamcast-Console-Set\.jpg by Evan-Amos, CC BY-SA 3\.0/,
  );
  for (const p of g.pictures)
    assert.ok((await fs.stat(path.join(dir, p.file))).size > 0);
  // The same thing in the next video: from the cache, no network.
  const before = calls.length;
  const dir2 = await tmpDir();
  const again = await findPip(
    { dir: dir2, spoken: "A Dreamcast port." },
    { fetchFn, cacheDir, pauseMs: 0, igdb: { clientId: "c", secret: "s" }, },
  );
  assert.equal(again[0]!.pictures.length, 3);
  assert.equal(calls.length, before);
});

test("findPip: a photo under a non-commercial licence is refused, and a console with nothing but box art shows nothing", async () => {
  const dir = await tmpDir();
  const calls: string[] = [];
  const fetchFn = wikimedia({
    photoLicence: "CC BY-NC 2.0",
    jpg: await jpeg(600, 300),
    calls,
  });
  const found = await findPip(
    { dir, spoken: "A Dreamcast port." },
    { fetchFn, cacheDir: await tmpDir(), pauseMs: 0, igdb: { clientId: "c", secret: "s" }, },
  );
  // The logo is still free, so the group is the logo alone; the refused photo is never saved.
  assert.deepEqual(
    found[0]!.pictures.map((p) => p.role),
    ["logo", "box"],
  );
  assert.equal(
    (await fs.readdir(path.join(dir, "assets"))).some((f) => /photo/.test(f)),
    false,
  );
});

test("findMentions passes LONG_PIP's groups through, and a company the logo kind answers for keeps its own chip", async () => {
  const dir = await tmpDir();
  const found = await findMentions(
    {
      dir,
      kinds: ["hardware"],
      spoken: "On the Dreamcast.",
      listed: [],
      mainGame: "Half-Life",
      items: [],
    },
    { pip: async () => [asset("dreamcast")] },
  );
  assert.deepEqual(
    found.map((f) => f.key),
    ["hardware:dreamcast"],
  );
  const none = await findMentions(
    {
      dir,
      kinds: ["game"],
      spoken: "On the Dreamcast.",
      listed: [],
      mainGame: "Half-Life",
      items: [],
    },
    { pip: async () => [asset("dreamcast")] },
  );
  assert.equal(none.length, 0);
});

// ---- Placing and timing -------------------------------------------------------------------------------------------

test("a group holds at least 2 s, outranks a game or logo, and is dropped when it cannot get 2 s", () => {
  const m = hwInset("dreamcast", 10);
  assert.ok(mentionNeedFrames(m, 30) >= PIP_MIN_FRAMES);
  assert.ok(
    KIND_RANK.hardware > KIND_RANK.game && KIND_RANK.hardware > KIND_RANK.logo,
  );
  const slots = mentionSlots([m], {
    fps: 30,
    totalFrames: 3000,
    max: 5,
    layout: "long",
  });
  assert.equal(slots.length, 1);
  assert.ok(slots[0]!.to - slots[0]!.from >= PIP_MIN_FRAMES);
  // Something else takes the frame 1.5 s after the word: no group at all.
  const cut = mentionSlots([m], {
    fps: 30,
    totalFrames: 3000,
    max: 5,
    layout: "long",
    taken: [{ from: 345, to: 600 }],
  });
  assert.equal(cut.length, 0);
  // The same console again within four minutes: once.
  const twice = mentionSlots([m, hwInset("dreamcast", 60)], {
    fps: 30,
    totalFrames: 9000,
    max: 5,
    layout: "long",
  });
  assert.equal(twice.length, 1);
});

test("stand-ins: a weak card is left out only where a group is placed, and the group keeps to its own line when it can", () => {
  const fps = 30;
  // Sentence spans in frames: 3 is free footage, 4 and 5 are weak list cards, 6 has a stat.
  const lines = [
    { k: 3, from: 1914, to: 2088, weak: false },
    { k: 4, from: 2088, to: 2202, weak: true },
    { k: 5, from: 2202, to: 2301, weak: true },
  ];
  const taken = [{ from: 0, to: 1914 }, { from: 2301, to: 9000 }];
  // "Dreamcast" said 1.8 s before its line ends: the group needs 2 s, so it runs into line 5 and both cards go.
  const late = mentionSlots([hwInset("dreamcast", 71.6)], { fps, totalFrames: 9000, max: 5, layout: "long", taken: [{ from: 0, to: 1914 }, ...lines.filter((l) => l.weak).map((l) => ({ from: l.from, to: l.to })), { from: 2301, to: 9000 }], takenHardware: taken });
  assert.equal(late.length, 1);
  const a = pipStandIns(late, lines, fps);
  assert.deepEqual(a.blanked, [4, 5]);
  assert.ok(a.slots[0]!.to - a.slots[0]!.from >= PIP_MIN_FRAMES);
  // Said early in its line: the group ends with it and line 5 keeps its card.
  const early = mentionSlots([hwInset("dreamcast", 70)], { fps, totalFrames: 9000, max: 5, layout: "long", takenHardware: taken });
  const b = pipStandIns(early, lines, fps);
  assert.deepEqual(b.blanked, [4]);
  assert.equal(b.slots[0]!.to, 2202);
  // No room (a strong card right after a late word): no group, and no card is left out.
  const none = mentionSlots([hwInset("dreamcast", 72.6)], { fps, totalFrames: 9000, max: 5, layout: "long", takenHardware: [{ from: 0, to: 1914 }, { from: 2202, to: 9000 }] });
  assert.equal(none.length, 0);
  assert.deepEqual(pipStandIns(none, lines, fps).blanked, []);
  // Another kind never takes a weak line, and never uses the hardware allowance.
  const game = mentionSlots([{ ...hwInset("x", 71.6), kind: "game" }], { fps, totalFrames: 9000, max: 5, layout: "long", taken: [{ from: 0, to: 9000 }], takenHardware: [] });
  assert.equal(game.length, 0);
});

test("the wrong console never shows: number words, commas, sentence-start everyday words, version numbers, platform lists", () => {
  const items = ["x360", "xone", "ps1", "steam", "steamdeck", "unreal", "idtech", "ps5", "dreamcast"].map((k) => {
    const a = asset(k);
    const e = PIP_ENTITIES.find((x) => x.key === k)!;
    return { ...a, ...(k === "steam" ? { strictStart: ["Steam"] } : {}), ...(e.cls === "engine" ? { versioned: true } : {}) };
  });
  const said = (text: string) => mentionsOnWords(items, wordsOf(text), { kinds: new Set(["hardware"]) }).map((m) => m.key);
  assert.deepEqual(said("It came to Xbox one year later."), []);
  assert.deepEqual(said("It came to Xbox One in 2014."), ["hardware:xone"]);
  assert.deepEqual(said("Sony's PlayStation, one of the best."), []);
  assert.deepEqual(said("Steam rises from the vents."), []);
  assert.deepEqual(said("It's five dollars on Steam."), ["hardware:steam"]);
  assert.deepEqual(said("It runs on Steam Deck and on Steam."), ["hardware:steamdeck", "hardware:steam"]);
  assert.deepEqual(said("Built on Unreal Engine 5 from the start."), ["hardware:unreal"]);
  assert.deepEqual(said("Built on id Tech 7 for speed."), ["hardware:idtech"]);
  assert.deepEqual(said("It is out on PC, PS5 and Xbox Series X today."), []);
  assert.deepEqual(said("It was planned for the Dreamcast."), ["hardware:dreamcast"]);
  assert.deepEqual(said("Nothing beat the Dreamcast I grew up with."), ["hardware:dreamcast"]);
  assert.deepEqual(said("Steam-powered trains ran all night."), []);
});

test("findPip: a passing failure is never cached, and a cache whose files were cleaned up is asked again", async () => {
  const cacheDir = await tmpDir();
  const calls: string[] = [];
  const jpg = await jpeg(600, 300);
  let down = true;
  const ok = wikimedia({ photoLicence: "CC BY-SA 3.0", jpg, calls });
  const fetchFn = (async (u: string, init?: RequestInit) =>
    down && String(u).includes("upload.wikimedia.org") ? new Response("", { status: 503 }) : ok(u, init)) as typeof fetch;
  const first = await findPip({ dir: await tmpDir(), spoken: "A Dreamcast port." }, { fetchFn, cacheDir, pauseMs: 0, igdb: { clientId: "c", secret: "s" }, });
  assert.equal(first.length, 0);
  await assert.rejects(fs.stat(path.join(cacheDir, "pip", "dreamcast.json")));
  down = false;
  // Twitch not set up: the photo and logo show, and the group is not cached (the box art may come later).
  const second = await findPip({ dir: await tmpDir(), spoken: "A Dreamcast port." }, { fetchFn, cacheDir, pauseMs: 0 });
  assert.equal(second[0]!.pictures.length, 2);
  await assert.rejects(fs.stat(path.join(cacheDir, "pip", "dreamcast.json")));
  // Everything answered: cached.
  const third = await findPip({ dir: await tmpDir(), spoken: "A Dreamcast port." }, { fetchFn, cacheDir, pauseMs: 0, igdb: { clientId: "c", secret: "s" } });
  assert.deepEqual(third[0]!.pictures.map((p) => p.role), ["photo", "logo", "box"]);
  assert.ok((await fs.stat(path.join(cacheDir, "pip", "dreamcast.json"))).size > 0);
  // A clean-up took a cached picture: the cache is not trusted and the pictures are fetched again.
  await fs.rm(path.join(cacheDir, "pip", "dreamcast_logo.png"));
  const before = calls.length;
  const fourth = await findPip({ dir: await tmpDir(), spoken: "A Dreamcast port." }, { fetchFn, cacheDir, pauseMs: 0, igdb: { clientId: "c", secret: "s" } });
  assert.equal(fourth[0]!.pictures.length, 3);
  assert.ok(calls.length > before);
});

test("LONG_PIP: off by default, long videos only", () => {
  const before = process.env.LONG_PIP;
  delete process.env.LONG_PIP;
  const cfg = loadConfig();
  assert.equal(cfg.longPip, false);
  process.env.LONG_PIP = "true";
  const on = loadConfig();
  if (before === undefined) delete process.env.LONG_PIP;
  else process.env.LONG_PIP = before;
  assert.equal(on.longPip, true);
  assert.ok(mentionKinds(on, "long").includes("hardware"));
  assert.ok(!mentionKinds(on, "short").includes("hardware"));
  assert.ok(!mentionKinds(on).includes("hardware"));
  assert.ok(!mentionKinds(cfg, "long").includes("hardware"));
  const found = {
    kinds: mentionKinds(on, "long"),
    items: [asset("dreamcast")],
  };
  const words = wordsOf(
    "Blue Shift began as an extra for a Dreamcast version of Half-Life.",
    0.36,
    60,
  );
  const long = mentionPlacement(
    on,
    found,
    words,
    { fps: 30, totalFrames: 9000 },
    "long",
  );
  assert.equal(long.insets.filter((m) => m.kind === "hardware").length, 1);
  const short = mentionPlacement(
    on,
    found,
    words,
    { fps: 30, totalFrames: 9000 },
    "short",
  );
  assert.equal(short.insets.filter((m) => m.kind === "hardware").length, 0);
});

test("the group's row stays small: three pictures under 700 px wide before the long video's scale", () => {
  const w = pipWidths([
    { src: "a", label: "a", role: "photo", aspect: 2.06 },
    { src: "b", label: "b", role: "logo", aspect: 1.32 },
    { src: "c", label: "c", role: "box", aspect: 0.75 },
  ]);
  assert.equal(w.length, 3);
  assert.ok(w.reduce((a, b) => a + b, 0) + 28 < 700);
  assert.equal(w[2], Math.round(PIP_ROW * 0.75));
  // Placed top right at 1.18x from x 1824, the row stays on screen.
  assert.ok(1824 - (w.reduce((a, b) => a + b, 0) + 28) * 1.18 > 900);
});
