// A ranking Short's entry shows its own game and nothing else (ep_20261210_5a96322e, "Every Main Elder Scrolls Game,
// Ranked", failed final QA twice on 10 Dec 2026): the retention boost and the loop seam, run on the finished plan,
// put Oblivion Remastered's footage under the 1994 Arena and Daggerfall cards and the topic's ESO picture under the
// number one's verdict; and the Nintendo store parser gave Oblivion Remastered the Indiana Jones trailers of a
// "related games" product on the same page.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {
  buildPlan,
  type PlanClip,
  type PlanImage,
  type RenderPlan,
} from "../src/render/plan.ts";
import {
  applyRetentionBoost,
  footageFitsShot,
  stillFitsShot,
} from "../src/render/retentionBoost.ts";
import { applyLoopSeamAndOverlayTake } from "../src/render/loopSeam.ts";
import type { Segment } from "../src/render/timeline.ts";
import { parseNintendoPage } from "../src/assets/storetrailers.ts";
import { checkFirstSeconds } from "../src/openingstep.ts";

const rank = (n: number, game: string) => ({
  kind: "rank" as const,
  primary: game,
  value_a: n,
  items: [] as string[],
});

/** The Elder Scrolls ranking's shape: a hook, six entries (6 down to 1), the verdict and the loop line. */
function elderScrollsRanking(): {
  segments: Segment[];
  words: Array<{ text: string; start: number; end: number }>;
} {
  const lines: Array<[Segment["kind"], string, Segment["visual"]?]> = [
    [
      "hook",
      "Ranking the Elder Scrolls by how well they play tonight, not nostalgia.",
    ],
    [
      "beat",
      "Number 6 is Arena, the 1994 original, free on Steam but brutally dated.",
      rank(6, "The Elder Scrolls: Arena") as Segment["visual"],
    ],
    [
      "beat",
      "Number 5 is Daggerfall from 1996, also free, and its giant map still impresses.",
      rank(5, "The Elder Scrolls II: Daggerfall") as Segment["visual"],
    ],
    [
      "beat",
      "Number 4 is Elder Scrolls Online from 2014, fun with friends but grindy alone.",
      rank(4, "The Elder Scrolls Online") as Segment["visual"],
    ],
    [
      "beat",
      "Number 3 is Morrowind, rated 89 on Metacritic, and I'd argue it beats Online.",
      rank(3, "The Elder Scrolls III: Morrowind") as Segment["visual"],
    ],
    [
      "beat",
      "Number 2 is Oblivion Remastered, the 2006 classic back since April 2025.",
      rank(2, "The Elder Scrolls IV: Oblivion Remastered") as Segment["visual"],
    ],
    [
      "beat",
      "Number 1 is Skyrim Special Edition from 2016, still the smoothest of the six.",
      rank(
        1,
        "The Elder Scrolls V: Skyrim Special Edition",
      ) as Segment["visual"],
    ],
    [
      "take",
      "Easiest to start, hardest to stop, sixty million sales and no nineties controls in the way.",
    ],
    ["loop", "So which one are you starting tonight?"],
  ];
  const segments: Segment[] = [];
  let t = 0;
  for (const [kind, text, visual] of lines) {
    const seconds =
      kind === "take" ? 9.8 : kind === "hook" ? 4.5 : kind === "loop" ? 4 : 6;
    segments.push({
      kind,
      text,
      start: t,
      end: t + seconds,
      ...(visual ? { visual } : {}),
    });
    t += seconds;
  }
  const words = segments.flatMap((s) => {
    const ws = s.text.split(" ");
    const step = (s.end - s.start) / ws.length;
    return ws.map((text, i) => ({
      text,
      start: s.start + i * step,
      end: s.start + (i + 1) * step,
    }));
  });
  return { segments, words };
}

/** The episode's media after its first QA retry: Arena, Daggerfall, Morrowind and Skyrim had stills only;
 * Oblivion Remastered (entry 4) had six store clips; the topic's hero was an ESO trailer thumbnail. */
function elderScrollsMedia(): { images: PlanImage[]; clips: PlanClip[] } {
  const images: PlanImage[] = [{ kind: "hero", aspect: 16 / 9 }]; // topic hero: "The Elder Scrolls Online: Elsweyr"
  for (let b = 0; b < 6; b++) {
    images.push({ kind: "capsule", aspect: 3 / 4, beatIndex: b });
    for (let k = 0; k < 3; k++)
      images.push({ kind: "screenshot", aspect: 16 / 9, beatIndex: b });
  }
  const clips: PlanClip[] = [
    { durationSeconds: 4.3, motion: 0.6, role: "hook" },
    ...[3.2, 3.9, 3.9, 3.1, 3.9].map((d) => ({
      durationSeconds: d,
      motion: 0.7,
      beatIndex: 4,
    })),
  ];
  return { images, clips };
}

const beatOf = (segments: Segment[], segment: number) =>
  segments.slice(0, segment).filter((s) => s.kind === "beat").length;

/** Every shot's media belongs to the shot's entry; the verdict shows the number one only. */
function assertEntriesOwnTheirShots(
  plan: RenderPlan,
  segments: Segment[],
  images: PlanImage[],
  clips: PlanClip[],
): void {
  const winner = segments.filter((s) => s.kind === "beat").length - 1;
  for (const s of plan.shots) {
    const seg = segments[s.segment]!;
    const owner =
      seg.kind === "beat"
        ? beatOf(segments, s.segment)
        : seg.kind === "take"
          ? winner
          : undefined;
    if (owner === undefined) continue;
    const at = `${seg.kind} at ${(s.start / 30).toFixed(1)}s`;
    if (s.media.type === "clip")
      assert.equal(
        clips[s.media.index]!.beatIndex,
        owner,
        `${at}: a clip of entry ${clips[s.media.index]!.beatIndex} under entry ${owner}`,
      );
    if (s.media.type === "image")
      assert.equal(
        images[s.media.index]!.beatIndex,
        owner,
        `${at}: a still of entry ${images[s.media.index]!.beatIndex} under entry ${owner}`,
      );
  }
}

test("ranking: the retention boost and loop seam never put another entry's footage under an entry or the verdict", () => {
  const { segments, words } = elderScrollsRanking();
  const { images, clips } = elderScrollsMedia();
  const input = {
    segments,
    words,
    durationSeconds: segments.at(-1)!.end + 1,
    images,
    clips,
    storyType: "other",
    isRumour: false,
    attribution: "",
    openOnClip: true,
    footageFirst: true,
    preferBright: true,
    statsWhenSpoken: true,
  };
  for (const variant of [0, 1, 2, 3]) {
    // The planner alone already keeps every entry to its own media.
    assertEntriesOwnTheirShots(
      buildPlan({ ...input, variant }),
      segments,
      images,
      clips,
    );
    // As live (RETENTION_BOOST=true, LOOP_SEAM=true on the Mac): the same must hold after both passes.
    const live = buildPlan({
      ...input,
      variant,
      retentionBoost: true,
      loopSeam: true,
    });
    assertEntriesOwnTheirShots(live, segments, images, clips);
    // Oblivion Remastered's clips still play, under its own card.
    const oblivion = live.shots.filter(
      (s) => s.media.type === "clip" && clips[s.media.index]!.beatIndex === 4,
    );
    assert.ok(oblivion.length > 0);
    assert.ok(
      oblivion.every(
        (s) =>
          beatOf(segments, s.segment) === 4 &&
          segments[s.segment]!.kind === "beat",
      ),
    );
  }
});

test("ranking: a long still under an entry is cut to that entry's own unused footage, never a stranger's", () => {
  const { segments } = elderScrollsRanking();
  const { images, clips } = elderScrollsMedia();
  // Entry 0 (Arena) gets a clip of its own; entry 4's clips stay where they are.
  const withArena: PlanClip[] = [
    ...clips,
    { durationSeconds: 5, motion: 0.5, beatIndex: 0 },
  ];
  const fps = 30;
  const f = (s: number) => Math.round(s * fps);
  const shotsFor = (
    segment: number,
    media: RenderPlan["shots"][number]["media"],
  ) => ({
    start: f(segments[segment]!.start),
    end: f(segments[segment]!.end),
    segment,
    media,
    move: "pushIn" as const,
    framed: false,
    luma: 120,
  });
  const plan: RenderPlan = {
    ...buildPlan({
      segments,
      words: [],
      durationSeconds: segments.at(-1)!.end + 1,
      images,
      clips: withArena,
      storyType: "other",
      isRumour: false,
      attribution: "",
      variant: 0,
    }),
    shots: [
      shotsFor(0, { type: "image", index: 0 }),
      shotsFor(1, { type: "image", index: 1 }), // Arena's box art, 6 s
      shotsFor(2, { type: "image", index: 5 }), // Daggerfall's box art, 6 s
      shotsFor(3, { type: "image", index: 9 }),
      shotsFor(4, { type: "image", index: 13 }),
      shotsFor(5, { type: "clip", index: 1, trimFrom: 0 }),
      shotsFor(6, { type: "image", index: 21 }),
      shotsFor(7, { type: "image", index: 22 }), // the verdict on Skyrim's art, 9.8 s
      shotsFor(8, { type: "image", index: 0 }),
    ],
  };
  const boosted = applyRetentionBoost(plan, segments, withArena, images).plan;
  assertEntriesOwnTheirShots(boosted, segments, images, withArena);
  const arena = boosted.shots.filter((s) => s.segment === 1);
  assert.ok(
    arena.some(
      (s) =>
        s.media.type === "clip" && withArena[s.media.index]!.beatIndex === 0,
    ),
    "Arena's own clip breaks up its still",
  );
  // Daggerfall has no footage: it keeps its own art rather than borrowing Oblivion's.
  assert.ok(
    boosted.shots
      .filter((s) => s.segment === 2)
      .every(
        (s) =>
          s.media.type === "image" && images[s.media.index]!.beatIndex === 1,
      ),
  );
  // The verdict has no clip of Skyrim: its second still is Skyrim's too, never the topic's ESO hero.
  const take = boosted.shots.filter((s) => s.segment === 7);
  assert.ok(
    take.every(
      (s) => s.media.type === "image" && images[s.media.index]!.beatIndex === 5,
    ),
  );
  const seamed = applyLoopSeamAndOverlayTake(boosted, segments, withArena).plan;
  assertEntriesOwnTheirShots(seamed, segments, images, withArena);
});

test("footage ownership: tagged moments stay on their own lines; free footage goes anywhere outside a ranking", () => {
  const news: Segment[] = [
    { kind: "hook", text: "a", start: 0, end: 3 },
    { kind: "beat", text: "b", start: 3, end: 8 },
    { kind: "beat", text: "c", start: 8, end: 13 },
    { kind: "take", text: "d", start: 13, end: 18 },
    { kind: "loop", text: "e", start: 18, end: 20 },
  ];
  const free: PlanClip = { durationSeconds: 4 };
  const second: PlanClip = { durationSeconds: 4, beatIndex: 1 };
  const located: PlanClip = {
    durationSeconds: 4,
    cutsceneMatch: { targetKey: "beat:0", how: "index" },
  };
  assert.equal(footageFitsShot(free, news, 1), true);
  assert.equal(footageFitsShot(free, news, 3), true);
  assert.equal(footageFitsShot(second, news, 2), true);
  // Beat 1's moment never plays early under beat 0; once its line has passed the rest of it may (the planner's rule).
  assert.equal(footageFitsShot(second, news, 1), false);
  assert.equal(footageFitsShot(second, news, 3), true);
  // A located cutscene plays only on its own line.
  assert.equal(footageFitsShot(located, news, 1), true);
  assert.equal(footageFitsShot(located, news, 2), false);
  assert.equal(footageFitsShot(located, news, 3), false);
  // In a ranking: own entry only, the verdict the winner's, and no entry's footage on the hook or loop.
  const { segments } = elderScrollsRanking();
  const oblivion: PlanClip = { durationSeconds: 4, beatIndex: 4 };
  const skyrim: PlanClip = { durationSeconds: 4, beatIndex: 5 };
  assert.equal(footageFitsShot(oblivion, segments, 5), true);
  assert.equal(footageFitsShot(oblivion, segments, 1), false);
  assert.equal(footageFitsShot(oblivion, segments, 6), false);
  assert.equal(footageFitsShot(oblivion, segments, 7), false);
  assert.equal(footageFitsShot(skyrim, segments, 7), true);
  assert.equal(footageFitsShot(oblivion, segments, 8), false);
  assert.equal(stillFitsShot({}, segments, 7), false);
  assert.equal(
    stillFitsShot({ beatIndex: 5 }, segments, 7),
    true,
  );
  assert.equal(
    stillFitsShot({ beatIndex: 2 }, segments, 1),
    false,
  );
});

/** A Nintendo store page as the live one for Oblivion Remastered (Switch 2) was on 10 Dec 2026: the page's own game in
 * its linked data, and the Apollo cache led by a "related games" product (Indiana Jones and the Great Circle). */
function nintendoPage(
  o: { ldSku?: string; withOwnProduct?: boolean } = {},
): string {
  const ld = [
    [
      {
        "@type": ["VideoGame", "Product"],
        name: "The Elder Scrolls IV: Oblivion Remastered",
        ...(o.ldSku === undefined
          ? { sku: "7100103529" }
          : o.ldSku
            ? { sku: o.ldSku }
            : {}),
        datePublished: "2026-02-05",
        publisher: { name: "Bethesda Softworks" },
      },
    ],
  ];
  const vid = (nsuid: string, id: string) => ({
    __typename: "CloudinaryAsset",
    publicId: `/store/software/switch2/${nsuid}/Video/${id}`,
    resourceType: "video",
    type: "upload",
  });
  const apollo: Record<string, unknown> = {
    'Product:{"sku":"7100098812"}': {
      name: "Indiana Jones and the Great Circle™",
      sku: "7100098812",
      nsuid: "70010000098812",
      urlKey: "indiana-jones-and-the-great-circle-switch-2",
      releaseDate: "2026-05-12",
      productGallery: [
        vid("70010000098812", "indy1"),
        vid("70010000098812", "indy2"),
      ],
    },
    'Product:{"sku":"7100104364"}': {
      name: "Diablo® IV: Age of Hatred Collection",
      sku: "7100104364",
      urlKey: "diablo-iv-age-of-hatred-collection-switch-2",
      productGallery: [vid("70010000104364", "diablo1")],
    },
  };
  if (o.withOwnProduct !== false)
    apollo['Product:{"sku":"7100103529"}'] = {
      name: "The Elder Scrolls IV: Oblivion Remastered",
      sku: "7100103529",
      nsuid: "70010000103529",
      urlKey: "the-elder-scrolls-iv-oblivion-remastered-switch-2",
      releaseDate: "2026-02-05",
      // A stray asset of another product in the page's own gallery is refused by its software id too.
      productGallery: [
        vid("70010000103529", "oblivion1"),
        vid("70010000098812", "stray"),
      ],
    };
  const data = {
    props: {
      pageProps: {
        linkedData: ld,
        initialApolloState: apollo,
        marketingPage: null,
      },
    },
  };
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></body></html>`;
}

test("Nintendo store: a page's trailers are its own game's, never a related product's on the same page", () => {
  const slug = "the-elder-scrolls-iv-oblivion-remastered-switch-2";
  const p = parseNintendoPage(nintendoPage(), slug)!;
  assert.equal(p.name, "The Elder Scrolls IV: Oblivion Remastered");
  assert.equal(p.year, 2026);
  assert.deepEqual(
    p.videos.map((v) => v.url),
    [
      "https://assets.nintendo.com/video/upload/store/software/switch2/70010000103529/Video/oblivion1.mp4",
    ],
  );
  // Found by its page address when the linked data carries no sku.
  assert.deepEqual(
    parseNintendoPage(nintendoPage({ ldSku: "" }), slug)!.videos.map((v) =>
      v.url.split("/").pop(),
    ),
    ["oblivion1.mp4"],
  );
  // The page's own product missing from the cache: no trailers rather than a stranger's.
  const bare = parseNintendoPage(
    nintendoPage({ withOwnProduct: false }),
    slug,
  )!;
  assert.equal(bare.name, "The Elder Scrolls IV: Oblivion Remastered");
  assert.deepEqual(bare.videos, []);
});

test("Nintendo store: the Tears of the Kingdom page keeps its microsite trailers and drops Echoes of Wisdom's", async () => {
  const html = await fs.readFile(
    path.join(
      import.meta.dirname,
      "fixtures",
      "storetrailers",
      "nintendo_totk.html",
    ),
    "utf8",
  );
  const nz = parseNintendoPage(
    html,
    "the-legend-of-zelda-tears-of-the-kingdom-switch",
  )!;
  assert.match(nz.name, /Tears of the Kingdom/);
  assert.equal(nz.videos.length, 7);
  assert.ok(
    nz.videos.every((v) =>
      v.url.includes("/Microsites/zelda-tears-of-the-kingdom/"),
    ),
    nz.videos.map((v) => v.url).join("\n"),
  );
});

test("loop seam: a verdict clip shorter than its shot plays its part and hands back, never freezing", () => {
  const { segments } = elderScrollsRanking();
  const { images, clips } = elderScrollsMedia();
  const withSkyrim: PlanClip[] = [...clips, { durationSeconds: 1.5, motion: 0.5, beatIndex: 5 }];
  const base = buildPlan({ segments, words: [], durationSeconds: segments.at(-1)!.end + 1, images, clips: withSkyrim, storyType: "other", isRumour: false, attribution: "", variant: 0 });
  const take = 7;
  const f = (s: number) => Math.round(s * 30);
  const plan: RenderPlan = {
    ...base,
    shots: [
      ...base.shots.filter((s) => s.segment < take && !(s.media.type === "clip" && s.media.index === withSkyrim.length - 1)),
      { start: f(segments[take]!.start), end: f(segments[take]!.end), segment: take, media: { type: "image", index: 22 }, move: "pushIn", framed: true, luma: 120 },
      { start: f(segments[8]!.start), end: f(segments[8]!.end), segment: 8, media: { type: "image", index: 0 }, move: "settle", framed: false, luma: 120 },
    ],
  };
  const out = applyLoopSeamAndOverlayTake(plan, segments, withSkyrim).plan;
  const verdict = out.shots.filter((s) => s.segment === take);
  assertEntriesOwnTheirShots(out, segments, images, withSkyrim);
  for (const s of verdict)
    if (s.media.type === "clip")
      assert.ok(s.end - s.start <= f(withSkyrim[s.media.index]!.durationSeconds) - (s.media.trimFrom ?? 0), "no clip runs past its last frame");
  assert.ok(verdict.some((s) => s.media.type === "clip"), "the number one's footage plays under the verdict");
  assert.ok(verdict.some((s) => s.media.type === "image"), "its art holds the rest");
  assert.equal(verdict.at(-1)!.end, f(segments[take]!.end));
});

test("the first seconds' ad-safe swap keeps a ranking entry's shot on that entry's own art", async () => {
  const { segments } = elderScrollsRanking();
  const dir = await fs.mkdtemp(path.join((await import("node:os")).tmpdir(), "entryfootage-"));
  const f = (s: number) => Math.round(s * 30);
  const plan = {
    fps: 30,
    shots: [
      { start: 0, end: f(4.5), segment: 0, media: { type: "image", index: 0 }, framed: false },
      { start: f(4.5), end: f(7.5), segment: 1, media: { type: "image", index: 1 }, framed: false },
      { start: f(7.5), end: f(10.5), segment: 1, media: { type: "image", index: 2 }, framed: false },
    ],
  } as unknown as RenderPlan;
  const img = (file: string, kind: string, beatIndex?: number) => ({ file, kind, aspect: 16 / 9, sourceUrl: "", provenance: "", ...(beatIndex === undefined ? {} : { beatIndex }) });
  const assets = {
    clips: [],
    images: [
      img("topic_hero.jpg", "hero"),
      img("arena_unsafe.jpg", "screenshot", 0),
      img("arena_2.jpg", "screenshot", 0),
      img("oblivion.jpg", "screenshot", 4), // passes the check, but it is another game
      img("arena_3.jpg", "screenshot", 0),
    ],
  };
  const safe = { gore: false, nudity: false, suggestive: false, text: false } as any;
  const res = await checkFirstSeconds(dir, plan, assets as any, { segments }, {
    frames: async () => [],
    look: async (file) => (file.endsWith("arena_unsafe.jpg") ? { ...safe, gore: true } : safe),
  });
  assert.deepEqual(plan.shots[1]!.media, { type: "image", index: 4 });
  assert.equal(res.replaced.find((r) => r.shot === 1)?.with, "arena_3.jpg");
  await fs.rm(dir, { recursive: true, force: true });
});

test("Nintendo store: the page's own product is found by the sku in its cache key", () => {
  const slug = "the-elder-scrolls-iv-oblivion-remastered-switch-2";
  const html = nintendoPage().replace(/"sku":"7100103529","nsuid"/, '"nsuid"').replace(/"urlKey":"the-elder-scrolls-iv-oblivion-remastered-switch-2",/, "");
  assert.ok(!html.includes('"urlKey":"the-elder-scrolls-iv-oblivion-remastered-switch-2"'));
  const p = parseNintendoPage(html, slug)!;
  assert.deepEqual(p.videos.map((v) => v.url.split("/").pop()), ["oblivion1.mp4"]);
});
