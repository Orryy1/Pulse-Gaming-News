import { afterEach, test } from "node:test";
import { PayoffReadSchema, type PayoffPlan, type PayoffRead } from "../src/editorial/payoff.ts";
import { DeskReadSchema, type DeskPlan, type DeskRead } from "../src/editorial/desk.ts";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import type { Llm } from "../src/editorial/llm.ts";
import {
  SelectionSchema,
  ScriptSchema,
  FactCheckSchema,
  VisionQaSchema,
  type FactCheck,
  type Script,
} from "../src/editorial/schema.ts";
import {
  tick,
  tickLong,
  maybeSelectWeekly,
  footageCredits,
  selectionPause,
  clearSelectionPause,
  type Services,
} from "../src/pipeline.ts";
import { FatalError } from "../src/lib/util.ts";
import { getEpisode, listEpisodes, countToday } from "../src/episodes.ts";
import { quotaAdd } from "../src/lanes.ts";
import { clusterItems } from "../src/discovery/cluster.ts";
import {
  YouTubeClient,
  SessionGone,
  type FetchLike,
} from "../src/youtube/upload.ts";
import type { Config } from "../src/config.ts";
import type { Db } from "../src/db.ts";
import { closeTestDbs, testDb, tmpDir, testConfig, item, goodScript } from "./helpers.ts";
import {
  EvergreenScriptSchema,
  type EvergreenScript,
} from "../src/editorial/evergreen.ts";
import { TwinScriptSchema } from "../src/editorial/twin.ts";
import { LongformPlanSchema } from "../src/editorial/longform.ts";
import { WhyAnswerSchema, WhyTopicSchema, type WhyAnswer, type WhyTopic } from "../src/editorial/why.ts";
import { maybeSelectWhy } from "../src/pipeline.ts";
import { revoiceRetry } from "../src/adminretry.ts";
import { recentShapes } from "../src/pipeline.ts";
import { parseSkeleton } from "../src/editorial/skeletons.ts";
import { DROP_ANGLE_RULE } from "../src/editorial/dropangle.ts";
import { bumpForBreaking, videoMetadata, episodeDir, retryFootageHolds } from "../src/pipeline.ts";
import { VISION_SKIPPED } from "../src/qa/vision.ts";

afterEach(closeTestDbs);

/** A small, valid ranking draft for the fake writer. */
function rankingDraft(): EvergreenScript {
  const names = ["Halo 5", "Halo 4", "Halo Reach", "Halo 2", "Halo 3"];
  return {
    format: "ranking",
    theme: "Halo",
    title: "Ranking Every Halo",
    hook: "Every mainline Halo ranked by one thing only, how good the campaign still is today.",
    entries: names.map((game_title, i) => ({
      rank: names.length - i,
      game_title,
      steam_search_term: game_title,
      year: 2001 + i * 3,
      platforms: "Xbox, PC",
      one_line: `${game_title} had the budget, yet its campaign ran out of ideas faster than the rest.`,
      verdict_chip: i === names.length - 1 ? "STILL THE ONE" : "PLAY IT ONCE",
      footage: { want: "gameplay", keywords: ["warthog run"] },
    })),
    pulse_take: {
      label: "THE CRITERION",
      narration:
        "Number one still has the best campaign pacing in the series, and nothing else here comes close.",
      on_screen: "Still the best campaign",
    },
    loop_line:
      "And that is every Halo ranked by how good the campaign still is.",
    youtube: {
      title: "Ranking EVERY Halo game",
      description: "Every mainline Halo ranked by campaign.",
      tags: ["Halo"],
    },
    claims: [{ claim: "Halo 3 released in 2007", source: "public knowledge" }],
  };
}

interface Fakes {
  script: Script;
  /** SHORT_PAYOFF_GATE's arm asks with its own schema: these drafts in order, then `script`. */
  payoffScripts?: Script[];
  /** The held-answer cold reads in order, then a clean one. */
  payoffReads?: PayoffRead[];
  /** SCRIPT_DESK's arm asks with the desk plan in the schema: these drafts in order, then `script` with deskPlanFixture. */
  deskScripts?: Script[];
  /** The editor's reads in order, then one that clears the bar. */
  deskReads?: DeskRead[];
  /** The desk rewrite's edits in order, then none (an edit that finds nothing). */
  deskEdits?: Array<{ edits: Array<{ find: string; replace: string }> }>;
  /** Every request whose schema carried the desk plan, and every editor's read, for the assertions. */
  deskSeen?: { plans: string[]; reads: string[] };
  factChecks: FactCheck[];
  pick: number;
  passReason?: string;
  selections?: number;
  uploads: number;
  sessions: number;
  failUploadOnce: boolean;
  existingOnChannel?: string;
  notifications: string[];
  /** The Why editor's picks, in order (a pass once they run out). */
  whyTopics?: WhyTopic[];
  /** What the Why editor was shown, call by call. */
  whyPrompts?: string[];
  /** WHY_ANSWER_CHECK's reads, in order (an unanswered one once they run out), and what each was shown. */
  whyAnswers?: WhyAnswer[];
  whyAnswerPrompts?: string[];
  /** Calls the fake has no answer for (a room step, say), by site, with what they were shown. */
  unexpected?: Array<{ site: string; content: string }>;
  /** What the Short's writer and its fact check were shown, call by call. */
  writerPrompts?: string[];
  checkPrompts?: string[];
  captionInserts: number;
  publicReachable?: boolean;
  privacy?: string;
  captions: Array<{ id: string; language: string; name: string }>;
  comments: string[];
  resources: Array<{
    snippet: { title: string; description: string; defaultLanguage?: string };
  }>;
  voices: string[];
  visual?: "none" | "game_footage" | "real_world_images";
  media?: number;
  stock?: number;
  radar?: Array<{
    name: string;
    appId: number;
    date: string;
    price?: string;
    developer?: string;
  }>;
  free?: {
    now: Array<{
      title: string;
      url: string;
      until?: string;
      originalPrice?: string;
      description: string;
      imageUrl?: string;
    }>;
    next: Array<{
      title: string;
      url: string;
      starts?: string;
      description: string;
    }>;
  };
}

function fakeLlm(f: Fakes): Llm {
  return {
    async structured<S extends z.ZodType>({
      schema,
      content,
      site,
    }: {
      schema: S;
      content?: string;
      site?: string;
    }) {
      if (schema === (WhyTopicSchema as unknown)) {
        (f.whyPrompts ??= []).push(String(content ?? ""));
        return (f.whyTopics?.shift() ?? {
          candidate_index: -1,
          question: "",
          title: "",
          game: "",
          wikipedia_title: "",
          arc: "",
          angle: "",
          reason: "nothing strong",
        }) as z.infer<S>;
      }
      if (schema === (SelectionSchema as unknown)) {
        f.selections = (f.selections ?? 0) + 1;
        return {
          candidate_index: f.pick,
          reason: f.passReason ?? "big story",
          story_type: "delay",
          game_title: "Starfield",
          visual_dependency: f.visual ?? "none",
        } as z.infer<S>;
      }
      if (schema === (WhyAnswerSchema as unknown)) {
        (f.whyAnswerPrompts ??= []).push(String(content ?? ""));
        return (f.whyAnswers?.shift() ?? { answered: false, answer: "", evidence: [] }) as z.infer<S>;
      }
      if (schema === (ScriptSchema as unknown)) {
        (f.writerPrompts ??= []).push(String(content ?? ""));
        return f.script as z.infer<S>;
      }
      // The desk's arm: the Short's schema plus the desk plan (and the payoff plan when the gate is on too).
      const shape = (schema as { shape?: Record<string, unknown> }).shape;
      if (shape?.desk_plan) {
        (f.deskSeen ??= { plans: [], reads: [] }).plans.push(String(content ?? ""));
        return (f.deskScripts?.shift() ?? {
          ...f.script,
          desk_plan: deskPlanFixture,
        }) as z.infer<S>;
      }
      if (schema === (DeskReadSchema as unknown)) {
        (f.deskSeen ??= { plans: [], reads: [] }).reads.push(String(content ?? ""));
        return (f.deskReads?.shift() ?? deskRead(8)) as z.infer<S>;
      }
      if (shape?.edits && String(content ?? "").includes("Editor's desk:"))
        return (f.deskEdits?.shift() ?? { edits: [] }) as z.infer<S>;
      // The gate's arm: the Short's schema plus its payoff plan.
      if ((schema as { shape?: Record<string, unknown> }).shape?.payoff)
        return (f.payoffScripts?.shift() ?? f.script) as z.infer<S>;
      if (schema === (PayoffReadSchema as unknown))
        return (f.payoffReads?.shift() ?? {
          about: "Whether Starfield's expansion delay is a bad sign.",
          about_clear: true,
          answer_guess: "",
          gives_answer: false,
        }) as z.infer<S>;
      if (schema === (FactCheckSchema as unknown) && (f.checkPrompts ??= []).push(String(content ?? "")))
        return (f.factChecks.shift() ?? {
          verdict: "pass",
          issues: [],
          rumour_labelling_ok: true,
          summary: "All claims supported.",
        }) as z.infer<S>;
      if (schema === (VisionQaSchema as unknown))
        return { verdict: "pass", problems: [], notes: "" } as z.infer<S>;
      if (schema === (EvergreenScriptSchema as unknown))
        return rankingDraft() as z.infer<S>;
      if (schema === (TwinScriptSchema as unknown))
        return {
          headline: "Expansión de Starfield retrasada a 2027",
          hook: "La segunda expansión de Starfield se retrasa a principios de 2027.",
          beats: [
            {
              narration:
                "Bethesda confirmó el cambio esta mañana en Xbox Wire y dice que el tiempo extra irá a pulido y rendimiento en todas las plataformas.",
              primary: "Principios de 2027",
              secondary: "nueva ventana",
            },
            {
              narration:
                "La expansión estaba prevista para este diciembre, así que es un retraso de al menos tres meses si la estabas esperando.",
              primary: "3+ meses",
              secondary: "más tarde de lo previsto",
            },
          ],
          take_label: "QUÉ SIGNIFICA",
          take_narration:
            "Para nosotros, Bethesda ya ha retrasado contenido grande antes y suele llegar en mejor estado, así que todavía no es una señal de alarma.",
          take_on_screen: "Todavía no es una alarma",
          loop_line:
            "Así que si la esperas, apunta principios de 2027 para la segunda expansión de Starfield.",
          attribution: "Fuente: Xbox Wire / IGN",
          youtube_title: "Starfield retrasa su expansión a principios de 2027",
          youtube_description:
            "Bethesda ha movido la expansión. Fuentes: Xbox Wire e IGN.",
          youtube_tags: ["starfield", "bethesda", "expansión"],
          pinned_comment:
            "Nuestra lectura: todavía no es una alarma. ¿Esperas o pasas?",
        } as z.infer<S>;
      (f.unexpected ??= []).push({ site: site ?? "", content: String(content ?? "") });
      throw new Error("unexpected schema");
    },
  } as Llm;
}

function fakeYouTube(f: Fakes): YouTubeClient {
  const yt = new YouTubeClient(
    async () => "token",
    (async () => new Response("{}")) as FetchLike,
  );
  yt.findByMarker = async () => f.existingOnChannel;
  yt.createSession = async (resource) => {
    f.sessions++;
    f.resources.push(
      resource as {
        snippet: {
          title: string;
          description: string;
          defaultLanguage?: string;
        };
      },
    );
    return `https://upload.example/session/${f.sessions}`;
  };
  yt.uploadToSession = async () => {
    if (f.failUploadOnce) {
      f.failUploadOnce = false;
      // The bytes reached YouTube but the response was lost.
      f.existingOnChannel = "vid_from_lost_response";
      throw new Error("socket hang up");
    }
    // As a real resumable session does: once every byte has arrived, asking again returns the video
    // without sending anything.
    if (f.existingOnChannel === "vid_from_lost_response")
      return "vid_from_lost_response";
    f.uploads++;
    // Each upload is its own video (the table keeps video ids unique).
    return f.uploads === 1 ? "vid_123" : `vid_123_${f.uploads}`;
  };
  yt.status = async () => ({
    uploadStatus: "processed",
    privacyStatus: f.privacy ?? "public",
  });
  yt.listCaptions = async () => f.captions;
  yt.stats = async (ids) =>
    new Map(
      ids.map((id) => [
        id,
        { views: 1200, likes: 40, comments: 3, privacyStatus: "public" },
      ]),
    );
  yt.insertComment = async (_v, text) => {
    f.comments.push(text);
    return "c_1";
  };
  yt.insertCaption = async () => {
    f.captionInserts++;
    f.captions.push({ id: "cap_1", language: "en-GB", name: "English" });
    return "cap_1";
  };
  return yt;
}

async function setup(
  cfgOverrides: Partial<Config> = {},
  fakeOverrides: Partial<Fakes> = {},
) {
  const db = await testDb();
  const dir = await tmpDir();
  const cfg = testConfig(dir, cfgOverrides);
  const f: Fakes = {
    script: goodScript(),
    factChecks: [],
    pick: 0,
    uploads: 0,
    sessions: 0,
    failUploadOnce: false,
    notifications: [],
    captionInserts: 0,
    captions: [],
    comments: [],
    resources: [],
    voices: [],
    ...fakeOverrides,
  };
  let clock = new Date("2026-10-16T12:00:00Z");
  const now = () => clock;
  const s: Services = {
    db,
    cfg,
    llm: fakeLlm(f),
    discover: async () =>
      clusterItems(
        [
          item(
            "Starfield second expansion delayed to early 2027",
            "Xbox Wire",
            "official",
            20,
            clock,
          ),
          item(
            "Bethesda delays Starfield second expansion to early 2027",
            "IGN",
            "outlet",
            40,
            clock,
          ),
          item(
            "Unconfirmed: insider claims new Halo reveal next week",
            "Insider Gaming",
            "outlet",
            15,
            clock,
          ),
        ],
        clock,
      ),
    discoverEvergreen: async () => [],
    fetchArticle: async (url) => ({
      url,
      title: "t",
      text: "Bethesda has delayed the second Starfield expansion to early 2027. ".repeat(
        10,
      ),
    }),
    stitchTakes: async (parts, out) => {
      await fs.writeFile(out, "mp3");
      const words: Array<{ text: string; start: number; end: number }> = [];
      let offset = 0;
      for (const p of parts) {
        for (const w of p.words)
          words.push({
            text: w.text,
            start: w.start + offset,
            end: w.end + offset,
          });
        offset += p.durationSeconds + 0.18;
      }
      return { audioPath: out, words, durationSeconds: offset - 0.18 + 0.15 };
    },
    synthesise: async (text, out, voice) => {
      f.voices.push(voice?.name ?? "default");
      await fs.writeFile(out, "mp3");
      const words = text
        .split(/\s+/)
        .map((w, i) => ({ text: w, start: i * 0.33, end: i * 0.33 + 0.3 }));
      return {
        audioPath: out,
        words,
        durationSeconds: words.length * 0.33 + 0.2,
      };
    },
    findGame: async () => undefined,
    gameFacts: async () => ({ name: "", storeUrl: "", fetchedAt: "" }),
    fetchArt: async () => [],
    fetchClips: async () => [],
    releaseRadar: async () => f.radar ?? [],
    freeGames: async () => f.free ?? { now: [], next: [] },
    achievements: async () => [],
    research: async () => undefined,
    steamClimbers: async () => [],
    steamDeals: async () => [],
    trending: async () => [],
    ownClips: async () => [],
    searchPhotos: async () => [],
    igdbArt: async () => [],
    gameplayClips: async () => [],
    judgeFootage: async () => true,
    downloadPhoto: async () => false,
    fetchStock: async (_dir, targets) =>
      (f.stock ?? 0) > 0
        ? targets
            .slice(0, f.stock)
            .map((t, i) => ({
              kind: "clip" as const,
              file: `assets/stock_${i}.mp4`,
              sourceUrl: "https://www.pexels.com/video/1",
              durationSeconds: 4,
              beatIndex: Number.parseInt(t.key.slice(5), 10),
              stock: true,
              provenance:
                "Illustrative stock footage from Pexels (https://www.pexels.com/video/1) by x, free to use under the Pexels licence",
            }))
        : [],
    fetchOfficialMedia: async () => ({
      clips: [],
      stills: Array.from({ length: f.media ?? 2 }, (_, i) => ({
        kind: "hero" as const,
        file: `assets/official_${i}.jpg`,
        sourceUrl: "https://www.youtube.com/watch?v=x",
        provenance: "test still",
      })),
    }),
    downloadImage: async () => false,
    imageAspect: async () => 16 / 9,
    render: async (input) => {
      await fs.writeFile(input.outFile, "mp4");
      await fs.writeFile(input.posterFile, "jpg");
    },
    renderLong: async (input) => {
      await fs.writeFile(input.outFile, "mp4");
      await fs.writeFile(input.posterFile, "jpg");
      await fs.writeFile(input.thumbFile, "jpg");
    },
    normalise: async (a, b) => fs.copyFile(a, b),
    publicReachable: async () => f.publicReachable ?? true,
    technicalQa: async () => ({
      ok: true,
      problems: [],
      probe: {
        width: 1080,
        height: 1920,
        durationSeconds: 30,
        hasAudio: true,
        videoCodec: "h264",
        fps: 30,
      },
      loudnessLufs: -14,
      blackSeconds: 0,
    }),
    extractFrames: async () => [],
    visionQa: async () => ({ verdict: "pass", problems: [], notes: "" }),
    youtube: () => fakeYouTube(f),
    notify: async (m) => {
      f.notifications.push(m.content ?? String(m.embeds?.[0]?.title ?? ""));
    },
    now,
  };
  return { db, cfg, f, s, setClock: (d: Date) => (clock = d), dir };
}

async function only(db: Db) {
  const eps = await listEpisodes(db);
  assert.equal(eps.length, 1);
  return eps[0]!;
}

test("footage credits name every trailer source and skip an empty sources block", () => {
  const clips = [
    {
      provenance:
        'Official Steam trailer "Launch" for "Resident Evil 4" (app 1), 2.4s at 10.0s, muted; chosen for beat:0 by model (x)',
    },
    {
      provenance:
        'Official Steam trailer "Reveal" for "Resident Evil 7 Biohazard" (app 2), 2.4s at 10.0s, muted; chosen for beat:1 by model (x)',
    },
    {
      provenance:
        'Official trailer "RE Code Veronica" from the Capcom YouTube channel, publisher: Capcom (https://www.youtube.com/watch?v=abc), 2s at 5.0s, muted; chosen for beat:2 by model (x)',
    },
  ];
  const credit = footageCredits(
    goodScript({
      entries: [
        {
          rank: 1,
          game_title: "x",
          steam_search_term: "",
          year: 2020,
          platforms: "PC",
        },
      ],
    }),
    clips,
    undefined,
    "Capcom",
    "ranking",
  );
  assert.match(
    credit,
    /official Steam trailers, a few seconds each: Resident Evil 4, Resident Evil 7 Biohazard/,
  );
  assert.match(
    credit,
    /official Capcom YouTube channel \(https:\/\/www\.youtube\.com\/watch\?v=abc\)/,
  );
  const single = footageCredits(
    goodScript(),
    [clips[0]!],
    undefined,
    "Capcom",
    "news",
  );
  assert.match(
    single,
    /^\nFootage: Resident Evil 4 official trailer \(Capcom\), via Steam/,
  );
  assert.equal(footageCredits(goodScript(), [], undefined, undefined, "x"), "");
});

test("a picture story goes out only with safe pictures of it, and a Short with nothing to show is dropped and frees its slot", async () => {
  {
    // A picture story with nothing safe to show is dropped before upload.
    const { s, f, db } = await setup({}, { visual: "real_world_images" });
    await tick(s);
    const [ep] = await db.query<{ status: string; last_error: string }>(
      `SELECT status, last_error FROM episodes`,
    );
    assert.equal(ep?.status, "rejected");
    assert.match(ep!.last_error, /picture story with nothing safe to show/);
    assert.equal(f.uploads, 0);
    await db.close();
  }
  {
    // With illustrative stock for its real-world lines it goes out, credited.
    const { s, f, db } = await setup(
      {},
      { visual: "real_world_images", stock: 2 },
    );
    await tick(s);
    const [ep] = await db.query<{ status: string; assets_json: any }>(
      `SELECT status, assets_json FROM episodes`,
    );
    assert.equal(ep?.status, "published");
    assert.equal(ep!.assets_json.clips.filter((c: any) => c.stock).length, 2);
    assert.equal(f.uploads, 1);
    await db.close();
  }
  {
    const { s, f, db } = await setup({}, { media: 0 });
    await tick(s);
    const [ep] = await db.query<{ status: string; last_error: string }>(
      `SELECT status, last_error FROM episodes`,
    );
    assert.equal(ep?.status, "rejected");
    assert.match(ep!.last_error, /nothing worth showing/);
    assert.ok(
      f.notifications.some((n) => /Dropped/.test(n)),
      "Discord is told",
    );
    assert.equal(f.uploads, 0, "nothing was uploaded");
    await db.close();
  }
});

test("Free This Week runs on its day from Epic's own data as an official story, and only once a day", async () => {
  // Thursday 22 Oct 2026, 19:00 London: the 20:00 weekly slot is due.
  const { db, s, setClock } = await setup(
    {
      weeklyEnabled: true,
      newsSlots: [],
      breakingEnabled: false,
      evergreenEnabled: false,
      dailyTarget: 4,
    },
    {
      free: {
        now: [
          {
            title: "Bad Cheese",
            url: "https://store.epicgames.com/en-US/p/bad-cheese",
            until: "2026-10-29T15:00:00.000Z",
            originalPrice: "$19.99",
            description: "A cartoon horror game.",
            imageUrl: "https://cdn/x.jpg",
          },
        ],
        next: [],
      },
    },
  );
  setClock(new Date("2026-10-22T18:00:00Z"));
  const id = await maybeSelectWeekly(s);
  assert.ok(id, "selected");
  const [ep] = await db.query<{
    lane: string;
    story_json: any;
    slot_at: string;
  }>(`SELECT lane, story_json, slot_at FROM episodes`);
  assert.equal(ep!.lane, "free");
  assert.equal(ep!.story_json.items[0].sourceKind, "official");
  assert.match(ep!.story_json.items[0].summary, /normally costs \$19\.99/);
  assert.equal(new Date(ep!.slot_at).toISOString(), "2026-10-22T19:00:00.000Z");
  assert.equal(await maybeSelectWeekly(s), undefined, "not twice in a day");
  await db.close();
});

test("Release Radar hands the week's dated releases to the writer, and skips a thin week", async () => {
  const games = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"].map(
    (name, i) => ({
      name,
      appId: 100 + i,
      date: `2026-10-${20 + i}`,
      price: "$29.99",
      developer: "Studio",
    }),
  );
  {
    const { db, s, setClock } = await setup(
      {
        weeklyEnabled: true,
        newsSlots: [],
        breakingEnabled: false,
        evergreenEnabled: false,
      },
      { radar: games },
    );
    setClock(new Date("2026-10-19T18:00:00Z")); // Monday 19:00 London
    assert.ok(await maybeSelectWeekly(s));
    const [ep] = await db.query<{ lane: string; factcheck_json: any }>(
      `SELECT lane, factcheck_json FROM episodes`,
    );
    assert.equal(ep!.lane, "evergreen");
    assert.equal(ep!.factcheck_json.topic.format, "release_radar");
    assert.match(ep!.factcheck_json.brief, /Alpha \| out 2026-10-20/);
    await db.close();
  }
  {
    const { db, s, setClock } = await setup(
      {
        weeklyEnabled: true,
        newsSlots: [],
        breakingEnabled: false,
        evergreenEnabled: false,
      },
      { radar: games.slice(0, 2) },
    );
    setClock(new Date("2026-10-19T18:00:00Z"));
    assert.equal(await maybeSelectWeekly(s), undefined);
    await db.close();
  }
});

test("one tick takes a corroborated story all the way to published", async () => {
  const { db, f, s, dir } = await setup();
  const r = await tick(s);
  assert.equal(r.ran, true);
  const ep = await only(db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  assert.equal(ep.youtube_video_id, "vid_123");
  assert.equal(f.uploads, 1);
  // A Short's captions stay on disk: YouTube captions Shorts itself, and the quota pays for the deals Short.
  assert.equal(
    f.captionInserts,
    0,
    "a Short's SRT is not uploaded as a caption track",
  );
  assert.equal(ep.assets_json?.srt, "captions.srt");
  assert.equal(f.comments.length, 1, "the channel posts its first comment");
  assert.match(
    f.comments[0]!,
    /\? (Our take|Where we land|The short version|Bottom line|Our verdict): /,
  );
  assert.doesNotMatch(f.comments[0]!, /our read/i);
  assert.match(
    await fs.readFile(
      path.join(dir, "episodes", ep.id, "captions.srt"),
      "utf8",
    ),
    /^1\n\d\d:\d\d:\d\d,\d{3} --> /,
  );
  assert.equal(ep.story_json.corroborated, true);
  assert.ok(await fs.stat(path.join(dir, "episodes", ep.id, "short.mp4")));
  assert.ok(
    f.notifications.some((n) => n.startsWith("🎬")),
    "approval/preview notice sent",
  );
  assert.ok(
    f.notifications.some((n) => n.startsWith("✅")),
    "published notice sent",
  );

  // Daily target reached: a second tick does nothing new.
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1);
  assert.equal(f.uploads, 1);
});

test("timeout approval waits, then publishes; rumours never auto-approve", async () => {
  const { db, f, s, setClock } = await setup({
    approvalMode: "timeout",
    approvalTimeoutMinutes: 60,
  });
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "awaiting_approval");
  setClock(new Date("2026-10-16T12:30:00Z"));
  await tick(s);
  assert.equal((await getEpisode(db, ep.id))!.status, "awaiting_approval");
  setClock(new Date("2026-10-16T13:01:00Z"));
  await tick(s);
  ep = (await getEpisode(db, ep.id))!;
  assert.equal(ep.status, "published");
  assert.equal(ep.approved_by, "timeout");
  assert.equal(f.uploads, 1);
});

test("a story that fails fact-check twice is dropped, never voiced", async () => {
  const fail: FactCheck = {
    verdict: "fail",
    issues: [
      {
        quote: "early 2027",
        problem: "source says late 2027",
        severity: "blocker",
      },
    ],
    rumour_labelling_ok: true,
    summary: "Wrong date.",
  };
  const { db, s } = await setup({}, { factChecks: [fail, { ...fail }] });
  await tick(s);
  const eps = await listEpisodes(db);
  const rejected = eps.find((e) => e.status === "rejected")!;
  assert.ok(rejected, "first episode rejected");
  assert.equal(rejected.assets_json, null, "no narration was paid for");
  assert.match(rejected.last_error ?? "", /late 2027/);
});

test("a news story whose sources give only a headline or teaser is dropped before writing", async () => {
  const { db, f, s } = await setup({ sourceMinChars: 600 });
  s.fetchArticle = async () => undefined;
  await tick(s);
  const rejected = (await listEpisodes(db)).find((e) => e.status === "rejected");
  assert.ok(rejected, "the thin story is rejected");
  assert.match(rejected!.last_error ?? "", /source too thin/);
  assert.equal(rejected!.script_json, null, "nothing was written from the headline");
  assert.ok(f.notifications.some((n) => n.startsWith("Dropped before writing")));

  // A source that says enough goes through as before.
  const ok = await setup({ sourceMinChars: 600 });
  await tick(ok.s);
  assert.equal((await only(ok.db)).status, "published");
});

test("rumour-only stories are skipped while rumours are disabled", async () => {
  const { db, s } = await setup({}, { pick: 0 });
  s.discover = async () =>
    clusterItems(
      [
        item(
          "Insider claims a new Halo reveal is coming next week",
          "Insider Gaming",
          "outlet",
          15,
          new Date("2026-10-16T12:00:00Z"),
        ),
      ],
      new Date("2026-10-16T12:00:00Z"),
    );
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 0);
});

test("a lost upload response is adopted from the channel instead of uploading twice", async () => {
  const { db, f, s } = await setup({}, { failUploadOnce: true });
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "uploading");
  assert.equal(ep.attempts, 1);
  assert.ok(ep.upload_session_uri, "session persisted before bytes moved");
  // Let the back-off elapse.
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  await tick(s);
  ep = (await getEpisode(db, ep.id))!;
  assert.equal(ep.status, "published");
  assert.equal(ep.youtube_video_id, "vid_from_lost_response");
  assert.equal(f.uploads, 0, "never re-uploaded");
  assert.equal(f.sessions, 1);
  const { quotaCalls } = await import("../src/lanes.ts");
  assert.equal(
    await quotaCalls(db, s.now(), "upload"),
    1,
    "the adopted upload is counted once",
  );
});

test("an expired session is cleared and a fresh one is used next attempt", async () => {
  const { db, f, s } = await setup();
  let calls = 0;
  s.youtube = () => {
    const yt = fakeYouTube(f);
    yt.uploadToSession = async () => {
      calls++;
      if (calls === 1) throw new SessionGone("gone");
      f.uploads++;
      return "vid_456";
    };
    return yt;
  };
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "uploading");
  assert.equal(ep.upload_session_uri, null);
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  await tick(s);
  ep = (await getEpisode(db, ep.id))!;
  assert.equal(ep.status, "published");
  assert.equal(f.sessions, 2);
  assert.equal(f.uploads, 1);
});

test("QA failures retry, then fail loudly", async () => {
  const { db, f, s } = await setup({ maxAttempts: 2 });
  s.technicalQa = async () => ({
    ok: false,
    problems: ["No audio stream."],
    probe: {
      width: 1080,
      height: 1920,
      durationSeconds: 30,
      hasAudio: false,
      videoCodec: "h264",
      fps: 30,
    },
    loudnessLufs: -14,
    blackSeconds: 0,
  });
  await tick(s);
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  await tick(s);
  const ep = (await listEpisodes(db)).find((e) => e.status === "failed")!;
  assert.ok(ep);
  assert.match(ep.last_error ?? "", /No audio stream/);
  assert.ok(f.notifications.some((n) => n.includes("Gave up on")));
  assert.equal(f.uploads, 0);
});

test("DRY_RUN goes end to end without touching YouTube", async () => {
  const { db, f, s } = await setup({ dryRun: true });
  s.youtube = () => {
    throw new Error("must not be called");
  };
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "published");
  assert.equal(ep.youtube_status, "dry_run");
  assert.equal(f.uploads, 0);
});

test("a second concurrent tick is a no-op", async () => {
  const { s } = await setup();
  const [a, b] = await Promise.all([tick(s), tick(s)]);
  assert.equal([a.ran, b.ran].filter(Boolean).length, 1);
});

const SINGLE_SOURCE_RUMOUR = (clock: Date) =>
  clusterItems(
    [
      item(
        "Insider claims a new Halo reveal is coming next week",
        "Insider Gaming",
        "outlet",
        15,
        clock,
      ),
    ],
    clock,
  );

test("a rumour two outlets carry goes out labelled under the lane's own mode; a single-source one waits for a human", async () => {
  const rumour = goodScript({
    is_rumour: true,
    hook: "Starfield's second expansion has reportedly slipped to early 2027.",
  });
  {
    // Xbox Wire and IGN both carry the report: timeout mode applies, and the Short is labelled.
    const { db, f, s, setClock } = await setup(
      {
        approvalMode: "timeout",
        approvalTimeoutMinutes: 60,
        includeRumours: true,
      },
      { script: rumour },
    );
    await tick(s);
    const ep = await only(db);
    assert.equal(ep.status, "awaiting_approval");
    assert.equal(ep.approval_mode, "timeout");
    setClock(new Date("2026-10-16T13:01:00Z"));
    await tick(s);
    assert.equal((await getEpisode(db, ep.id))!.status, "published");
    assert.equal(f.uploads, 1);
    await db.close();
  }
  {
    // One outlet's claim: a human decides, whatever the mode.
    const { db, f, s, setClock } = await setup(
      {
        approvalMode: "timeout",
        approvalTimeoutMinutes: 60,
        includeRumours: true,
      },
      { script: rumour },
    );
    s.discover = async () =>
      SINGLE_SOURCE_RUMOUR(new Date("2026-10-16T12:00:00Z"));
    await tick(s);
    const ep = await only(db);
    assert.equal(ep.status, "awaiting_approval");
    assert.equal(ep.approval_mode, "manual");
    setClock(new Date("2026-10-17T12:00:00Z"));
    await tick(s);
    assert.equal((await getEpisode(db, ep.id))!.status, "awaiting_approval");
    assert.equal(f.uploads, 0);
    await db.close();
  }
});

test("one rumour Short a day: a second story with rumour signals waits for tomorrow", async () => {
  const rumour = goodScript({
    is_rumour: true,
    hook: "Starfield's second expansion has reportedly slipped to early 2027.",
  });
  const { db, s, setClock } = await setup(
    {
      approvalMode: "auto",
      includeRumours: true,
      dailyTarget: 3,
      rumoursPerDay: 1,
    },
    { script: rumour },
  );
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1, "today's rumour is in");
  // A fresh report an hour later is left alone; a corroborated plain story is not.
  setClock(new Date("2026-10-16T13:00:00Z"));
  s.discover = async () =>
    clusterItems(
      [
        item(
          "Halo reveal reportedly set for next week, per two insiders",
          "VGC",
          "outlet",
          20,
          new Date("2026-10-16T13:00:00Z"),
        ),
        item(
          "Report: Halo reveal next week",
          "Eurogamer",
          "outlet",
          30,
          new Date("2026-10-16T13:00:00Z"),
        ),
      ],
      new Date("2026-10-16T13:00:00Z"),
    );
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1, "the second rumour waits");
  await db.close();
});

/** A different, corroborated story so the next selection has something new to pick. */
function freshStory(s: Services, now: Date) {
  s.discover = async () =>
    clusterItems(
      [
        item(
          "Hollow Knight Silksong expansion dated for December",
          "Nintendo Life",
          "outlet",
          20,
          now,
        ),
        item(
          "Silksong expansion dated for December by Team Cherry",
          "IGN",
          "outlet",
          40,
          now,
        ),
      ],
      now,
    );
}

test("a fatal upload error pauses story selection until it lapses or YouTube is reconnected", async () => {
  // A second slot (14:30 London = 13:30Z, due from 12:15Z) so selection can resume at 13:00Z.
  const { db, f, s, setClock } = await setup({
    dailyTarget: 3,
    newsSlots: ["13:00", "14:30"],
  });
  s.youtube = () => {
    const yt = fakeYouTube(f);
    yt.createSession = async () => {
      throw new FatalError("YouTube refresh token is invalid (invalid_grant)");
    };
    return yt;
  };
  await tick(s);
  assert.equal((await only(db)).status, "failed");
  assert.ok(f.notifications.some((n) => n.includes("Needs you")));
  assert.match(
    (await selectionPause(db, new Date("2026-10-16T12:05:00Z"))) ?? "",
    /invalid_grant/,
  );

  const later = new Date("2026-10-16T13:00:00Z");
  setClock(later);
  freshStory(s, later);
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1, "no new story while paused");

  await clearSelectionPause(db); // what a successful /oauth/callback does
  await tick(s);
  assert.equal(
    (await listEpisodes(db)).length,
    2,
    "selection resumes once reconnected",
  );
});

test("uncorroborated stories always wait for a human, even in auto mode", async () => {
  const { db, f, s } = await setup(
    { approvalMode: "auto", includeRumours: true },
    {
      script: goodScript({
        is_rumour: true,
        hook: "Starfield's second expansion has reportedly slipped to early 2027.",
      }),
    },
  );
  s.discover = async () =>
    SINGLE_SOURCE_RUMOUR(new Date("2026-10-16T12:00:00Z"));
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "awaiting_approval");
  assert.equal(ep.approval_mode, "manual");
  assert.equal(f.uploads, 0);
});

test("an unanswered manual approval expires after 48h and frees the daily slot", async () => {
  const { db, s, setClock } = await setup({
    approvalMode: "manual",
    dailyTarget: 1,
  });
  await tick(s);
  const first = await only(db);
  assert.equal(first.status, "awaiting_approval");
  const later = new Date("2026-10-18T12:30:00Z");
  setClock(later);
  freshStory(s, later);
  await tick(s);
  assert.equal((await getEpisode(db, first.id))!.status, "rejected");
  await tick(s); // the next run (10 minutes later) picks a new story
  assert.equal(
    (await listEpisodes(db)).length,
    2,
    "a new story was picked once the slot freed",
  );
});

test("timeout mode never starts a countdown when the Discord notice failed", async () => {
  const { db, s } = await setup({ approvalMode: "timeout" });
  s.notify = async () => false;
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "rendered");
  assert.match(ep.last_error ?? "", /Discord/);
});

test("a vision QA fail with no listed problems still blocks the upload", async () => {
  const { db, f, s } = await setup({ maxAttempts: 1 });
  s.visionQa = async () => ({
    verdict: "fail",
    problems: [],
    notes: "headline clipped",
  });
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "failed");
  assert.match(ep.last_error ?? "", /headline clipped/);
  assert.equal(f.uploads, 0);
});

test("timeout approval is held while the public URL is unreachable", async () => {
  const { db, f, s, setClock } = await setup(
    { approvalMode: "timeout", approvalTimeoutMinutes: 60 },
    { publicReachable: false },
  );
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "awaiting_approval");
  setClock(new Date("2026-10-16T14:00:00Z"));
  await tick(s);
  assert.equal(
    (await only(db)).status,
    "awaiting_approval",
    "held: nobody could have tapped Reject",
  );
  f.publicReachable = true;
  await tick(s);
  assert.equal((await only(db)).status, "published");
});

function breakingStory(s: Services, now: Date) {
  s.discover = async () =>
    clusterItems(
      [
        item(
          "Grand Theft Auto VI trailer 3 is out now",
          "Rockstar Newswire",
          "official",
          2,
          now,
        ),
        item(
          "GTA 6 trailer 3 just dropped and it is enormous",
          "IGN",
          "outlet",
          1,
          now,
        ),
        item(
          "Rockstar releases Grand Theft Auto VI trailer 3",
          "VGC",
          "outlet",
          1,
          now,
        ),
      ],
      now,
    );
}

test("the breaking lane fires on a huge fresh official story outside any news slot, with a short approval countdown", async () => {
  // 09:00 London: no news slot is due, but a massive official story landed minutes ago.
  const { db, f, s, setClock } = await setup({
    dailyTarget: 4,
    newsSlots: ["19:30"],
    approvalMode: "timeout",
    approvalTimeoutMinutes: 60,
    breakingApprovalMinutes: 20,
    breakingScoreMin: 40,
  });
  const at = new Date("2026-10-16T08:00:00Z");
  setClock(at);
  breakingStory(s, at);
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.lane, "news_breaking");
  assert.equal(ep.priority, 100);
  assert.equal(ep.status, "awaiting_approval");
  assert.ok(
    f.notifications.some((n) => n.startsWith("Breaking story picked")),
    "the owner is told a breaking Short is in production",
  );
  setClock(new Date("2026-10-16T08:25:00Z"));
  await tick(s);
  const done = await only(db);
  assert.equal(
    done.status,
    "published",
    "published after the 20-minute countdown",
  );
  assert.equal(
    done.publish_at,
    null,
    "breaking publishes immediately inside its window",
  );

  // The same franchise cannot fire again within the cooldown, even with a new story hash.
  setClock(new Date("2026-10-16T09:00:00Z"));
  s.discover = async () =>
    clusterItems(
      [
        item(
          "Grand Theft Auto VI trailer 3 breaks the internet",
          "Rockstar Newswire",
          "official",
          2,
          new Date("2026-10-16T09:00:00Z"),
        ),
        item(
          "GTA 6 trailer 3 record views",
          "IGN",
          "outlet",
          1,
          new Date("2026-10-16T09:00:00Z"),
        ),
      ],
      new Date("2026-10-16T09:00:00Z"),
    );
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1, "franchise cooldown holds");
});

/** Records every brief the news writer reads. */
function recordBriefs(s: Services): string[] {
  const briefs: string[] = [];
  const inner = s.llm;
  s.llm = {
    ...inner,
    structured: (async (req: { schema: unknown; content?: string }) => {
      if (req.schema === ScriptSchema) briefs.push(String(req.content ?? ""));
      return inner.structured(req as never);
    }) as Llm["structured"],
  } as Llm;
  return briefs;
}

test("DROP_ANGLE: an official trailer drop never races as breaking; it keeps the usual slot and gets one reframing idea", async () => {
  // Off: the same drop goes out at once as a breaking Short, as before.
  const off = await setup({
    dailyTarget: 4,
    newsSlots: ["10:00"],
    breakingScoreMin: 40,
  });
  const at = new Date("2026-10-16T08:00:00Z");
  off.setClock(at);
  breakingStory(off.s, at);
  const offBriefs = recordBriefs(off.s);
  await tick(off.s);
  assert.equal((await only(off.db)).lane, "news_breaking");
  assert.ok(!offBriefs.some((b) => b.includes(DROP_ANGLE_RULE)));

  // On, with no news slot due: nothing races.
  const wait = await setup({
    dailyTarget: 4,
    newsSlots: ["19:30"],
    breakingScoreMin: 40,
    dropAngle: true,
  });
  wait.setClock(at);
  breakingStory(wait.s, at);
  await tick(wait.s);
  assert.equal((await listEpisodes(wait.db)).length, 0, "no breaking Short");

  // On, with the 10:00 slot due (09:00Z, its lead time begun): the drop fills the usual slot, written to one idea.
  const on = await setup({
    dailyTarget: 4,
    newsSlots: ["10:00"],
    breakingScoreMin: 40,
    dropAngle: true,
  });
  on.setClock(at);
  breakingStory(on.s, at);
  const briefs = recordBriefs(on.s);
  await tick(on.s);
  const ep = await only(on.db);
  assert.equal(ep.lane, "news");
  assert.equal(ep.slot_at && new Date(ep.slot_at).toISOString(), "2026-10-16T09:00:00.000Z");
  assert.ok(briefs.length > 0 && briefs.every((b) => b.includes(DROP_ANGLE_RULE)));
});

test("SHORT_SKELETONS: a news Short is written to a structure, kept on the script for the next one; off, none", async () => {
  const off = await setup();
  const offBriefs = recordBriefs(off.s);
  await tick(off.s);
  const plain = await only(off.db);
  assert.equal(plain.status, "published", plain.last_error ?? "");
  assert.equal(plain.script_json?.skeleton, undefined);
  assert.ok(!offBriefs.some((b) => /This Short's structure/.test(b)));
  assert.deepEqual((await recentShapes(off.db, "other")).skeletons, [""]);

  const { db, s } = await setup({ shortSkeletons: true });
  const briefs = recordBriefs(s);
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  const structure = parseSkeleton(ep.script_json?.skeleton);
  assert.ok(structure, `stored "${ep.script_json?.skeleton}"`);
  assert.ok(briefs[0]!.includes("This Short's structure"));
  assert.ok(briefs[0]!.includes(structure.opening.rule));
  // The next Short's writer sees it among the newest structures.
  assert.deepEqual((await recentShapes(db, "other")).skeletons, [structure.key]);
});

// A Starfield Short written to the held-answer rules (plan, lean early, turn mid-way, answer after 60%).
const heldPlan: PayoffPlan = {
  angle: "verdict",
  question: "Is Starfield's expansion delay a bad sign?",
  answer: "No, Bethesda's past delays came back better, so this looks like a good sign.",
  answer_line: "That track record is why this delay looks like a good sign, not a red flag.",
  side: "not worried",
  verdict: "a good sign",
};
function heldScript(): Script {
  const base = goodScript();
  return {
    ...base,
    hook: "Starfield's second expansion just slipped to 2027, and I'm not worried.",
    beats: [
      { ...base.beats[0]!, narration: "Bethesda confirmed the move on Xbox Wire this morning, citing polish and performance on every platform." },
      { ...base.beats[1]!, narration: "The expansion was due this December, so that's a slip of at least three months." },
    ],
    pulse_take: {
      ...base.pulse_take,
      narration:
        "But Bethesda's last big delay came back in better shape than planned. That track record is why this delay looks like a good sign, not a red flag.",
    },
    loop_line: "Mark early 2027 and let them cook.",
    payoff: heldPlan,
  };
}

test("SHORT_PAYOFF_GATE: off changes nothing; check records the arm and the result and leaves the script alone", async () => {
  const off = await setup();
  const offBriefs = recordBriefs(off.s);
  await tick(off.s);
  const plain = await only(off.db);
  assert.equal(plain.status, "published", plain.last_error ?? "");
  assert.equal(plain.script_json?.payoff_gate, undefined);
  assert.ok(!offBriefs.some((b) => b.includes("Held answer")));

  // check, every Short in the gate's arm: the writer gets the rule; the plan-less draft is recorded as failing, unchanged.
  const chk = await setup({ shortPayoffGate: "check", shortPayoffShare: 1 });
  await tick(chk.s);
  const ep = await only(chk.db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  const rec = ep.script_json!.payoff_gate!;
  assert.equal(rec.arm, "gate");
  assert.equal(rec.mode, "check");
  assert.equal(rec.pass, false);
  assert.ok(rec.findings.some((f) => f.rule === "plan"));
  assert.equal(ep.script_json!.hook, goodScript().hook, "check never rewrites");
  const ev = await chk.db.query<{ detail: { arm: string; pass: boolean } }>(
    `SELECT detail FROM events WHERE kind = 'payoff_gate'`,
  );
  assert.equal(ev[0]?.detail.arm, "gate");

  // A script written to the rules passes, the cold read included.
  const good = await setup({ shortPayoffGate: "check", shortPayoffShare: 1 }, { payoffScripts: [heldScript()] });
  await tick(good.s);
  const passed = (await only(good.db)).script_json!.payoff_gate!;
  assert.deepEqual(passed.findings, []);
  assert.equal(passed.pass, true);
  assert.ok(passed.read && passed.answer_at! >= 0.6);

  // The control arm: measured on the plan-free rules, with no plan asked for.
  const ctl = await setup({ shortPayoffGate: "check", shortPayoffShare: 0 });
  const ctlBriefs = recordBriefs(ctl.s);
  await tick(ctl.s);
  const c = (await only(ctl.db)).script_json!.payoff_gate!;
  assert.equal(c.arm, "control");
  assert.ok(!c.findings.some((f) => f.rule === "plan"));
  assert.ok(ctlBriefs.length && !ctlBriefs.some((b) => b.includes("Held answer")));
});

test("SHORT_PAYOFF_GATE=fix: the draft goes back once with the reasons; a rewrite that fails its facts never costs the slot", async () => {
  const fix = await setup(
    { shortPayoffGate: "fix", shortPayoffShare: 1 },
    { payoffScripts: [goodScript(), heldScript()] },
  );
  await tick(fix.s);
  const ep = await only(fix.db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  const rec = ep.script_json!.payoff_gate!;
  assert.equal(rec.mode, "fix");
  assert.equal(rec.pass, true, JSON.stringify(rec.findings));
  assert.ok(rec.sent_back?.some((p) => /Fill in "payoff"/.test(p)));
  assert.equal(ep.script_json!.hook, heldScript().hook);

  // The rewrite fails the fact check: the first draft, whose facts passed, goes out with its note.
  const fall = await setup(
    { shortPayoffGate: "fix", shortPayoffShare: 1 },
    {
      payoffScripts: [goodScript(), heldScript()],
      factChecks: [
        { verdict: "pass", issues: [], rumour_labelling_ok: true, summary: "ok" },
        {
          verdict: "fail",
          issues: [{ quote: "let them cook", problem: "unsupported", severity: "blocker" }],
          rumour_labelling_ok: true,
          summary: "no",
        },
      ],
    },
  );
  await tick(fall.s);
  const kept = await only(fall.db);
  assert.equal(kept.status, "published", kept.last_error ?? "");
  assert.equal(kept.script_json!.hook, goodScript().hook);
  assert.equal(kept.script_json!.payoff_gate!.pass, false);
  const ev = await fall.db.query(`SELECT 1 FROM events WHERE kind = 'payoff_gate_fallback'`);
  assert.equal(ev.length, 1);
});

test("SHORT_PAYOFF_GATE: an answer that is only an absence is recorded under check and routed as thin under fix", async () => {
  const absent: Script = {
    ...heldScript(),
    payoff: {
      ...heldPlan,
      answer: "Bethesda hasn't said why, and nothing confirms a reason yet.",
      answer_line: "That track record is why this delay looks like a good sign, not a red flag.",
    },
  };
  const chk = await setup({ shortPayoffGate: "check", shortPayoffShare: 1 }, { payoffScripts: [absent] });
  await tick(chk.s);
  const ep = await only(chk.db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  assert.ok(ep.script_json!.payoff_gate!.findings.some((f) => f.rule === "absence_answer"));

  // fix: sent back once, still an absence after the rewrite, so the slot goes to the next story.
  const fix = await setup({ shortPayoffGate: "fix", shortPayoffShare: 1 }, { payoffScripts: [absent, absent] });
  await tick(fix.s);
  const dropped = await fix.db.query<{ status: string; last_error: string | null }>(
    `SELECT status, last_error FROM episodes`,
  );
  assert.ok(dropped.some((r) => r.status === "rejected" && /too thin/.test(r.last_error ?? "")), JSON.stringify(dropped));
});

const deskPlanFixture: DeskPlan = {
  angle:
    "The most interesting true thing is that Bethesda's last delay came back better, and it matters to Starfield players because this one may too.",
  mode: "verdict",
  kill: "none",
  kill_reason: "",
  source_gap: "",
};
function deskRead(overall: number): DeskRead {
  return {
    clarity: overall,
    hook: overall,
    payoff: overall,
    voice: overall,
    human: overall,
    overall,
    note: `The hook only restates the headline (scored ${overall}).`,
  };
}
const deskHook =
  "Starfield's second expansion slipped to early 2027, and that's familiar.";

test("SCRIPT_DESK: off changes nothing; check reads, records and leaves the script alone; the control arm is read once with no plan", async () => {
  const offSeen = { plans: [] as string[], reads: [] as string[] };
  const off = await setup({}, { deskSeen: offSeen });
  await tick(off.s);
  const plain = await only(off.db);
  assert.equal(plain.status, "published", plain.last_error ?? "");
  assert.equal(plain.script_json?.desk, undefined);
  assert.deepEqual(offSeen, { plans: [], reads: [] }, "off: no plan asked, no read paid for");

  // check, every covered Short in the desk's arm, a harsh read: recorded, the script exactly as written.
  const seen = { plans: [] as string[], reads: [] as string[] };
  const chk = await setup(
    { scriptDesk: "check", scriptDeskShare: 1 },
    { deskReads: [deskRead(2)], deskSeen: seen },
  );
  await tick(chk.s);
  const ep = await only(chk.db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  const rec = ep.script_json!.desk!;
  assert.equal(rec.arm, "desk");
  assert.equal(rec.mode, "check");
  assert.equal(rec.angle, deskPlanFixture.angle);
  assert.equal(rec.hold_mode, "verdict");
  assert.equal(rec.rounds.length, 1);
  assert.equal(rec.rounds[0]!.scores?.overall, 2);
  assert.equal(rec.stop, "check");
  assert.deepEqual(rec.calls, { judge: 1, rewrite: 0, check: 0 });
  assert.equal(ep.script_json!.hook, goodScript().hook, "check never rewrites");
  assert.ok(seen.plans.length >= 1 && seen.plans[0]!.includes("Editor's desk"), "the angle is asked in the writer's own call");
  assert.equal(seen.reads.length, 1);
  assert.ok(!seen.reads[0]!.includes(deskPlanFixture.angle), "the editor never sees the plan");
  const ev = await chk.db.query<{ detail: { arm: string; stop: string } }>(
    `SELECT detail FROM events WHERE kind = 'script_desk'`,
  );
  assert.equal(ev[0]?.detail.stop, "check");

  // The control arm: no plan asked for, one read for the calibration, nothing changed.
  const ctlSeen = { plans: [] as string[], reads: [] as string[] };
  const ctl = await setup({ scriptDesk: "fix", scriptDeskShare: 0 }, { deskReads: [deskRead(3)], deskSeen: ctlSeen });
  await tick(ctl.s);
  const c = await only(ctl.db);
  assert.equal(c.status, "published", c.last_error ?? "");
  assert.equal(c.script_json!.desk!.arm, "control");
  assert.equal(c.script_json!.desk!.rounds_used, 0);
  assert.equal(c.script_json!.hook, goodScript().hook);
  assert.equal(ctlSeen.plans.length, 0, "the control arm's writer sees what it always saw");
  assert.equal(ctlSeen.reads.length, 1);
});

test("SCRIPT_ROOM: off changes nothing; under on the control arm is recorded with no call and its script untouched", async () => {
  // The fake model throws on any room step's schema, so a room call here would fail the Short.
  const off = await setup({}, {});
  await tick(off.s);
  const plain = await only(off.db);
  assert.equal(plain.status, "published", plain.last_error ?? "");
  assert.equal(plain.script_json?.room, undefined);
  assert.equal(plain.script_json?.hook, goodScript().hook);
  const none = await off.db.query(`SELECT 1 FROM events WHERE kind = 'script_room'`);
  assert.equal(none.length, 0);

  const ctl = await setup({ scriptRoom: "on", scriptRoomShare: 0 }, {});
  await tick(ctl.s);
  const c = await only(ctl.db);
  assert.equal(c.status, "published", c.last_error ?? "");
  assert.equal(c.script_json?.room?.arm, "control");
  assert.ok(Object.values(c.script_json!.room!.calls).every((n) => n === 0));
  assert.equal(c.script_json?.hook, goodScript().hook);
});

test("SCRIPT_DESK=fix: a script under the bar is rewritten through the fact check and read again; a worse rewrite is never kept", async () => {
  const fix = await setup(
    { scriptDesk: "fix", scriptDeskShare: 1 },
    {
      deskReads: [deskRead(4), deskRead(8)],
      deskEdits: [{ edits: [{ find: goodScript().hook, replace: deskHook }] }],
    },
  );
  await tick(fix.s);
  const ep = await only(fix.db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  const rec = ep.script_json!.desk!;
  assert.equal(ep.script_json!.hook, deskHook, JSON.stringify(rec.rounds));
  assert.equal(rec.kept, 1);
  assert.equal(rec.cleared, true);
  assert.equal(rec.stop, "cleared");
  assert.deepEqual(rec.calls, { judge: 2, rewrite: 1, check: 1 });
  assert.match(rec.rounds[1]!.instruction!, /The hook only restates the headline \(scored 4\)/);

  // The rewrite reads worse: the script as written goes out.
  const worse = await setup(
    { scriptDesk: "fix", scriptDeskShare: 1, scriptDeskRounds: 1 },
    {
      deskReads: [deskRead(5), deskRead(4)],
      deskEdits: [{ edits: [{ find: goodScript().hook, replace: deskHook }] }],
    },
  );
  await tick(worse.s);
  const w = await only(worse.db);
  assert.equal(w.status, "published", w.last_error ?? "");
  assert.equal(w.script_json!.hook, goodScript().hook);
  assert.equal(w.script_json!.desk!.kept, 0);
  assert.equal(w.script_json!.desk!.stop, "rounds");

  // The rewrite fails its fact check: never kept, and no read is paid for it.
  const refused = await setup(
    { scriptDesk: "fix", scriptDeskShare: 1, scriptDeskRounds: 1 },
    {
      deskReads: [deskRead(4)],
      deskEdits: [{ edits: [{ find: goodScript().hook, replace: deskHook }] }],
      factChecks: [
        { verdict: "pass", issues: [], rumour_labelling_ok: true, summary: "ok" },
        {
          verdict: "fail",
          issues: [{ quote: "and that's familiar", problem: "unsupported", severity: "blocker" }],
          rumour_labelling_ok: true,
          summary: "no",
        },
      ],
    },
  );
  await tick(refused.s);
  const r = await only(refused.db);
  assert.equal(r.status, "published", r.last_error ?? "");
  assert.equal(r.script_json!.hook, goodScript().hook);
  assert.ok(r.script_json!.desk!.rounds[1]!.refused?.some((x) => /unsupported/.test(x)));
  assert.deepEqual(r.script_json!.desk!.calls, { judge: 1, rewrite: 1, check: 1 });
});

test("SCRIPT_DESK: a story the writer says can't carry a Short is recorded under check and takes the thin route under fix", async () => {
  const killed: Script = {
    ...goodScript(),
    desk_plan: { ...deskPlanFixture, kill: "promotion", kill_reason: "A sale with no question in it." },
  };
  const chk = await setup({ scriptDesk: "check", scriptDeskShare: 1 }, { deskScripts: [killed] });
  await tick(chk.s);
  const ep = await only(chk.db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  assert.equal(ep.script_json!.desk!.kill?.kind, "promotion");
  assert.equal(ep.script_json!.desk!.kill?.acted, false);

  const fixSeen = { plans: [] as string[], reads: [] as string[] };
  const fix = await setup({ scriptDesk: "fix", scriptDeskShare: 1 }, { deskScripts: [killed], deskSeen: fixSeen });
  await tick(fix.s);
  const rows = await fix.db.query<{ status: string; last_error: string | null }>(`SELECT status, last_error FROM episodes`);
  assert.ok(
    rows.some((x) => x.status === "rejected" && /too thin: editor's desk: A sale with no question in it\./.test(x.last_error ?? "")),
    JSON.stringify(rows),
  );
  assert.equal(fixSeen.reads.length, 0, "no read and no fact check are paid for a killed story");
  const ev = await fix.db.query(`SELECT 1 FROM events WHERE kind = 'desk_kill'`);
  assert.equal(ev.length, 1);
});

test("FIRST_COMMENT_STRICT: a Short gets its own closing question alone, or no comment at all", async () => {
  // Off: the default script ends on a statement, so the stock comment still goes out.
  const off = await setup();
  await tick(off.s);
  assert.equal(off.f.comments.length, 1);
  // On, no question of its own: nothing is posted and the skip is logged.
  const none = await setup({ firstCommentStrict: true, firstCommentQuestion: true });
  await tick(none.s);
  assert.equal((await only(none.db)).status, "published");
  assert.equal(none.f.comments.length, 0);
  const skipped = await none.db.query<{ detail: { why: string } }>(
    `SELECT detail FROM events WHERE kind = 'comment_skipped'`,
  );
  assert.equal(skipped[0]?.detail.why, "no question of its own");
  // On, a real closing question (a ranking too): that question alone, no stock tail.
  const q = "Would you put Halo 3 above Reach, or is that the wrong call?";
  const asked = await setup({ firstCommentStrict: true }, { script: goodScript({ loop_line: q }) });
  await tick(asked.s);
  assert.deepEqual(asked.f.comments, [q]);
  // A question carrying a link or a hashtag is not posted.
  const linked = await setup(
    { firstCommentStrict: true },
    { script: goodScript({ loop_line: "Is this the best Halo ever made? #halo #gaming" }) },
  );
  await tick(linked.s);
  assert.equal(linked.f.comments.length, 0);
});

test("SHORT_ARGUES_CHECK: a Short that only narrates its picture goes back to the writer once, then out with a note, never held", async () => {
  const flat = goodScript({
    hook: "Here is the new Starfield expansion trailer.",
    beats: [
      {
        narration: "You can see the new ship flying over a desert planet.",
        visual: { kind: "none", primary: "", secondary: "" },
      },
      {
        narration: "In this shot a crew walks into a city at night.",
        visual: { kind: "none", primary: "", secondary: "" },
      },
    ],
    pulse_take: {
      label: "",
      narration: "The trailer shows a big space station near the end.",
      on_screen: "",
    },
    loop_line: "Watch as the ship lands on the moon.",
    desk_question: "",
  });
  const checks = (db: Db) =>
    db.query<{ detail: { pass: boolean; problems: string[] } }>(
      `SELECT detail FROM events WHERE kind = 'argues_check'`,
    );

  const off = await setup({}, { script: flat });
  await tick(off.s);
  assert.equal((await only(off.db)).status, "published");
  assert.equal((await checks(off.db)).length, 0, "off: nothing checked or logged");

  const held = await setup({ shortArguesCheck: true }, { script: flat });
  const notices: string[] = [];
  const inner = held.s.notify;
  held.s.notify = async (m) => {
    notices.push(JSON.stringify(m));
    return inner(m);
  };
  await tick(held.s);
  const ep = await only(held.db);
  // Released under the lane's usual mode, never held for the owner.
  assert.equal(ep.status, "published", ep.last_error ?? "");
  assert.notEqual(ep.approval_mode, "manual");
  // Sent back to the writer once: the style warning is only logged after the second draft also missed.
  const warned = await held.db.query<{ detail: { problems: string[] } }>(
    `SELECT detail FROM events WHERE kind = 'style_warnings'`,
  );
  assert.ok(
    warned.some((w) => w.detail.problems.some((p) => /^Argues, not describes:/.test(p))),
    "the second miss goes on as a style warning",
  );
  const [c] = await checks(held.db);
  assert.equal(c!.detail.pass, false);
  assert.ok(c!.detail.problems.length >= 2);
  assert.ok(notices.some((n) => n.includes("Released with a note (argues, not describes)")));
  assert.ok(!notices.some((n) => n.includes("Held for you")));

  const fine = await setup({ shortArguesCheck: true });
  await tick(fine.s);
  assert.equal((await only(fine.db)).status, "published");
  assert.equal((await checks(fine.db))[0]!.detail.pass, true);
});

test("news Shorts are made for their slots and publish at the slot; a waiting episode never blocks the next one", async () => {
  // Slots at 13:00 and 14:30 London (12:00Z and 13:30Z). Clock 12:00Z: the 13:00 slot is due.
  const { db, s, setClock } = await setup({
    dailyTarget: 4,
    newsSlots: ["13:00", "14:30"],
    approvalMode: "manual",
    breakingEnabled: false,
    youtubePrivacy: "unlisted",
  });
  await tick(s);
  const first = await only(db);
  assert.equal(first.lane, "news");
  assert.equal(
    new Date(first.slot_at!).toISOString(),
    "2026-10-16T12:00:00.000Z",
  );
  assert.equal(
    first.status,
    "awaiting_approval",
    "manual mode waits for the owner",
  );

  // 12:20Z: the 14:30 slot (due from 12:15Z) is selected although the first episode is still waiting.
  const later = new Date("2026-10-16T12:20:00Z");
  setClock(later);
  freshStory(s, later);
  await tick(s);
  const eps = await listEpisodes(db);
  assert.equal(
    eps.length,
    2,
    "a waiting episode does not block production for the next slot",
  );
  const second = eps.find((e) => e.id !== first.id)!;
  assert.equal(
    new Date(second.slot_at!).toISOString(),
    "2026-10-16T13:30:00.000Z",
  );

  // Approving the second one schedules it for its slot rather than publishing early.
  await db.query(
    `UPDATE episodes SET status = 'approved', approved_by = 'owner' WHERE id = $1`,
    [second.id],
  );
  await tick(s);
  const scheduled = (await getEpisode(db, second.id))!;
  assert.equal(scheduled.status, "uploading");
  assert.equal(
    new Date(scheduled.publish_at!).toISOString(),
    "2026-10-16T13:30:00.000Z",
    "publishes at its slot",
  );
  assert.ok(
    scheduled.next_attempt_at &&
      new Date(scheduled.next_attempt_at).toISOString() ===
        "2026-10-16T13:30:00.000Z",
    "the unlisted upload itself waits for the slot",
  );
  // Nothing happens until the slot.
  setClock(new Date("2026-10-16T13:00:00Z"));
  await tick(s);
  assert.equal((await getEpisode(db, second.id))!.status, "uploading");
  setClock(new Date("2026-10-16T13:31:00Z"));
  await tick(s);
  assert.equal((await getEpisode(db, second.id))!.status, "published");
});

test("uploads draw on their own daily bucket: a busy shared pool no longer holds a Short back", async () => {
  const { db, s, f } = await setup({
    dryRun: false,
    approvalMode: "auto",
    breakingEnabled: false,
  });
  await quotaAdd(db, new Date("2026-10-16T12:00:00Z"), 9000);
  await tick(s);
  assert.equal((await only(db)).status, "published");
  assert.equal(f.uploads, 1);
  const { quotaCalls } = await import("../src/lanes.ts");
  assert.equal(
    await quotaCalls(db, new Date("2026-10-16T12:00:00Z"), "upload"),
    1,
    "one upload call counted",
  );
});

test("uploads are deferred to the next Pacific day when the day's upload calls are spent", async () => {
  const { db, s, setClock } = await setup({
    dryRun: false,
    approvalMode: "auto",
    breakingEnabled: false,
    uploadCallsPerDay: 3,
  });
  const { quotaCall } = await import("../src/lanes.ts");
  for (let k = 0; k < 3; k++)
    await quotaCall(db, new Date("2026-10-16T12:00:00Z"), "upload");
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "uploading", "the upload waits");
  assert.equal(
    new Date(ep.next_attempt_at!).toISOString(),
    "2026-10-17T07:00:00.000Z",
    "retried at midnight Pacific",
  );
  setClock(new Date("2026-10-17T07:05:00Z"));
  await tick(s);
  assert.equal((await only(db)).status, "published");
});

async function delayedEpisode(
  db: Db,
  cfg: Config,
  id: string,
  lane: string,
  plannedAt: Date,
) {
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, script_json, publish_at)
     VALUES ($1, $1, 'uploading', $2, $3, $4, $5)`,
    [
      id,
      JSON.stringify({
        headline: id,
        items: [],
        sources: ["IGN"],
        corroborated: true,
      }),
      lane,
      JSON.stringify(goodScript()),
      plannedAt,
    ],
  );
  const dir = path.join(cfg.dataDir, "episodes", id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "short.mp4"), "mp4");
}

test("the publishing hold stops uploads and survives a restart and a quota reset", async () => {
  const { setPublishHold } = await import("../src/lanes.ts");
  const { db, s, f, cfg, setClock } = await setup({
    dryRun: false,
    breakingEnabled: false,
  });
  await setPublishHold(db, true);
  await delayedEpisode(
    db,
    cfg,
    "ep_held",
    "evergreen",
    new Date("2026-10-16T18:00:00Z"),
  );
  await tick(s);
  assert.equal(f.uploads, 0);
  // A "restart" is a fresh pass over the same database; the next Pacific day resets the quota.
  setClock(new Date("2026-10-17T08:00:00Z"));
  await tick(s);
  await tick(s);
  assert.equal(f.uploads, 0, "still held");
  assert.equal((await getEpisode(db, "ep_held"))!.status, "uploading");
  await setPublishHold(db, false);
  setClock(new Date("2026-10-17T09:00:00Z"));
  await tick(s);
  assert.equal(f.uploads, 1, "released once the hold is off");
});

test("delayed Shorts get fresh, spaced slots instead of past times; stale news goes back to the owner", async () => {
  const { db, s, f, cfg } = await setup({
    dryRun: false,
    breakingEnabled: false,
    minUploadGapMinutes: 60,
  });
  const now = new Date("2026-10-16T12:00:00Z");
  for (const k of [1, 2, 3])
    await delayedEpisode(
      db,
      cfg,
      `ep_late_${k}`,
      "evergreen",
      new Date(now.getTime() - k * 3600_000),
    );
  await delayedEpisode(
    db,
    cfg,
    "ep_old_news",
    "news",
    new Date(now.getTime() - 20 * 3600_000),
  );
  await tick(s);
  const slots = (
    await db.query<{ id: string; publish_at: string }>(
      `SELECT id, publish_at FROM episodes WHERE id LIKE 'ep_late_%' ORDER BY publish_at`,
    )
  ).map((r) => new Date(r.publish_at).getTime());
  assert.equal(new Set(slots).size, 3, "three distinct slots");
  for (const t of slots)
    assert.ok(t >= now.getTime() + 15 * 60_000, "every slot is in the future");
  for (let k = 1; k < slots.length; k++)
    assert.ok(
      slots[k]! - slots[k - 1]! >= cfg.minUploadGapMinutes * 60_000,
      "spaced by the upload gap",
    );
  const news = (await getEpisode(db, "ep_old_news"))!;
  assert.equal(news.status, "awaiting_approval");
  assert.ok(f.notifications.some((n) => /may be out of date/.test(n)));
});

test("the fact-checker sees every card figure, and rankings get a final adjudication that can stop a wrong figure", async () => {
  const { cardText } = await import("../src/editorial/editorial.ts");
  assert.equal(
    cardText({
      kind: "price",
      primary: "$59.99",
      secondary: "on Steam",
      was: "$69.99",
      region: "US",
      items: ["£49.99", "€59.99"],
    } as never),
    "[price] $59.99 on Steam (was $69.99, region US, rows: £49.99; €59.99)",
  );
  assert.equal(
    cardText({
      kind: "timeline",
      primary: "Delayed",
      secondary: "",
      date_from: "2026-03",
      date_to: "2026-11",
    } as never),
    "[timeline] Delayed (from 2026-03, to 2026-11)",
  );
  // A ranking whose fact-check keeps failing is stopped, never published.
  const { db, s, f } = await setup({
    dryRun: false,
    evergreenEnabled: true,
    approvalMode: "auto",
    breakingEnabled: false,
  });
  f.factChecks = [
    {
      verdict: "fail",
      issues: [
        {
          quote: "released in 2019",
          problem: "the facts say 2020",
          severity: "blocker",
        },
      ],
      rumour_labelling_ok: true,
      summary: "wrong year",
    },
    {
      verdict: "fail",
      issues: [
        {
          quote: "released in 2019",
          problem: "the facts say 2020",
          severity: "blocker",
        },
      ],
      rumour_labelling_ok: true,
      summary: "still wrong",
    },
  ];
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, factcheck_json, slot_at)
     VALUES ('ep_rank', 'rank', 'selected', $1, 'evergreen', $2, $3)`,
    [
      JSON.stringify({
        headline: "Ranked",
        items: [],
        sources: ["Steam"],
        hasOfficial: true,
        corroborated: true,
      }),
      JSON.stringify({
        topic: {
          theme: "Halo",
          format: "ranking",
          reason: "r",
          criterion: "c",
          title_idea: "Halo Ranked",
          candidate_index: 0,
        },
      }),
      new Date("2026-10-16T18:00:00Z"),
    ],
  );
  await tick(s);
  const ep = (await getEpisode(db, "ep_rank"))!;
  assert.notEqual(ep.status, "published");
  assert.match(String(ep.last_error ?? ""), /fact-check still failing/);
  assert.equal(f.uploads, 0);
});

test("the go-live check keeps looking for days, hourly after the first two, and records when it saw the video public", async () => {
  const { db, s, f, setClock } = await setup({ youtubePrivacy: "public" });
  const { confirmPublished } = await import("../src/pipeline.ts");
  const { logEvent } = await import("../src/episodes.ts");
  await db.query(
    `INSERT INTO episodes (id, story_hash, story_json, status, lane, script_json, youtube_video_id, publish_at, updated_at)
     VALUES ('ep_late', 'late', '{"headline":"x","items":[]}', 'published', 'news', $1, 'vid_late', '2026-10-16T07:00:00Z', now())`,
    [JSON.stringify(goodScript())],
  );
  // Still processing five hours on, looked at ten minutes ago: left alone this tick.
  f.privacy = "processing";
  await logEvent(db, "ep_late", "public_pending", { was: "processing" });
  // The fake clock reads 12:00 on 16 Oct; the check was ten minutes before that.
  await db.query(
    `UPDATE events SET created_at = '2026-10-16T11:50:00Z' WHERE episode_id = 'ep_late'`,
  );
  await confirmPublished(s);
  const pend = await db.query(
    `SELECT 1 FROM events WHERE episode_id = 'ep_late' AND kind = 'public_pending'`,
  );
  assert.equal(pend.length, 1, "not re-checked within the hour");
  // An hour later it is checked again and found public: the time is recorded, and the first comment goes up.
  await db.query(
    `UPDATE events SET created_at = '2026-10-16T15:50:00Z' WHERE episode_id = 'ep_late'`,
  );
  f.privacy = "public";
  setClock(new Date("2026-10-16T17:00:00Z"));
  await confirmPublished(s);
  const [done] = await db.query<{ detail: { at?: string } }>(
    `SELECT detail FROM events WHERE episode_id = 'ep_late' AND kind = 'public_confirmed'`,
  );
  assert.equal(done?.detail?.at, "2026-10-16T17:00:00.000Z");
  assert.equal(
    f.comments.length,
    1,
    "the first comment waited for the video to be public",
  );
  await db.close();
});

test("the twin channel: a published Short gets a translated twin, voiced by ElevenLabs, uploaded in its language to the second login", async () => {
  const { db, f, s, setClock } = await setup({
    youtubePrivacy: "public",
    twinLanguage: "es",
    twinChannelId: "UCtwin",
    twinDelayMinutes: 30,
  });
  const accounts: string[] = [];
  const baseYoutube = s.youtube;
  s.youtube = (account = "") => {
    accounts.push(account);
    return baseYoutube();
  };
  const voiced: Array<{ text: string; provider?: string }> = [];
  const baseSynth = s.synthesise;
  s.synthesise = async (text, out, voice, opts) => {
    voiced.push({ text, provider: opts?.provider });
    return baseSynth(text, out, voice);
  };
  await tick(s);
  const parent = await only(db);
  assert.equal(parent.status, "published");
  // Fifteen minutes after the original is live, its twin is made.
  setClock(new Date("2026-10-16T12:30:00Z"));
  await db.query(
    `UPDATE episodes SET publish_at = '2026-10-16T12:05:00Z' WHERE id = $1`,
    [parent.id],
  );
  for (let i = 0; i < 4; i++) await tick(s);
  const twin = (await listEpisodes(db)).find((e) => e.lane === "twin");
  assert.ok(twin, "a twin episode exists");
  assert.equal(twin!.story_json.twin?.parent, parent.id);
  assert.equal(twin!.status, "published", twin!.last_error ?? "");
  assert.equal(
    twin!.approval_mode,
    "auto",
    "no second tap for a Short the owner already approved",
  );
  assert.match(twin!.script_json!.hook, /^La segunda expansión/);
  assert.equal(twin!.script_json!.twin?.parent_video, parent.youtube_video_id);
  assert.ok(
    voiced.some((v) => v.provider === "elevenlabs" && /expansión/.test(v.text)),
    "the twin is voiced by ElevenLabs from the Spanish text as written",
  );
  assert.ok(
    voiced.every(
      (v) => !/expansión/.test(v.text) || !/sesenta|veinte/.test(v.text),
    ),
    "no English number words in the Spanish narration",
  );
  assert.ok(accounts.includes("es"), "the twin uploads with the second login");
  assert.equal(f.uploads, 2);
  const up = f.resources.at(-1)!;
  assert.equal(up.snippet.defaultLanguage, "es");
  assert.match(up.snippet.title, /Starfield retrasa/);
  assert.match(up.snippet.description, /Versión en español/);
  // The twin does not count as one of the day's Shorts, and nothing is twinned twice.
  assert.equal(await countToday(db, "Europe/London"), 1);
  await tick(s);
  assert.equal(
    (await listEpisodes(db)).filter((e) => e.lane === "twin").length,
    1,
  );
  await db.close();
});

test("the desk experiment: a second voice asks the viewer's question before the take, stitched into one narration and captioned by name", async () => {
  const { db, f, s } = await setup({
    deskVoiceId: "voice_alice",
    deskVoiceName: "Alice",
    deskShare: 1,
  });
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "published");
  assert.deepEqual(
    f.voices,
    ["Liam", "Alice", "Liam"],
    "narrator, the desk partner's question, narrator",
  );
  const a = ep.assets_json!;
  assert.equal(a.desk?.voice.name, "Alice");
  assert.equal(a.desk?.question, "So is early 2027 a sign of trouble?");
  const text = a.words!.map((w) => w.text).join(" ");
  assert.match(
    text,
    /sign of trouble\? For us,/,
    "the question sits between the facts and the take",
  );
  for (let i = 1; i < a.words!.length; i++)
    assert.ok(a.words![i]!.start >= a.words![i - 1]!.start, "one timeline");
  const { segmentInputs } = await import("../src/pipeline.ts");
  const { buildSegments } = await import("../src/render/timeline.ts");
  const segs = buildSegments(
    segmentInputs(ep.script_json!, true),
    a.words!,
    a.durationSeconds!,
  );
  assert.deepEqual(
    segs.map((x) => x.kind),
    ["hook", "beat", "beat", "desk", "take", "loop"],
  );
  assert.match(
    await fs.readFile(
      path.join(episodeDirOf(s, ep.id), "captions.srt"),
      "utf8",
    ),
    /sign of trouble/,
  );
  await db.close();
});

test("outside the experiment's share, or with the desk off, a Short is voiced in one take", async () => {
  const { db, f, s } = await setup({
    deskVoiceId: "voice_alice",
    deskShare: 0,
  });
  await tick(s);
  const ep = await only(db);
  assert.equal(f.voices.length, 1);
  assert.equal(ep.assets_json!.desk, undefined);
  await db.close();
});

function episodeDirOf(s: Services, id: string): string {
  return path.join(s.cfg.dataDir, "episodes", id);
}

test("the narrator test: the test voice narrates its share of news Shorts, and Liam asks the desk question when Alice narrates", async () => {
  const { narratorFor } = await import("../src/pipeline.ts");
  const cfg = testConfig("x", {
    narratorTestVoiceId: "voice_alice",
    narratorTestVoiceName: "Alice",
    narratorTestShare: 0.5,
  });
  const ids = Array.from(
    { length: 200 },
    (_, i) => `ep_2026_${i.toString(16).padStart(6, "0")}`,
  );
  const alice = ids.filter((id) =>
    narratorFor(cfg, { id, lane: "news" }),
  ).length;
  assert.ok(alice > 70 && alice < 130, `about half: ${alice}`);
  assert.equal(
    narratorFor(cfg, { id: ids[0]!, lane: "evergreen" }),
    undefined,
    "rankings keep the usual narrator",
  );
  assert.equal(
    narratorFor(testConfig("x"), { id: ids[0]!, lane: "news" }),
    undefined,
    "off by default",
  );
  // In a Short Alice narrates with the desk on, the question is asked by the usual narrator, never by herself.
  const aliceId = ids.find((id) => narratorFor(cfg, { id, lane: "news" }))!;
  const { db, f, s } = await setup({
    narratorTestVoiceId: "voice_alice",
    narratorTestVoiceName: "Alice",
    narratorTestShare: 0.5,
    deskVoiceId: "voice_alice",
    deskVoiceName: "Alice",
    deskShare: 1,
    elevenLabsVoiceId: "voice_liam",
    narratorName: "Liam",
  });
  const { shortId } = await import("../src/lib/util.ts");
  void shortId;
  await db.query(
    `INSERT INTO episodes (id, story_hash, story_json, status, lane, script_json) VALUES ($1, $1, '{"headline":"x","items":[],"sources":[],"corroborated":true}', 'scripted', 'news', $2)`,
    [aliceId, JSON.stringify(goodScript())],
  );
  const ep = (await getEpisode(db, aliceId))!;
  const { advance } = await import("../src/pipeline.ts");
  await advance(s, ep);
  assert.deepEqual(f.voices, ["Alice", "Liam", "Alice"]);
  await db.close();
});

/** A ranking video already selected, its writer next. */
async function longEpisode(db: Db, id: string) {
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, priority, factcheck_json)
     VALUES ($1, $2, 'selected', $3, 'longform', 40, $4)`,
    [
      id,
      `long:${id}`,
      JSON.stringify({ hash: `long:${id}`, headline: `Long ${id}`, items: [] }),
      JSON.stringify({
        topic: {
          theme: "Open worlds",
          title_idea: "The best open worlds",
          criterion: "By how much there is to find",
        },
      }),
    ],
  );
}

/** The long-form writer, busy until the test lets it go (then it fails, as the fake knows no such script). */
function slowLongWriter(s: Services) {
  const base = s.llm;
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let started!: () => void;
  const writing = new Promise<void>((r) => (started = r));
  const w = { calls: 0, active: 0, most: 0, release, writing };
  s.llm = {
    structured: (async (opts: Parameters<Llm["structured"]>[0]) => {
      if (opts.schema !== LongformPlanSchema) return base.structured(opts);
      w.calls++;
      w.most = Math.max(w.most, ++w.active);
      started();
      try {
        await gate;
      } finally {
        w.active--;
      }
      throw new Error("the long-form writer stopped");
    }) as Llm["structured"],
  };
  return w;
}

test("a long video hours into its work never holds back a due Short", async () => {
  // 28 Oct 2026: a documentary remake held the tick from 15:31 and the 17:00 and 18:30 Shorts were missed.
  // (The long video counts towards the day's videos, so the target leaves room for the Short.)
  const { s, db, f } = await setup({ dailyTarget: 2 });
  await longEpisode(db, "long1");
  const writer = slowLongWriter(s);
  const long = tickLong(s);
  await writer.writing;
  // The news slot is due: the Short is written, voiced, rendered and uploaded while the long video is still busy.
  const r = await tick(s);
  assert.equal(r.ran, true);
  const short = (await listEpisodes(db)).find((e) => e.lane === "news");
  assert.equal(short?.status, "published");
  assert.equal(f.uploads, 1);
  // The Shorts tick left the long video to its own lane.
  assert.equal(writer.calls, 1);
  assert.equal((await getEpisode(db, "long1"))?.status, "selected");
  writer.release();
  assert.deepEqual(await long, { ran: true, episodes: ["long1"] });
  await db.close();
});

test("only one long video is worked on at a time", async () => {
  const { s, db } = await setup({ newsSlots: [] });
  await longEpisode(db, "long1");
  await longEpisode(db, "long2");
  const writer = slowLongWriter(s);
  const first = tickLong(s);
  const second = tickLong(s);
  await writer.writing;
  // The lane is held: a second run finds the lease taken and does nothing.
  assert.deepEqual(await second, { ran: false });
  assert.equal((await tick(s)).ran, true);
  assert.equal(writer.calls, 1);
  writer.release();
  await first;
  // Both were worked on, one after the other, never together.
  assert.equal(writer.calls, 2);
  assert.equal(writer.most, 1);
  const rows = await db.query<{ attempts: number }>(
    `SELECT attempts FROM episodes WHERE lane = 'longform' ORDER BY id`,
  );
  assert.deepEqual(
    rows.map((r) => r.attempts),
    [1, 1],
  );
  await db.close();
});

test("the long lane works the nearest slot first, an unscripted video due within hours ahead of the rest", async () => {
  // 30 Oct 2026: the weekly recap for 20:00 waited behind the Halo ranking's gather and missed its slot.
  const { s, db } = await setup({ newsSlots: [] });
  await longEpisode(db, "far");
  await longEpisode(db, "soon");
  await longEpisode(db, "none");
  const now = s.now().getTime();
  await db.query(`UPDATE episodes SET slot_at = $2 WHERE id = $1`, ["far", new Date(now + 30 * 3600_000)]);
  await db.query(`UPDATE episodes SET slot_at = $2 WHERE id = $1`, ["soon", new Date(now + 2 * 3600_000)]);
  const writer = slowLongWriter(s);
  const run = tickLong(s);
  await writer.writing;
  writer.release();
  assert.deepEqual(await run, { ran: true, episodes: ["soon", "far", "none"] });
  await db.close();
});

test("the retention test rides a news Short: announced once, recorded on the episode, checked on the draft, and the media-richness measure lands in qa_json", async () => {
  const { db, f, s } = await setup({ growthTests: true });
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  // The first news Short starts test 1 and takes variant A (the question gap); the owner hears once.
  assert.deepEqual(ep.assets_json?.test, {
    key: "hook_style",
    variant: "A",
    label: "question gap",
  });
  assert.equal(
    f.notifications.filter((n) => n.startsWith("Growth test 1 of 4 started"))
      .length,
    1,
  );
  // The fixture's hook is a statement, so the variant check sent the draft back; the second try is
  // accepted with a style warning that names the rule.
  const warnings = await db.query<{ detail: { problems: string[] } }>(
    `SELECT detail FROM events WHERE episode_id = $1 AND kind = 'style_warnings'`,
    [ep.id],
  );
  assert.ok(
    warnings.some((w) =>
      w.detail.problems.some((p) => /is a statement; this Short's rule is one answerable question/.test(p)),
    ),
    "the variant rule is checked on the draft",
  );
  // Every Short's plan is measured; the share is stored with its QA and reported under the target.
  const rich = (ep.qa_json as { media_rich?: { covered: number; own: number } })
    .media_rich;
  assert.ok(rich && rich.covered >= 0 && rich.covered <= 1, "media richness measured");
  assert.ok(rich!.own <= rich!.covered);
  const events = await db.query<{ detail: { covered: number } }>(
    `SELECT detail FROM events WHERE episode_id = $1 AND kind = 'media_rich'`,
    [ep.id],
  );
  assert.equal(events.length, 1);
  assert.equal(events[0]!.detail.covered, rich!.covered);
  if (rich!.covered < 0.85)
    assert.ok(
      f.notifications.some((n) => n.startsWith("🎞️") && /under the 85% target/.test(n)),
      "a line for the evening summary",
    );
  await db.close();
});

test("SHORTS_PER_DAY_MAX holds the day's later news slots and names the stories left waiting, once", async () => {
  const { db, f, s, setClock } = await setup({
    dailyTarget: 4,
    newsSlots: ["13:00", "14:30"],
    approvalMode: "manual",
    breakingEnabled: false,
    youtubePrivacy: "unlisted",
    shortsPerDayMax: 1,
  });
  await tick(s);
  const first = await only(db);
  assert.equal(first.lane, "news");
  // 12:20Z: the 14:30 slot is due, a fresh story is waiting, but the day's one news Short is made.
  const later = new Date("2026-10-16T12:20:00Z");
  setClock(later);
  freshStory(s, later);
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1, "the slot is held back");
  const held = f.notifications.filter((n) => n.startsWith("Shorts cap:"));
  assert.equal(held.length, 1);
  assert.match(
    held[0]!,
    /^Shorts cap: 1 news Short already today, the SHORTS_PER_DAY_MAX limit of 1, so the 14:30 slot was held back\. 1 story stayed on the shelf: "Hollow Knight Silksong expansion dated for December" \(score \d+\)\. Raise SHORTS_PER_DAY_MAX \(or set it to 0\) to allow more\.$/,
  );
  // The next tick that day stays quiet.
  setClock(new Date("2026-10-16T12:30:00Z"));
  await tick(s);
  assert.equal((await listEpisodes(db)).length, 1);
  assert.equal(f.notifications.filter((n) => n.startsWith("Shorts cap:")).length, 1);
  await db.close();
});

test("a slot with a launch run topic skips the editor and the freshness rule, and falls back to the editor with no source", async () => {
  const dir = await tmpDir();
  const runFile = path.join(dir, "run.json");
  const entry = (date: string, slot: string, q: string) => ({
    kind: "why",
    date,
    slot,
    question: q,
    title: q.replace(/\?$/, ""),
    game: "Grand Theft Auto VI",
    arc: "Announced; delayed; here.",
    angle: "The size is the map and the audio.",
    sources: [{ url: "https://www.rockstargames.com/newswire/a", source: "Rockstar", official: true }],
  });
  await fs.writeFile(
    runFile,
    JSON.stringify([
      entry("2026-11-03", "12:00", "Why does GTA 6 need 212 GB?"),
      entry("2026-11-03", "18:30", "Why does GTA 6 unlock in New Zealand first?"),
    ]),
  );
  const { db, f, s, setClock } = await setup({
    whyEnabled: true,
    whyDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    whySlots: ["12:00", "18:30"],
    whySlot: "12:00",
    whyFreshDays: 14,
    shortRunFile: runFile,
  });
  (s as unknown as { fetchArticle: unknown }).fetchArticle = async (url: string) =>
    url.includes("newswire")
      ? { title: "Pre-load", text: "Pre-load needs 212 GB.", url }
      : undefined;
  setClock(new Date("2026-11-03T10:30:00Z"));
  f.whyTopics = [];
  const a = await maybeSelectWhy(s);
  assert.ok(a);
  const ep = (await getEpisode(db, a!))!;
  assert.equal(ep.story_json.run, true);
  assert.equal(ep.story_json.why?.question, "Why does GTA 6 need 212 GB?");
  assert.equal(ep.story_json.gameHint, "Grand Theft Auto VI");
  assert.equal(ep.story_json.hasOfficial, true);
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-11-03T12:00:00.000Z");
  assert.equal(f.whyPrompts?.length ?? 0, 0, "no editor call");
  // The same game six hours later: the freshness rule would refuse it, the plan does not.
  setClock(new Date("2026-11-03T17:00:00Z"));
  const b = await maybeSelectWhy(s);
  assert.ok(b);
  assert.equal((await getEpisode(db, b!))!.story_json.why?.question, "Why does GTA 6 unlock in New Zealand first?");
  await db.close();
});

/** A Why pick for the fake editor. */
function whyTopic(game: string, question: string, index = 0): WhyTopic {
  return {
    candidate_index: index,
    question,
    title: question.replace(/\?$/, ""),
    game,
    wikipedia_title: game,
    arc: "Fans loved it; the studio moved on; it still sells.",
    angle: "The studio chose a new setting.",
    reason: "a loved game with a turn",
  };
}

test("two Why slots a day; a game used in the last 14 days is refused and the slot passes; the Short points to our long video", async () => {
  const { db, f, s, setClock } = await setup({
    whyEnabled: true,
    whyDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    whySlots: ["12:00", "18:30"],
    whySlot: "12:00",
    whyFreshDays: 14,
  });
  // Tuesday 3 Nov 2026 (GMT), 10:30: the noon Why slot's lead time has begun.
  setClock(new Date("2026-11-03T10:30:00Z"));
  f.whyTopics = [
    whyTopic("Grand Theft Auto: San Andreas", "Why did Rockstar never make a San Andreas sequel?"),
  ];
  const first = await maybeSelectWhy(s);
  assert.ok(first, "the noon slot gets a Why Short");
  const ep1 = (await getEpisode(db, first!))!;
  assert.equal(new Date(ep1.slot_at!).toISOString(), "2026-11-03T12:00:00.000Z");
  assert.deepEqual(ep1.story_json.why?.follow, { kind: "series" }, "no long video yet: the series");
  assert.equal(ep1.story_json.why?.arc, "Fans loved it; the studio moved on; it still sells.");
  assert.match(f.whyPrompts![0]!, /well-loved game/, "the editor sees the well-loved list");

  // A GTA documentary goes public; the evening slot's editor picks San Andreas again, twice: refused, the slot passes.
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, lane, youtube_video_id, publish_at)
     VALUES ('ep_doc', 'doc:gta', 'published', '{"headline":"x","items":[]}', $1, 'longform', 'DOCVIDEO123', '2026-11-01T19:00:00Z')`,
    [JSON.stringify({ runtime: "long", evergreen_format: "documentary", game_title: "Grand Theft Auto", youtube: { title: "Why GTA 6 Had to Go Back to Vice City" } })],
  );
  setClock(new Date("2026-11-03T17:00:00Z"));
  f.whyTopics = [
    whyTopic("Grand Theft Auto: San Andreas", "Why is CJ still loved?"),
    whyTopic("Grand Theft Auto: San Andreas", "Why is Grove Street still loved?"),
  ];
  assert.equal(await maybeSelectWhy(s), undefined);
  assert.equal(f.whyPrompts!.length, 3, "one retry with the reason, no more");
  assert.match(f.whyPrompts![1]!, /Games used recently \(never pick these\):\n- Grand Theft Auto: San Andreas/);
  assert.match(f.whyPrompts![2]!, /already had a Why Short in the last 14 days/);
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_passed'`)).length, 1);
  assert.equal(await maybeSelectWhy(s), undefined, "a passed slot is not retried every tick");
  assert.equal(f.whyPrompts!.length, 3);

  // Next day's noon slot: another GTA game is fine, and it points to the documentary.
  setClock(new Date("2026-11-04T10:30:00Z"));
  f.whyTopics = [whyTopic("Grand Theft Auto IV", "Why has Rockstar never remastered GTA 4?")];
  const third = await maybeSelectWhy(s);
  assert.ok(third);
  const ep3 = (await getEpisode(db, third!))!;
  assert.deepEqual(ep3.story_json.why?.follow, {
    kind: "documentary",
    title: "Why GTA 6 Had to Go Back to Vice City",
    videoId: "DOCVIDEO123",
    franchise: "GTA",
  });
  assert.doesNotMatch(
    f.whyPrompts![3]!.split("Questions covered recently")[0]!,
    /\d+\. Grand Theft Auto: San Andreas \(/,
    "the recent game is not offered again",
  );
  await db.close();
});

import { missedSlots } from "../src/outputwatch.ts";
import { parseGameDayCap as gameDayCapFor } from "../src/gamecap.ts";

const EVERY_DAY = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** Saturday 12 Dec 2026 (GMT), 17:00: the 18:30 Why slot's lead time has begun; the editor passes on every question. */
async function passedWhySlot(cfg: Partial<Config> = {}) {
  const t = await setup({
    whyEnabled: true,
    whyDays: EVERY_DAY,
    whySlots: ["12:00", "18:30"],
    whySlot: "12:00",
    whyFreshDays: 14,
    dailyTarget: 5,
    whyPassFallback: true,
    ...cfg,
  });
  t.setClock(new Date("2026-12-12T17:00:00Z"));
  await discoverTick(t.s);
  t.f.whyTopics = [];
  return t;
}

test("WHY_PASS_FALLBACK: a Why slot the editor passes on takes the usual news pick at the slot's time, once, and is not called missed", async () => {
  const { db, f, s, setClock } = await passedWhySlot();
  const id = await maybeSelectWhy(s);
  assert.ok(id, "the passed slot takes a news Short");
  const ep = (await getEpisode(db, id!))!;
  assert.equal(ep.lane, "news");
  assert.match(ep.story_json.headline, /Starfield/);
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z", "it goes out at the Why slot's time");
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_passed'`)).length, 1);
  const [fill] = await db.query<{ episode_id: string; detail: { made: boolean; kind: string; slot_at: string } }>(
    `SELECT episode_id, detail FROM events WHERE kind = 'why_pass_fill'`,
  );
  assert.equal(fill?.episode_id, id);
  assert.deepEqual([fill?.detail.made, fill?.detail.kind, fill?.detail.slot_at], [true, "news", "2026-12-12T18:30:00.000Z"]);
  assert.ok(f.notifications.some((n) => /18:30 slot empty .*goes out in it instead/.test(n)));
  // Tried once: the next tick neither asks the Why editor nor the news editor again.
  const whyCalls = f.whyPrompts?.length ?? 0;
  assert.equal(f.selections, 1);
  setClock(new Date("2026-12-12T17:05:00Z"));
  assert.equal(await maybeSelectWhy(s), undefined);
  assert.equal(f.whyPrompts?.length ?? 0, whyCalls);
  assert.equal(f.selections, 1);
  // The output watch counts the slot as made (src/outputwatch.ts reads slot_at).
  const taken = (await db.query<{ at: string }>(`SELECT slot_at AS at FROM episodes WHERE slot_at IS NOT NULL`)).map(
    (r) => new Date(r.at),
  );
  assert.deepEqual(
    missedSlots(["12:00", "18:30"], new Date("2026-12-12T13:00:00Z"), new Date("2026-12-12T19:00:00Z"), "Europe/London", taken),
    [],
  );
  await db.close();
});

test("WHY_FILL_RETRIES: a fallback pick that fails its own checks frees the slot for up to two more picks, then no more", async () => {
  const { db, s, setClock } = await passedWhySlot({ evergreenEnabled: true });
  // With the one fresh news story used, the retry falls to an evergreen ranking.
  (s as unknown as { discoverEvergreen: unknown }).discoverEvergreen = async () => [
    { name: "Resident Evil", source: "franchise seed" },
  ];
  const llm = s.llm;
  (s as unknown as { llm: unknown }).llm = {
    ...llm,
    structured: async (o: Parameters<typeof llm.structured>[0]) =>
      o.site !== "evergreen.topic"
        ? llm.structured(o)
        : {
            candidate_index: 0,
            format: "ranking",
            theme: "Resident Evil",
            title_idea: "Every Resident Evil Ranked",
            criterion: "How well each one scares",
            reason: "loved series",
          },
  };
  const first = await maybeSelectWhy(s);
  assert.ok(first, "the passed slot takes a fallback Short");
  // 12 Dec 2026: the Armored Core fallback failed its fact-check twice and was dropped, leaving 18:30 empty.
  await db.query(`UPDATE episodes SET status = 'rejected' WHERE id = $1`, [first]);
  setClock(new Date("2026-12-12T17:15:00Z"));
  const second = await maybeSelectWhy(s);
  assert.ok(second, "the freed slot gets one more fallback pick");
  assert.notEqual(second, first);
  assert.equal(new Date((await getEpisode(db, second!))!.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z");
  const fills = await db.query<{ detail: { made: boolean; passed: string } }>(
    `SELECT detail FROM events WHERE kind = 'why_pass_fill' ORDER BY created_at`,
  );
  assert.equal(fills.length, 2);
  assert.ok(fills.every((f) => f.detail.made));
  assert.equal(fills[1]!.detail.passed, fills[0]!.detail.passed, "the retry carries the original pass reason");
  // While the retry is still in production, nothing more is picked.
  setClock(new Date("2026-12-12T17:20:00Z"));
  assert.equal(await maybeSelectWhy(s), undefined);
  // The retry is dropped too: one last pick (WHY_FILL_RETRIES = 2), made or not, then the slot stays empty.
  await db.query(`UPDATE episodes SET status = 'failed' WHERE id = $1`, [second]);
  setClock(new Date("2026-12-12T17:25:00Z"));
  const third = await maybeSelectWhy(s);
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_pass_fill'`)).length, 3);
  if (third) await db.query(`UPDATE episodes SET status = 'rejected' WHERE id = $1`, [third]);
  setClock(new Date("2026-12-12T17:30:00Z"));
  assert.equal(await maybeSelectWhy(s), undefined);
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_pass_fill'`)).length, 3);
  await db.close();
});

test("WHY_FILL_RETRIES: a fallback that reached YouTube never frees its slot for another, even once failed", async () => {
  const { db, s, setClock } = await passedWhySlot({ evergreenEnabled: true });
  const first = await maybeSelectWhy(s);
  assert.ok(first);
  await db.query(`UPDATE episodes SET status = 'failed', youtube_video_id = 'YTFILL1' WHERE id = $1`, [first]);
  setClock(new Date("2026-12-12T17:15:00Z"));
  assert.equal(await maybeSelectWhy(s), undefined, "no second Short for a slot YouTube may still publish");
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_pass_fill'`)).length, 1);
  await db.close();
});

test("WHY_PASS_FALLBACK: a slot passed before a restart (no fallback tried yet) still gets its one fallback", async () => {
  const { db, f, s } = await passedWhySlot();
  // The code before the deploy passed the 18:30 slot: its try is spent and its why_passed line written.
  await db.query(`INSERT INTO settings (key, value) VALUES ('weekly_tried:why:2026-12-12T18:30:00.000Z', 'yes')`);
  await db.query(`INSERT INTO events (episode_id, kind, detail) VALUES (NULL, 'why_passed', $1)`, [
    JSON.stringify({ slot_at: "2026-12-12T18:30:00.000Z", reason: "its sources never say why" }),
  ]);
  const id = await maybeSelectWhy(s);
  assert.ok(id, "the passed slot falls back");
  assert.equal(f.whyPrompts?.length ?? 0, 0, "the Why editor is not asked again");
  assert.equal(new Date((await getEpisode(db, id!))!.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z");
  const [fill] = await db.query<{ detail: { passed: string } }>(`SELECT detail FROM events WHERE kind = 'why_pass_fill'`);
  assert.equal(fill!.detail.passed, "its sources never say why");
  await db.close();
});

test("WHY_PASS_FALLBACK through the tick's selection: the chain path and the Why seat both give the passed slot the news pick", async () => {
  // The chain path: no news slot due at 17:00, so the Why lane runs and falls back.
  const chain = await passedWhySlot({ breakingEnabled: false });
  const id = await maybeSelectNews(chain.s);
  assert.ok(id);
  const ep = (await getEpisode(chain.db, id!))!;
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z");
  assert.equal((await chain.db.query(`SELECT 1 FROM events WHERE kind = 'why_pass_fill'`)).length, 1);
  await chain.db.close();
  // The Why seat: both seats taken, the slot's one spare seat goes to its fallback Short and says so.
  const seat = await passedWhySlot({ breakingEnabled: false, whySlotSeat: true, maxProducing: 2 });
  for (const n of [1, 2])
    await seat.db.query(
      `INSERT INTO episodes (id, story_hash, status, story_json, lane) VALUES ($1, $2, 'scripted', '{"headline":"x","items":[]}', 'news')`,
      [`ep_busy${n}`, `busy:${n}`],
    );
  const seated = await maybeSelectNews(seat.s);
  assert.ok(seated);
  assert.equal(new Date((await getEpisode(seat.db, seated!))!.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z");
  const [ev] = await seat.db.query<{ detail: { fallback?: boolean } }>(
    `SELECT detail FROM events WHERE kind = 'why_seat' AND episode_id = $1`,
    [seated],
  );
  assert.equal(ev?.detail.fallback, true);
  await seat.db.close();
});

test("WHY_PASS_FALLBACK: a ready run spare goes first; with no news, an evergreen ranking without the capped game; spent retries fall back too", async () => {
  // A run spare, rendered and approved with no slot, takes the passed slot before any fresh Short is started.
  const dir = await tmpDir();
  const runFile = path.join(dir, "run.json");
  await fs.writeFile(runFile, "[]");
  const spare = await passedWhySlot({ shortRunFile: runFile });
  await spare.db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane) VALUES ('ep_spare', 'spare:ten', 'approved', $1, 'news')`,
    [JSON.stringify({ headline: "Ten facts about Hollow Knight", items: [], spare: { from: "2026-12-01" } })],
  );
  assert.equal(await maybeSelectWhy(spare.s), "ep_spare");
  assert.equal(new Date((await getEpisode(spare.db, "ep_spare"))!.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z");
  assert.equal(spare.f.selections ?? 0, 0, "no fresh news pick");
  await spare.db.close();

  // The news editor passes too: an evergreen ranking, with the capped game never offered.
  const ever = await passedWhySlot({ evergreenEnabled: true, gameDayCap: gameDayCapFor("Grand Theft Auto|GTA=0") });
  ever.f.pick = -1;
  (ever.s as unknown as { discoverEvergreen: unknown }).discoverEvergreen = async () => [
    { name: "Grand Theft Auto", source: "franchise seed" },
    { name: "Resident Evil", source: "franchise seed" },
  ];
  const offered: string[] = [];
  const llm = ever.s.llm;
  (ever.s as unknown as { llm: unknown }).llm = {
    ...llm,
    structured: async (o: Parameters<typeof llm.structured>[0]) => {
      if (o.site !== "evergreen.topic") return llm.structured(o);
      offered.push(String(o.content));
      return {
        candidate_index: 0,
        format: "ranking",
        theme: "Resident Evil",
        title_idea: "Every Resident Evil Ranked",
        criterion: "How well each one scares",
        reason: "loved series",
      };
    },
  };
  const ranking = await maybeSelectWhy(ever.s);
  assert.ok(ranking);
  const rep = (await getEpisode(ever.db, ranking!))!;
  assert.equal(rep.lane, "evergreen");
  assert.equal(new Date(rep.slot_at!).toISOString(), "2026-12-12T18:30:00.000Z");
  assert.equal(offered.length, 1);
  assert.doesNotMatch(offered[0]!.split("Covered")[0]!, /Grand Theft Auto/);
  await ever.db.close();

  // Every Why retry spent on picks that failed their checks: the slot still falls back once.
  const spent = await passedWhySlot();
  for (const n of [1, 2, 3])
    await spent.db.query(
      `INSERT INTO episodes (id, story_hash, status, story_json, lane, created_at)
       VALUES ($1, $2, 'rejected', '{"headline":"x","items":[],"gameHint":"Doom"}', 'news', '2026-12-12T16:30:00Z')`,
      [`ep_drop${n}`, `why:drop-${n}`],
    );
  const filled = await maybeSelectWhy(spent.s);
  assert.ok(filled);
  assert.equal(spent.f.whyPrompts?.length ?? 0, 0, "no more Why editor calls");
  const [fill] = await spent.db.query<{ detail: { passed: string } }>(`SELECT detail FROM events WHERE kind = 'why_pass_fill'`);
  assert.match(fill!.detail.passed, /failed their checks 3 times/);
  await spent.db.close();

  // A slot the 03:00 rule emptied for a breaking story stays empty, even once the Why retries are spent.
  const bumped = await passedWhySlot();
  await bumped.db.query(`INSERT INTO settings (key, value) VALUES ('weekly_tried:bumped:2026-12-12T18:30:00.000Z', 'yes')`);
  for (const n of [1, 2, 3])
    await bumped.db.query(
      `INSERT INTO episodes (id, story_hash, status, story_json, lane, created_at)
       VALUES ($1, $2, 'rejected', '{"headline":"x","items":[],"gameHint":"Doom"}', 'news', '2026-12-12T16:30:00Z')`,
      [`ep_drop${n}`, `why:drop-${n}`],
    );
  assert.equal(await maybeSelectWhy(bumped.s), undefined);
  assert.equal((await bumped.db.query(`SELECT 1 FROM episodes WHERE status <> 'rejected'`)).length, 0);
  assert.equal(bumped.f.selections ?? 0, 0);
  await bumped.db.close();
});

test("WHY_PASS_FALLBACK: a Why step that fails still falls back; WHY_PASS_FALLBACK=false keeps the old empty slot", async () => {
  const failing = await passedWhySlot();
  (failing.s as unknown as { discoverEvergreen: unknown }).discoverEvergreen = async () => {
    throw new Error("evergreen feed down");
  };
  const id = await maybeSelectWhy(failing.s);
  assert.ok(id, "the failed Why step gives way to the news pick");
  const [fill] = await failing.db.query<{ detail: { passed: string } }>(
    `SELECT detail FROM events WHERE kind = 'why_pass_fill'`,
  );
  assert.match(fill!.detail.passed, /the Why step failed: evergreen feed down/);
  await failing.db.close();

  const off = await passedWhySlot({ whyPassFallback: false });
  assert.equal(await maybeSelectWhy(off.s), undefined);
  assert.equal(off.f.selections ?? 0, 0, "no news pick");
  assert.equal((await off.db.query(`SELECT 1 FROM episodes`)).length, 0);
  assert.equal((await off.db.query(`SELECT 1 FROM events WHERE kind = 'why_pass_fill'`)).length, 0);
  await off.db.close();
});

test("WHY_PASS_FALLBACK: the game day cap, the day's target and the news editor's pass still leave the slot empty, with one line saying why", async () => {
  const reasonOf = async (db: Db) => {
    const rows = await db.query<{ detail: { made: boolean; why: string } }>(
      `SELECT detail FROM events WHERE kind = 'why_pass_fill'`,
    );
    assert.equal(rows.length, 1, "one line");
    assert.equal(rows[0]!.detail.made, false);
    assert.equal((await db.query(`SELECT 1 FROM episodes`)).length, 0, "nothing made");
    return rows[0]!.detail.why;
  };
  // Every fresh story names a game whose day is used up: the cap holds strictly, the news editor is not asked.
  const capped = await passedWhySlot({ gameDayCap: gameDayCapFor("Starfield=0") });
  assert.equal(await maybeSelectWhy(capped.s), undefined);
  assert.equal(capped.f.selections ?? 0, 0);
  assert.match(await reasonOf(capped.db), /used up/);
  await capped.db.close();
  // The day's Shorts target is met.
  const full = await passedWhySlot({ dailyTarget: 0, sprintExtra: 0 });
  assert.equal(await maybeSelectWhy(full.s), undefined);
  assert.match(await reasonOf(full.db), /target is already met/);
  await full.db.close();
  // The news editor passes on every story too.
  const pass = await passedWhySlot();
  pass.f.pick = -1;
  assert.equal(await maybeSelectWhy(pass.s), undefined);
  assert.equal(pass.f.selections, 1);
  assert.match(await reasonOf(pass.db), /news editor passed/);
  await pass.db.close();
});

test("one breaking Short a day: a second story waits for a news slot unless it scores BREAKING_BIG_SCORE", async () => {
  const { db, f, s, setClock } = await setup({
    dailyTarget: 6,
    newsSlots: ["23:30"],
    approvalMode: "timeout",
    approvalTimeoutMinutes: 60,
    breakingApprovalMinutes: 20,
    breakingScoreMin: 40,
    breakingPerDay: 1,
    breakingBigScore: 100000,
    breakingCooldownHours: 0,
  });
  const at = new Date("2026-10-16T08:00:00Z");
  setClock(at);
  breakingStory(s, at);
  await tick(s);
  assert.equal((await only(db)).lane, "news_breaking");
  // An hour later another huge official story, another franchise: today's breaking Short is made.
  const later = new Date("2026-10-16T09:00:00Z");
  setClock(later);
  s.discover = async () =>
    clusterItems(
      [
        item("Nintendo reveals The Legend of Zelda remake for Switch 2", "Nintendo", "official", 2, later),
        item("The Legend of Zelda remake revealed for Switch 2 by Nintendo", "IGN", "outlet", 1, later),
        item("Nintendo's Legend of Zelda remake is real and coming to Switch 2", "VGC", "outlet", 1, later),
      ],
      later,
    );
  await tick(s);
  assert.equal(
    (await listEpisodes(db)).filter((e) => e.lane === "news_breaking").length,
    1,
    "held: the second needs the big score",
  );
  const held = f.notifications.filter((n) => n.startsWith("Breaking: "));
  assert.equal(held.length, 1);
  assert.match(held[0]!, /was not rushed out, because today's breaking Short is already made and a second needs a score of 100000/);
  await tick(s);
  assert.equal(f.notifications.filter((n) => n.startsWith("Breaking: ")).length, 1, "one line a day");
  // With a bar it clears, the second goes.
  s.cfg.breakingBigScore = 1;
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.lane === "news_breaking").length, 2);
  await db.close();
});

// The weekly shape test (src/weeklytest.ts): the explainer week, then the round-up when no story qualifies.
async function weekShort(db: Db, id: string, game: string, headline: string, views: number, sources: string[]) {
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, script_json, youtube_video_id, publish_at)
     VALUES ($1, $1, 'published', $2, 'news', $3, $4, '2026-11-03T17:00:00Z')`,
    [
      id,
      JSON.stringify({
        headline,
        score: 80,
        sources,
        items: sources.map((s, i) => ({ url: `https://${s.toLowerCase().replace(/\W+/g, "")}.example/${id}${i}`, source: s, title: headline, summary: headline })),
      }),
      JSON.stringify(goodScript({ game_title: game, headline })),
      `vid_${id}`,
    ],
  );
  await db.query(`INSERT INTO video_metrics (episode_id, label, views) VALUES ($1, '72h', $2)`, [id, views]);
}

test("the weekly long video's explainer week makes one story, and a week with nothing to explain runs the round-up", async () => {
  const cfg = {
    weeklyEnabled: true,
    recapLong: true,
    longformEnabled: true,
    weeklyExplainedTest: true,
    recapDays: ["fri"],
    newsSlots: [],
    breakingEnabled: false,
    evergreenEnabled: false,
    demandCheck: false,
  };
  {
    const { db, s, f, setClock } = await setup(cfg);
    await weekShort(db, "ds", "Dark Souls 3", "Dark Souls 3 servers are shutting down indefinitely", 1100, ["Eurogamer", "PC Gamer", "Steam News"]);
    // Friday 6 Nov, 12:30 London: inside the explainer's 480-minute lead before the 20:00 slot.
    setClock(new Date("2026-11-06T12:30:00Z"));
    const id = await maybeSelectWeekly(s);
    assert.ok(id);
    const ep = await getEpisode(db, id!);
    assert.equal(ep!.lane, "longform");
    assert.equal((ep!.factcheck_json as any).explained, true);
    assert.ok(f.notifications.some((n) => /Weekly growth test started today/.test(n)));
    assert.ok(f.notifications.some((n) => /explainer week: the story is/.test(n)));
    await db.close();
  }
  {
    const { db, s, f, setClock } = await setup(cfg);
    // Five Shorts, each on one outlet: enough for the round-up, none strong enough to explain alone.
    for (const [i, g] of ["Alpha", "Bravo", "Charlie", "Delta", "Echo"].entries())
      await weekShort(db, `s${i}`, g, `${g} gets a patch`, 100 + i, ["IGN"]);
    setClock(new Date("2026-11-06T12:30:00Z"));
    const id = await maybeSelectWeekly(s);
    assert.ok(id);
    const ep = await getEpisode(db, id!);
    assert.equal((ep!.factcheck_json as any).recap, true);
    assert.ok(f.notifications.some((n) => /runs instead/.test(n)));
    const [row] = await db.query<{ value: string }>(`SELECT value FROM settings WHERE key = 'weekly_shape_test'`);
    const state = JSON.parse(row!.value);
    assert.equal(state.entries[0].arm, "roundup");
    assert.match(state.entries[0].fallback, /skipped as only 1 outlet/);
    await db.close();
  }
});

test("a Why pick dropped by its fact-check gets a fresh game for the same slot, at most twice", async () => {
  const { db, f, s, setClock } = await setup({
    whyEnabled: true,
    whyDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
    whySlots: ["12:00"],
    whySlot: "12:00",
    whyFreshDays: 14,
  });
  setClock(new Date("2026-11-03T10:30:00Z"));
  const games = ["Diablo II", "Half-Life 2", "Portal 2", "Skyrim"];
  for (const game of games.slice(0, 3)) {
    f.whyTopics = [whyTopic(game, `Why did ${game} last?`)];
    const id = await maybeSelectWhy(s);
    assert.ok(id, `${game} gets the slot`);
    assert.equal(new Date((await getEpisode(db, id!))!.slot_at!).toISOString(), "2026-11-03T12:00:00.000Z");
    assert.equal(await maybeSelectWhy(s), undefined, "no second pick while this one stands");
    await db.query(`UPDATE episodes SET status = 'rejected', created_at = '2026-11-03T10:30:00Z' WHERE id = $1`, [id]);
  }
  assert.match(f.whyPrompts!.at(-1)!, /Diablo II/, "the dropped games are named as off limits");
  f.whyTopics = [whyTopic(games[3]!, "Why did Skyrim last?")];
  assert.equal(await maybeSelectWhy(s), undefined, "two retries, then the slot passes");
});

/** A long ranking ready to render: its pictures in place, nothing left to fetch. */
async function longRankingReady(db: Db, cfg: Config) {
  const script = {
    ...goodScript(),
    runtime: "long",
    evergreen_format: "ranking",
    game_title: "Halo",
    headline: "Every Halo Campaign Ranked",
    youtube: { ...goodScript().youtube, thumb_text: "HALO 2 AT 5?" },
    entries: [
      { rank: 2, year: 2010, platforms: "Xbox", game_title: "Halo: Reach", steam_search_term: "Halo Reach" },
      { rank: 1, year: 2007, platforms: "Xbox", game_title: "Halo 3", steam_search_term: "Halo 3" },
    ],
  };
  const art = (file: string, beatIndex: number | undefined, game: string, kind = "screenshot") => ({
    file,
    kind,
    aspect: 16 / 9,
    beatIndex,
    sourceUrl: `https://example.com/${file}`,
    provenance: `IGDB ${kind} for "${game}" (2010), publisher material via igdb.com`,
  });
  const assets = {
    images: [
      art("assets/topic.jpg", undefined, "Halo Infinite", "hero"),
      art("entry_0/assets/reach.jpg", 0, "Halo: Reach"),
      art("entry_1/assets/a.jpg", 1, "Halo 3", "hero"),
      art("entry_1/assets/b.jpg", 1, "Halo 3"),
      art("entry_1/assets/c.jpg", 1, "Halo 3"),
      art("entry_1/assets/d.jpg", 1, "Halo 3"),
      art("entry_1/assets/rdr.jpg", 1, "Red Dead Redemption 2", "hero"),
    ],
    clips: [],
    filled: { before: 0, after: 0 },
    durationSeconds: 300,
    words: [],
    audio: "voice.mp3",
    captions: "captions.srt",
  };
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, script_json, assets_json, lane, slot_at)
     VALUES ('ep_long', 'h:long', 'voiced', '{"headline":"x","items":[]}', $1, $2, 'longform', '2026-10-20T19:00:00Z')`,
    [JSON.stringify(script), JSON.stringify(assets)],
  );
  await fs.mkdir(path.join(cfg.dataDir, "episodes", "ep_long"), { recursive: true });
}

test("under the hero rule a long video's thumbnails are posters of the right game, and a failed one gives way without blocking", async () => {
  const { db, s, f, cfg } = await setup({ visionQa: true });
  await longRankingReady(db, cfg);
  const seen: any[] = [];
  s.renderLong = async (input) => {
    seen.push(input);
    await fs.writeFile(input.outFile, "mp4");
    await fs.writeFile(input.posterFile, "jpg");
    await fs.writeFile(input.thumbFile, "main");
    for (const v of input.thumbVariants ?? []) await fs.writeFile(v.file, path.basename(v.file));
  };
  // The check fails the main thumbnail only; the repair replaces it.
  s.visionQa = async (_files, ctx) =>
    ctx.format === "thumbs"
      ? { verdict: "fail", problems: ["Frame 1: the crop cuts the hero's face in half"], notes: "" }
      : { verdict: "pass", problems: [], notes: "" };
  const ep = await getEpisode(db, "ep_long");
  const { advance } = await import("../src/pipeline.ts");
  await advance(s, ep!);
  assert.equal(seen.length, 1, "rendered once");
  const main = seen[0].thumb;
  assert.equal(main.layout, "poster");
  // The writer's cryptic words gave way to plain ones, and the words name no game, so the winner's art leads.
  assert.equal(main.headline, "ONLY ONE IS #1");
  assert.equal(main.imageFile, "entry_1/assets/a.jpg");
  assert.ok(seen[0].thumbVariants.every((v: any) => v.thumb.layout === "poster"));
  const files = [main.imageFile, ...seen[0].thumbVariants.map((v: any) => v.thumb.imageFile)];
  assert.equal(new Set(files).size, files.length, "every design has its own picture");
  assert.ok(!files.some((x: string) => /rdr/.test(x)), "never the other game's art");
  const after = await getEpisode(db, "ep_long");
  assert.equal(after!.status, "rendered", "a failed thumbnail never stops the video");
  const dir = path.join(cfg.dataDir, "episodes", "ep_long");
  assert.equal(await fs.readFile(path.join(dir, "thumb.jpg"), "utf8"), "thumb_hero_b.jpg");
  assert.deepEqual((after!.assets_json as any).thumbVariants, ["thumb_b.jpg", "thumb_c.jpg"]);
  assert.ok(f.notifications.some((n) => /failed the hero thumbnail, so the next picture replaced it/.test(n)));
  await db.close();
});

test("with THUMB_HERO_RULE off the thumbnails are the older designs", async () => {
  const { db, s, cfg } = await setup({ visionQa: false, thumbHeroRule: false });
  await longRankingReady(db, cfg);
  const seen: any[] = [];
  s.renderLong = async (input) => {
    seen.push(input);
    await fs.writeFile(input.outFile, "mp4");
    await fs.writeFile(input.posterFile, "jpg");
    await fs.writeFile(input.thumbFile, "main");
  };
  const { advance } = await import("../src/pipeline.ts");
  await advance(s, (await getEpisode(db, "ep_long"))!);
  assert.equal(seen.length, 1);
  assert.notEqual(seen[0].thumb.layout, "poster");
  assert.equal(seen[0].thumb.headline, "HALO 2 AT 5?");
  await db.close();
});

// Big stories (src/bigstories.ts), with the real headlines of 4 Nov 2026: no first-party feed, a full day, everything
// that stopped God of War's delay becoming a Short that evening.
function godOfWarDelay(s: Services, now: Date) {
  s.discover = async () =>
    clusterItems(
      [
        item("God of War Laufey delayed three months to May 2027, as Sony Santa Monica escapes a packed window", "Eurogamer", "outlet", 1, now),
        item("God of War Laufey Hit With Big Delay", "Polygon", "outlet", 1, now),
        item("God of War Laufey Delayed to May 2027", "IGN", "outlet", 1, now),
        item("God of War Laufey Delayed to May 2027", "Push Square", "outlet", 1, now),
        item("God of War Laufey pushed back to May 2027", "The Verge", "outlet", 1, now),
        item("God of War Laufey Delayed Until May 2027", "GameSpot", "outlet", 1, now),
        item("God of War Laufey delayed to next May", "VGC", "outlet", 1, now),
      ],
      now,
    );
}

test("a big story is made on a full day: no first-party feed, cap reached, breaking used, long video and all", async () => {
  const { db, f, s, setClock } = await setup({
    bigStoryMode: "make",
    dailyTarget: 2,
    shortsPerDayMax: 1,
    breakingPerDay: 0,
    breakingBigScore: 0,
    newsSlots: ["03:00"],
  });
  const at = new Date("2026-10-16T17:30:00Z");
  setClock(at);
  // The day already at its count: a news Short and a long video.
  for (const [id, lane] of [["n1", "news"], ["l1", "longform"]] as const)
    await db.query(
      `INSERT INTO episodes (id, story_hash, status, story_json, lane) VALUES ($1, $1, 'published', '{"headline":"x","items":[]}', $2)`,
      [id, lane],
    );
  godOfWarDelay(s, at);
  await tick(s);
  const eps = await listEpisodes(db);
  const big = eps.filter((e) => e.story_json.bigStory);
  assert.equal(big.length, 1, "made");
  assert.equal(big[0]!.lane, "news_breaking");
  assert.equal(big[0]!.story_json.bigStory?.key, "god-of-war|delay");
  assert.ok(big[0]!.story_json.items.length >= 6, "every outlet's article comes with it");
  assert.ok(f.notifications.some((n) => n.startsWith("Big story picked:")));
  // Not again, under any of its hashes.
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.story_json.bigStory).length, 1);
  const seen = await db.query<{ decision: string }>(
    `SELECT decision FROM seen_stories WHERE decision = 'big_story'`,
  );
  assert.ok(seen.length >= 1, "its splits will not come back through a news slot");
  await db.close();
});

test("report mode changes nothing and still says what it would have done", async () => {
  const { db, s, setClock } = await setup({
    bigStoryMode: "report",
    dailyTarget: 0,
    breakingEnabled: false,
    newsSlots: ["03:00"],
  });
  const at = new Date("2026-10-16T17:30:00Z");
  setClock(at);
  godOfWarDelay(s, at);
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.story_json.bigStory).length, 0);
  const ev = await db.query<{ detail: { reason: string } }>(
    `SELECT detail FROM events WHERE kind = 'big_story_held'`,
  );
  assert.equal(ev.length, 1);
  assert.match(ev[0]!.detail.reason, /BIG_STORY_MODE is report/);
  await db.close();
});

test("a story missed while the factory was down is made at the next chance, marked late", async () => {
  const { db, s, setClock } = await setup({ bigStoryMode: "make", newsSlots: ["03:00"] });
  const broke = new Date("2026-10-16T17:30:00Z");
  setClock(broke);
  godOfWarDelay(s, broke);
  // Discovery ran at the time; selection did not (paused: the factory was down, or restarting).
  const { discoverTick } = await import("../src/pipeline.ts");
  await discoverTick(s);
  const later = new Date("2026-10-17T07:30:00Z");
  setClock(later);
  s.discover = async () => [];
  await tick(s);
  const big = (await listEpisodes(db)).filter((e) => e.story_json.bigStory);
  assert.equal(big.length, 1);
  assert.ok((big[0]!.story_json.bigStory?.lateHours ?? 0) >= 13, "the writer is told it is hours old");
  await db.close();
});

test("the editor's pass on a big story is reported; on a huge one it is overruled", async () => {
  const { db, f, s, setClock } = await setup({ bigStoryMode: "make", bigStoryHuge: 100000, newsSlots: ["03:00"] });
  const at = new Date("2026-10-16T17:30:00Z");
  setClock(at);
  godOfWarDelay(s, at);
  f.pick = -1;
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.story_json.bigStory).length, 0);
  const ev = await db.query<{ detail: { reason: string } }>(
    `SELECT detail FROM events WHERE kind = 'big_story_held'`,
  );
  assert.ok(ev.some((e) => /the editor passed on it/.test(e.detail.reason)));
  // Same story, huge bar now cleared, a new three-hour bucket.
  s.cfg.bigStoryHuge = 1;
  setClock(new Date(at.getTime() + 3 * 3_600_000));
  godOfWarDelay(s, new Date(at.getTime() + 3 * 3_600_000));
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.story_json.bigStory).length, 1);
  await db.close();
});

test("a long video no longer uses up a slot's turn in the day's count", async () => {
  const { db, s, setClock } = await setup({ dailyTarget: 1, newsSlots: ["13:00"], breakingEnabled: false });
  const at = new Date("2026-10-16T12:00:00Z");
  setClock(at);
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane) VALUES ('l1', 'l1', 'published', '{"headline":"x","items":[]}', 'longform')`,
  );
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.lane === "news").length, 1);
  await db.close();
});

test("a planned Why on the story: no second Short from the big-story desk or from a news slot, under any hash", async () => {
  const { db, s, setClock } = await setup({
    bigStoryMode: "make",
    newsSlots: ["18:00"],
    breakingEnabled: false,
  });
  const file = path.join(s.cfg.dataDir, "run.json");
  await fs.writeFile(
    file,
    JSON.stringify([
      {
        kind: "why",
        date: "2026-10-17",
        slot: "12:00",
        question: "Why did God of War Laufey just lose three months?",
        title: "Why God of War Laufey Slipped to May 2027",
        game: "God of War Laufey",
        arc: "The date moved three months to May 2027.",
        angle: "Say only what the sources say.",
        sources: [{ url: "https://example.com/a", source: "IGN" }],
      },
    ]),
  );
  s.cfg.shortRunFile = file;
  const at = new Date("2026-10-16T17:30:00Z");
  setClock(at);
  godOfWarDelay(s, at);
  const { discoverTick } = await import("../src/pipeline.ts");
  await discoverTick(s);
  await tick(s);
  const eps = await listEpisodes(db);
  assert.equal(eps.length, 0, JSON.stringify(eps.map((e) => [e.lane, e.story_json.headline])));
  const ev = await db.query<{ detail: { action: string } }>(
    `SELECT detail FROM events WHERE kind = 'big_story'`,
  );
  assert.equal(ev[0]!.detail.action, "planned");
  await db.close();
});

test("an editor's repeat is never overruled, and the story is not asked about again for a day", async () => {
  const { db, f, s, setClock } = await setup({ bigStoryMode: "make", bigStoryHuge: 1, newsSlots: ["03:00"] });
  const at = new Date("2026-10-16T17:30:00Z");
  setClock(at);
  godOfWarDelay(s, at);
  f.pick = -1;
  f.passReason = "The only candidate repeats a story we already covered.";
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.story_json.bigStory).length, 0, "not forced");
  const calls = f.selections ?? 0;
  const next = new Date(at.getTime() + 4 * 3_600_000);
  setClock(next);
  godOfWarDelay(s, next);
  await tick(s);
  assert.equal((await listEpisodes(db)).filter((e) => e.story_json.bigStory).length, 0);
  assert.equal(f.selections ?? 0, calls, "no second editor call");
  await db.close();
});

/** A model that answers the friend pass with these edits and everything else as the usual fakes do. */
function withFriendEdits(s: Services, edits: Array<{ find: string; replace: string }>): string[] {
  const sites: string[] = [];
  const base = s.llm;
  s.llm = {
    structured: async (o: any) => {
      sites.push(o.site ?? "");
      return o.site === "friend.short" ? { edits } : base.structured(o);
    },
  } as Llm;
  return sites;
}

test("FRIEND_PASS: a settled Short gets its delivery pass, fact-checked again, and keeps the narrator's take", async () => {
  const { db, s } = await setup({ friendPass: ["shorts"] });
  const sites = withFriendEdits(s, [
    { find: "For us, Bethesda has delayed", replace: "{sighs} Honestly, I think Bethesda has delayed" },
  ]);
  await tick(s);
  const ep = await only(db);
  assert.equal(sites.filter((x) => x === "friend.short").length, 1);
  // The desk question rides in front of the take by the time the Short is voiced.
  assert.match(ep.script_json!.pulse_take.narration, /(?:^|\? )Honestly, I think Bethesda has delayed/);
  assert.equal(ep.script_json!.voice_tags?.[0]?.tag, "sighs");
  assert.equal(ep.script_json!.hook, goodScript().hook);
  const [ev] = await db.query<{ detail: { kept: boolean } }>(
    `SELECT detail FROM events WHERE episode_id = $1 AND kind = 'friend_pass'`,
    [ep.id],
  );
  assert.equal(ev!.detail.kept, true);
});

test("FRIEND_PASS: a pass that moves a fact is thrown away and the settled Short goes out as it was", async () => {
  const { db, s } = await setup({ friendPass: ["shorts"] });
  withFriendEdits(s, [
    { find: "For us, Bethesda has delayed big content before", replace: "Honestly, Bethesda has delayed big content 5 times before" },
  ]);
  await tick(s);
  const ep = await only(db);
  assert.ok(ep.script_json!.pulse_take.narration.endsWith(goodScript().pulse_take.narration));
  const [ev] = await db.query<{ detail: { kept: boolean; why: string[] } }>(
    `SELECT detail FROM events WHERE episode_id = $1 AND kind = 'friend_pass'`,
    [ep.id],
  );
  assert.equal(ev!.detail.kept, false);
  assert.match(ev!.detail.why.join(" "), /adds the figure 5/);
});

test("FRIEND_PASS off: no pass is asked for and the Short is as written", async () => {
  const { db, s } = await setup({ friendPass: [] });
  const sites = withFriendEdits(s, [{ find: "For us,", replace: "Honestly," }]);
  await tick(s);
  const ep = await only(db);
  assert.ok(!sites.includes("friend.short"));
  assert.ok(ep.script_json!.pulse_take.narration.endsWith(goodScript().pulse_take.narration));
});

// ---------------------------------- The GTA File (src/gtafile.ts), The Why as a serial and the length lanes (src/shortlengths.ts)

import { parseShortLengths } from "../src/shortlengths.ts";

/** What the editor and the writer were sent. */
function llmLog(s: Services) {
  const seen = { selection: [] as string[], script: [] as string[], system: [] as string[] };
  const inner = s.llm;
  s.llm = {
    ...inner,
    structured: (o: { schema: unknown; content?: unknown; system?: string }) => {
      if (o.schema === SelectionSchema) seen.selection.push(String(o.content ?? ""));
      if (o.schema === ScriptSchema) {
        seen.script.push(String(o.content ?? ""));
        seen.system.push(String(o.system ?? ""));
      }
      return inner.structured(o as never);
    },
  } as Llm;
  return seen;
}

const WHY_ON = {
  whyEnabled: true,
  whyDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  whySlots: ["12:00", "18:30"],
  whySlot: "12:00",
  breakingEnabled: false,
};

/** A two-part GTA File run file in the test's folder. */
async function gtaRun(dir: string): Promise<string> {
  const file = path.join(dir, "gta_file_run.json");
  const part = (n: number, date: string) => ({
    kind: "file",
    part: n,
    date,
    title: n === 1 ? "What launch week really changed" : "The map is hiding more than you think",
    question: `What does part ${n} change for you?`,
    angle: "Say only what the sources say.",
    recap: n === 1 ? "" : "Part 1 covered the download code in the box.",
    facts: ["Boxed copies contain a download code, not a disc (Rockstar Newswire)."],
    sources: [
      { url: "https://www.rockstargames.com/newswire/a", source: "Rockstar Newswire", official: true },
      { url: "https://www.example.com/b", source: "Outlet" },
    ],
  });
  await fs.writeFile(file, JSON.stringify([part(1, "2026-11-22"), part(2, "2026-11-23")]));
  return file;
}

test("The GTA File's slot takes the planned part through the Why writer; off, the slot is an ordinary Why", async () => {
  {
    const { s, db, f, dir, setClock } = await setup(WHY_ON);
    s.cfg.seriesGtaFileEnabled = true;
    s.cfg.seriesGtaFileRunFile = await gtaRun(dir);
    const seen = llmLog(s);
    setClock(new Date("2026-11-22T17:00:00Z")); // 17:00 London, before the 18:30 slot
    const id = await maybeSelectWhy(s);
    assert.ok(id, "the part fills the 18:30 Why slot; no slot is added");
    const ep = (await getEpisode(db, id!))!;
    assert.equal(ep.story_hash, "gtafile:1");
    assert.equal(ep.story_json.headline, "GTA VI File #1: What launch week really changed");
    assert.equal(ep.story_json.gtaFile?.part, 1);
    assert.equal(ep.story_json.gtaFile?.ownFootage, false);
    assert.equal(ep.story_json.why?.question, "What does part 1 change for you?");
    assert.equal(ep.story_json.why?.serial, undefined, "a part is not a numbered Why");
    assert.equal(new Date(ep.slot_at!).toISOString(), "2026-11-22T18:30:00.000Z");
    assert.equal(f.whyPrompts?.length ?? 0, 0, "no editor call");
    await tick(s);
    const done = (await getEpisode(db, id!))!;
    assert.match(done.script_json!.youtube.title, /^GTA VI File #1: /, "the plan's title pattern");
    assert.match(seen.script[0]!, /part 1 of "The GTA File"/);
    assert.match(seen.script[0]!, /- Boxed copies contain a download code/);
    assert.match(seen.script[0]!, /open with "GTA File, part 1\."/);
    assert.doesNotMatch(seen.script[0]!, /a new Why question lands every day/, "a part ends on its own question");
    // The next day picks up from the last: the callback quotes how part 1 went out.
    setClock(new Date("2026-11-23T17:00:00Z"));
    const id2 = await maybeSelectWhy(s);
    const ep2 = (await getEpisode(db, id2!))!;
    assert.equal(ep2.story_json.gtaFile?.part, 2);
    assert.match(ep2.story_json.gtaFile!.previous!, /^"GTA VI File #1: /);
    await db.close();
  }
  {
    // A day with no part planned: the slot goes to the Why editor, and the owner is told.
    const { s, db, f, dir, setClock } = await setup(WHY_ON);
    s.cfg.seriesGtaFileEnabled = true;
    s.cfg.seriesGtaFileRunFile = await gtaRun(dir);
    setClock(new Date("2026-11-24T17:00:00Z"));
    f.whyTopics = [];
    assert.equal(await maybeSelectWhy(s), undefined, "the fake editor passes");
    assert.equal(f.whyPrompts?.length, 1, "the editor was asked");
    assert.ok(f.notifications.some((n) => /The GTA File has no part planned/.test(n)));
    await db.close();
  }
  {
    // Off (the default): the planned part is never read and the editor picks as before.
    const { s, db, f, dir, setClock } = await setup(WHY_ON);
    s.cfg.seriesGtaFileRunFile = await gtaRun(dir);
    setClock(new Date("2026-11-22T17:00:00Z"));
    f.whyTopics = [];
    assert.equal(await maybeSelectWhy(s), undefined);
    assert.equal(f.whyPrompts?.length, 1);
    assert.equal((await listEpisodes(db)).length, 0);
    assert.ok(!f.notifications.some((n) => /GTA File/.test(n)));
    await db.close();
  }
});

test("a GTA File part opens on the owner's clip when the inbox has one, in the serial's 45-60 s band", async () => {
  const { s, db, dir, setClock } = await setup({
    ...WHY_ON,
    whySerialEnabled: true,
    whyTargetSeconds: { min: 45, max: 60 },
  });
  s.cfg.seriesGtaFileEnabled = true;
  s.cfg.seriesGtaFileRunFile = await gtaRun(dir);
  const root = path.join(dir, "gameplay");
  const clipDir = path.join(root, "inbox", "c1");
  await fs.mkdir(clipDir, { recursive: true });
  await fs.writeFile(path.join(clipDir, "clip.mp4"), "mp4");
  await fs.writeFile(
    path.join(clipDir, "meta.json"),
    JSON.stringify({ id: "c1", status: "published", clip: { file: "clip.mp4", seconds: 40 }, review: { at: "", keep: true, reason: "x", game: "Grand Theft Auto VI" } }),
  );
  s.cfg.gameplayRoot = root;
  const seen = llmLog(s);
  const asked: string[] = [];
  s.ownClips = async (game, franchise, d, targets, max) => {
    asked.push(`${game}|${franchise}|${targets.map((t) => t.key).join(",")}|${max}`);
    await fs.writeFile(path.join(d, "own_0.mp4"), "mp4");
    return [
      {
        kind: "clip",
        file: "own_0.mp4",
        sourceUrl: "own:clip.mp4",
        provenance: "Pulse's own gameplay capture of Grand Theft Auto VI (clip.mp4), 6s at 3.0s, with game sound",
        durationSeconds: 6,
        audio: true,
      },
    ] as never;
  };
  setClock(new Date("2026-11-22T17:00:00Z"));
  const id = await maybeSelectWhy(s);
  await tick(s);
  const [ep] = await db.query<{ story_json: any; assets_json: any }>(`SELECT story_json, assets_json FROM episodes WHERE id = $1`, [id]);
  assert.equal(ep!.story_json.gtaFile.ownFootage, true);
  assert.deepEqual(asked, ["Grand Theft Auto VI|GTA VI|hook|1"], "one clip of the game the inbox names, for the hook");
  const first = ep!.assets_json.clips[0];
  assert.equal(first.role, "hook");
  assert.match(first.provenance, /own gameplay capture/);
  assert.match(seen.system[0]!, /Write a 45-60 second vertical Short script \(117-156 spoken words/);
  assert.match(seen.script[0]!, /opens on the owner's own GTA VI gameplay/);
  assert.match(seen.script[0]!, /It runs 45 to 60 seconds/);
  await db.close();
});

test("The Why as a serial: numbered, 45-60 s, home shelf only in a home slot; off, the Why lane is as before", async () => {
  const pick = (game: string) => ({
    candidate_index: 0,
    question: `Why does ${game} still matter?`,
    title: `Why ${game} still matters`,
    game,
    wikipedia_title: game,
    arc: "Loved; turned; still loved.",
    angle: "Because of its design.",
    reason: "r",
  });
  {
    const { s, db, f, setClock } = await setup({
      ...WHY_ON,
      whySerialEnabled: true,
      whyTargetSeconds: { min: 45, max: 60 },
      whyHomeShare: 1,
    });
    const seen = llmLog(s);
    setClock(new Date("2026-11-22T10:30:00Z"));
    f.whyTopics = [pick("Resident Evil 4")];
    const id = await maybeSelectWhy(s);
    assert.ok(id);
    const ep = (await getEpisode(db, id!))!;
    assert.deepEqual(ep.story_json.why?.serial, { number: 1, home: true });
    const list = f.whyPrompts![0]!;
    assert.match(list, /\(home shelf/);
    assert.doesNotMatch(list, /well-loved game/, "a home slot offers only the shelf");
    assert.doesNotMatch(list, /Half-Life|Zelda/);
    await tick(s);
    assert.match(seen.script[0]!, /This is The Why #1, Pulse's numbered daily series/);
    assert.match(seen.system[0]!, /Write a 45-60 second vertical Short script \(117-156 spoken words/);
    await db.close();
  }
  {
    const { s, db, f, setClock } = await setup(WHY_ON);
    const seen = llmLog(s);
    setClock(new Date("2026-11-22T10:30:00Z"));
    f.whyTopics = [pick("Half-Life 2")];
    const id = await maybeSelectWhy(s);
    const ep = (await getEpisode(db, id!))!;
    assert.equal(ep.story_json.why?.serial, undefined);
    assert.match(f.whyPrompts![0]!, /well-loved game/);
    await tick(s);
    assert.doesNotMatch(seen.script[0]!, /The Why #/);
    assert.match(seen.system[0]!, /Write a 25-40 second vertical Short script/);
    await db.close();
  }
});

test("with SHORT_LENGTHS off the writer is briefed exactly as before; on, news Shorts get 22-35 seconds", async () => {
  {
    const { s, db } = await setup();
    const seen = llmLog(s);
    await tick(s);
    assert.match(seen.system[0]!, /Write a 25-40 second vertical Short script \(70-100 spoken words/);
    assert.doesNotMatch(seen.script[0]!, /Pulse's daily/);
    await db.close();
  }
  {
    const { s, db } = await setup({ shortLengths: parseShortLengths("news=22-35") });
    const seen = llmLog(s);
    await tick(s);
    assert.match(seen.system[0]!, /Write a 22-35 second vertical Short script \(57-91 spoken words/);
    await db.close();
  }
});

test("an every-game Short is off by default; switched on, it takes its slot and is written from IGDB's roster", async () => {
  const { maybeSelectEveryGame, advance } = await import("../src/pipeline.ts");
  const { EveryGameShortSchema } = await import("../src/editorial/everygame.ts");
  const { db, s, dir } = await setup({ evergreenEnabled: false, breakingEnabled: false });
  // The plan: one series, switched on, its Short an hour ahead of the fixtures' clock (13:00 in London).
  const plan = path.join(dir, "everygame.json");
  const entry = {
    series: "Halo",
    on: true,
    title: "The Story of Every Halo Game",
    angle: "a",
    short_video: { date: "2026-10-16", slot: "14:00", title: "The Story of Every Halo Game in 60 Seconds" },
  };
  await fs.writeFile(plan, JSON.stringify([entry]));
  const games: Array<[string, string, string[], number]> = [
    ["Halo: Combat Evolved", "2001-11-15", ["XBOX"], 0],
    ["Halo 2", "2004-11-09", ["XBOX"], 0],
    ["Halo 3", "2007-09-25", ["X360"], 0],
    ["Halo 3: ODST", "2009-09-22", ["X360"], 4],
    ["Halo: Reach", "2010-09-14", ["X360"], 0],
    ["Halo 4", "2012-11-06", ["X360"], 0],
    ["Halo Infinite", "2021-12-08", ["XONE", "PC"], 0],
    ["Halo: The Master Chief Collection", "2014-11-11", ["XONE"], 3],
  ];
  s.igdbSeries = async () =>
    games.map(([name, date, platforms, type], id) => ({
      id,
      name,
      date,
      year: Number(date.slice(0, 4)),
      type,
      edition: false,
      platforms,
      allPlatforms: platforms,
      ratings: 500,
      screenshots: 5,
    }));
  // The setting is off: the plan is never read.
  s.cfg.everyGameFile = plan;
  assert.equal(await maybeSelectEveryGame(s), undefined);
  s.cfg.everyGameEnabled = true;
  const id = await maybeSelectEveryGame(s);
  assert.ok(id, "selected for its slot");
  let ep = (await getEpisode(db, id!))!;
  assert.equal(ep.lane, "evergreen");
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-10-16T13:00:00.000Z");
  const job = (ep.factcheck_json as unknown as { every_game: { roster: { entries: Array<{ title: string }> } } }).every_game;
  assert.deepEqual(
    job.roster.entries.map((e) => e.title),
    ["Halo: Combat Evolved", "Halo 2", "Halo 3", "Halo 3: ODST", "Halo: Reach", "Halo 4", "Halo Infinite"],
    "the collection is a bundle; the roster is the games",
  );
  assert.equal(await maybeSelectEveryGame(s), undefined, "one Short per planned slot");
  // The writer's Short, kept to the roster: the script carries each beat's year and hardware from the roster.
  const lines: Record<string, string> = {
    "Halo: Combat Evolved": "Combat Evolved made you believe in console shooters.",
    "Halo 2": "I'd argue Halo 2 is the one that built Xbox Live.",
    "Halo 3": "Everyone loves Halo 3, and for once I agree.",
    "Halo 3: ODST": "ODST swapped the super soldier for rain and jazz.",
    "Halo: Reach": "Reach told you the ending first and still hurt.",
    "Halo 4": "For me, Halo 4 looked better than it played.",
    "Halo Infinite": "Halo Infinite finally opened the ring up.",
  };
  const base = s.llm;
  let writes = 0;
  s.llm = {
    structured: (async (o: Parameters<Llm["structured"]>[0]) => {
      if (o.schema !== (EveryGameShortSchema as unknown)) return base.structured(o);
      writes++;
      return {
        hook: "You know Master Chief. Here are all 7 Halo games.",
        entries: Object.entries(lines).map(([game_title, line]) => ({
          game_title,
          line,
          caption: "THE ONE",
          footage: { want: "gameplay", keywords: [game_title] },
        })),
        payoff: {
          label: "THE TAKE",
          narration: "Seven games, and the first three still set the bar. I'd take that run over most series.",
          on_screen: "The first three set the bar",
        },
        loop_line: "Now you know more than Master Chief does.",
        youtube: {
          title: "The Story of Every Halo Game in 60 Seconds",
          description: "Every Halo game in release order, one line each.",
          tags: ["halo"],
        },
        claims: [],
      };
    }) as Llm["structured"],
  };
  await advance(s, ep);
  ep = (await getEpisode(db, id!))!;
  assert.equal(ep.status, "scripted", ep.last_error ?? "");
  const events = await db.query<{ data: { problems?: string[] } }>(`SELECT detail AS data FROM events WHERE episode_id = $1 AND kind = 'style_warnings'`, [id]);
  assert.deepEqual(events.flatMap((e) => e.data.problems ?? []), []);
  assert.equal(writes, 1, "a draft that passes is written once");
  const script = ep.script_json!;
  assert.equal(script.evergreen_format, "every_game");
  assert.equal(script.youtube.title, "The Story of Every Halo Game in 60 Seconds");
  assert.deepEqual(script.every_game!.beats.map((b) => b.year), [2001, 2004, 2007, 2009, 2010, 2012, 2021]);
  assert.deepEqual(
    script.every_game!.beats.filter((b) => b.stamp).map((b) => b.year),
    [2001, 2007, 2021],
    "a year stamp at the first game and at each new console era",
  );
  assert.equal(script.every_game!.beats[0]!.device, "crt-tv");
  assert.ok(script.entries!.every((e) => e.steam_search_term === ""));
  assert.equal(script.beats.at(-1)!.visual.primary, "Halo Infinite");
});

// ---------------------------------------------------------------- GTA VI launch prep (11 Nov 2026)

async function runFile(entries: unknown[]): Promise<string> {
  const d = await tmpDir();
  const file = path.join(d, "run.json");
  await fs.writeFile(file, JSON.stringify(entries));
  return file;
}

const NZ_WHY = {
  kind: "why",
  date: "2026-10-20",
  slot: "12:00",
  question: "Why does GTA 6 unlock in New Zealand first?",
  title: "Why New Zealand Gets GTA 6 First",
  game: "Grand Theft Auto VI",
  arc: "a",
  angle: "b",
  sources: [{ url: "https://example.com/nz", source: "Kotaku" }],
  make_at: "2026-10-16T11:00:00Z",
};

test("pre-make: a planned Why is made days early, checked, held, uploaded two hours before its slot to go public at it", async () => {
  const { db, f, s, setClock } = await setup({
    whyEnabled: true,
    whySlots: ["12:00", "18:30"],
    shortRunFile: await runFile([NZ_WHY]),
    newsSlots: ["03:00"],
    breakingEnabled: false,
    runPremakeUploadHours: 2,
  });
  await tick(s);
  const ep = await only(db);
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-10-20T11:00:00.000Z");
  assert.equal(ep.story_json.premade, true);
  assert.equal(
    ep.story_json.why?.airs_at,
    "2026-10-20T11:00:00.000Z",
    "written for its slot",
  );
  assert.equal(ep.status, "approved", ep.last_error ?? "");
  assert.ok(ep.qa_json, "rendered and picture-checked days ahead");
  assert.equal(ep.publish_at, null, "no publish time while held");
  assert.equal(
    new Date(ep.next_attempt_at!).toISOString(),
    "2026-10-20T09:00:00.000Z",
    "held until two hours before",
  );
  assert.equal(f.uploads, 0);
  assert.equal(
    await countToday(db, "Europe/London"),
    0,
    "a pre-made Short counts on its slot's day",
  );
  setClock(new Date("2026-10-20T08:30:00Z"));
  await tick(s);
  assert.equal(f.uploads, 0, "still held");
  assert.equal(
    (await listEpisodes(db)).length,
    1,
    "the slot is not made twice",
  );
  setClock(new Date("2026-10-20T09:01:00Z"));
  await tick(s);
  assert.equal(f.uploads, 1);
  const status = (
    f.resources[0] as unknown as { status: { publishAt?: string } }
  ).status;
  assert.equal(
    status.publishAt,
    "2026-10-20T11:00:00.000Z",
    "scheduled for its slot",
  );
});

async function launchFile(launch: string): Promise<string> {
  const d = await tmpDir();
  const file = path.join(d, "launches.json");
  await fs.writeFile(
    file,
    JSON.stringify([
      {
        game: "Grand Theft Auto VI",
        match: String.raw`gta (6|vi)\b|grand theft auto (6|vi)\b`,
        launch,
      },
    ]),
  );
  return file;
}

test("PREMAKE_REFRESH: a pre-made Short whose game came out since is made again before upload; the remake is kept", async () => {
  const { db, f, s, setClock, cfg } = await setup({
    whyEnabled: true,
    whySlots: ["12:00", "18:30"],
    shortRunFile: await runFile([NZ_WHY]),
    newsSlots: ["03:00"],
    breakingEnabled: false,
    runPremakeUploadHours: 2,
    premakeRefresh: true,
    launchCalendarFile: await launchFile("2026-10-18"),
  });
  let renders = 0;
  const render = s.render;
  s.render = async (input) => {
    renders++;
    await render(input);
    await fs.writeFile(input.outFile, `render ${renders}`);
  };
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "approved", ep.last_error ?? "");
  assert.equal(renders, 1);
  assert.equal(
    new Date(ep.next_attempt_at!).toISOString(),
    "2026-10-16T18:00:00.000Z",
    "looked at again within six hours while a refresh may still come",
  );
  // The test database stamps rows with the real clock: made on 16 Oct, as the fake clock says.
  await db.query(`UPDATE episodes SET created_at = '2026-10-16T11:00:00Z'`);
  // Before the launch nothing has changed (the slot is days off, so a thin plan waits for its last 12 hours).
  setClock(new Date("2026-10-16T18:01:00Z"));
  await tick(s);
  assert.equal(renders, 1, "nothing changed yet");
  // The launch reaches New Zealand on 17 Oct (10:00 UTC): the media predates it, the slot is days off.
  setClock(new Date("2026-10-18T06:00:00Z"));
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  await tick(s);
  ep = await only(db);
  assert.equal(renders, 2, "made again");
  assert.equal(ep.status, "approved", ep.last_error ?? "");
  assert.equal(ep.assets_json?.premadeRefresh?.state, "done");
  assert.match(
    ep.assets_json?.premadeRefresh?.why ?? "",
    /came out on 2026-10-18/,
  );
  const dir = episodeDir(cfg, ep.id);
  assert.equal(
    await fs.readFile(path.join(dir, "short.mp4"), "utf8"),
    "render 2",
  );
  assert.equal(
    await fs.readFile(path.join(dir, "short.premade.mp4"), "utf8"),
    "render 1",
    "the made video kept beside it",
  );
  assert.ok(
    f.notifications.some((n) => /being made again before it goes out/.test(n)),
  );
  // Once a Short: later looks change nothing.
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  setClock(new Date("2026-10-19T06:00:00Z"));
  await tick(s);
  assert.equal(renders, 2);
  setClock(new Date("2026-10-20T09:01:00Z"));
  await tick(s);
  assert.equal(f.uploads, 1);
});

test("PREMAKE_REFRESH: a remake that is not ready shortly before the slot gives way to the made video", async () => {
  const { db, f, s, setClock, cfg } = await setup({
    whyEnabled: true,
    whySlots: ["12:00", "18:30"],
    shortRunFile: await runFile([NZ_WHY]),
    newsSlots: ["03:00"],
    breakingEnabled: false,
    runPremakeUploadHours: 2,
    premakeRefresh: true,
    launchCalendarFile: await launchFile("2026-10-20"),
  });
  let renders = 0;
  const render = s.render;
  s.render = async (input) => {
    renders++;
    if (renders > 1) throw new Error("render farm down");
    await render(input);
    await fs.writeFile(input.outFile, "as made");
  };
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "approved", ep.last_error ?? "");
  // At the upload time (09:00Z) the launch has reached New Zealand: two hours leave time to make it again.
  setClock(new Date("2026-10-20T09:00:00Z"));
  await tick(s);
  ep = await only(db);
  assert.equal(ep.status, "voiced", "the remake is under way");
  assert.equal(ep.assets_json?.premadeRefresh?.state, "remaking");
  assert.equal(f.uploads, 0);
  // 10:30Z: the remake is still failing 30 minutes before the slot, so the made video goes out.
  setClock(new Date("2026-10-20T10:30:00Z"));
  await tick(s);
  ep = await only(db);
  assert.equal(ep.assets_json?.premadeRefresh?.state, "restored");
  assert.match(
    ep.assets_json?.premadeRefresh?.outcome ?? "",
    /not ready in time|failed/,
  );
  assert.equal(
    await fs.readFile(path.join(episodeDir(cfg, ep.id), "short.mp4"), "utf8"),
    "as made",
  );
  assert.equal(f.uploads, 1, "uploaded as made");
});

test("SHORT_FOOTAGE_WAIT: a Short held for no footage is tried once more as a spare once YouTube is open", async () => {
  const { db, f, s, setClock } = await setup({
    whyEnabled: true,
    whySlots: ["12:00", "18:30"],
    shortRunFile: await runFile([NZ_WHY]),
    newsSlots: ["03:00"],
    breakingEnabled: false,
    shortFootageWait: true,
  });
  await tick(s);
  const ep0 = await only(db);
  const held = `QA held: "${ep0.script_json!.headline}" is held: no moving footage of Grand Theft Auto VI on screen (footage share 0%) although footage of the game exists. The slot goes to the next ready Short.`;
  await db.query(
    `UPDATE episodes SET status = 'failed', last_error = $2, next_attempt_at = NULL, slot_at = '2026-10-16T11:00:00Z' WHERE id = $1`,
    [ep0.id, held],
  );
  // YouTube still paused: nothing yet.
  s.youtubePause = async () => ({
    since: Date.parse("2026-10-16T10:00:00Z"),
    until: Date.parse("2026-10-16T22:00:00Z"),
  });
  assert.equal(await retryFootageHolds(s), undefined);
  // Open again.
  s.youtubePause = async () => ({
    since: Date.parse("2026-10-16T10:00:00Z"),
    until: Date.parse("2026-10-16T11:00:00Z"),
  });
  setClock(new Date("2026-10-16T12:30:00Z"));
  assert.equal(await retryFootageHolds(s), ep0.id);
  const ep = (await getEpisode(db, ep0.id))!;
  assert.equal(ep.status, "voiced");
  assert.equal(ep.slot_at, null, "its slot has gone to the next ready Short");
  assert.ok(ep.story_json.spare, "a spare for the next empty slot");
  assert.ok(ep.assets_json?.footageWait);
  assert.equal(
    ep.assets_json?.images,
    undefined,
    "the gather starts from nothing",
  );
  assert.ok(ep.assets_json?.audio, "the voice is kept");
  assert.ok(f.notifications.some((n) => /gathering again now/.test(n)));
  // Once only.
  await db.query(
    `UPDATE episodes SET status = 'failed', last_error = $2 WHERE id = $1`,
    [ep0.id, held],
  );
  assert.equal(await retryFootageHolds(s), undefined);
});

test("a spare is made and held with no slot, then fills a slot that would otherwise go out empty", async () => {
  const { db, f, s, setClock } = await setup({
    whyEnabled: true,
    whySlots: ["12:00"],
    shortRunFile: await runFile([
      {
        kind: "spare",
        question: "How does the radio work in GTA 6?",
        title: "GTA 6's Radio Follows You Out of the Car",
        game: "Grand Theft Auto VI",
        arc: "a",
        angle: "b",
        sources: [
          {
            url: "https://example.com/radio",
            source: "Rockstar Newswire",
            official: true,
          },
        ],
        from: "2026-10-16",
        until: "2026-10-23",
      },
    ]),
    newsSlots: ["03:00"],
    breakingEnabled: false,
  });
  setClock(new Date("2026-10-16T08:00:00Z"));
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "approved", ep.last_error ?? "");
  assert.equal(ep.slot_at, null);
  assert.equal(f.uploads, 0, "held");
  // 10:20Z: the 12:00 (11:00Z) slot is 40 minutes off and nothing has taken it.
  setClock(new Date("2026-10-16T10:20:00Z"));
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  await tick(s);
  ep = (await getEpisode(db, ep.id))!;
  assert.equal(new Date(ep.slot_at!).toISOString(), "2026-10-16T11:00:00.000Z");
  assert.equal(f.uploads, 1);
  assert.ok(f.notifications.some((n) => /had nothing ready/.test(n)));
});

test("picture checker down: a Short with third-party pictures waits unrendered, then goes ahead when it is back", async () => {
  const { db, f, s } = await setup();
  let down = true;
  s.visionDown = async () => down;
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "voiced");
  assert.ok(
    f.notifications.some((n) => /waits for the PC picture checker/.test(n)),
  );
  assert.equal(f.uploads, 0);
  await tick(s);
  assert.equal(
    f.notifications.filter((n) => /waits for the PC picture checker/.test(n))
      .length,
    1,
    "told once",
  );
  down = false;
  await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
  await tick(s);
  ep = (await getEpisode(db, ep.id))!;
  assert.equal(ep.status, "published", ep.last_error ?? "");
});

test("picture check skipped mid-render: held with the render kept, never posted unchecked", async () => {
  const { db, f, s } = await setup();
  s.visionQa = async () => VISION_SKIPPED;
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "voiced");
  assert.match(JSON.stringify(ep.qa_json), /Not checked/);
  assert.equal(f.uploads, 0);
  const [held] = await db.query<{ n: string }>(
    `SELECT count(*) AS n FROM events WHERE kind = 'vision_hold'`,
  );
  assert.equal(Number(held!.n), 1);
});

test("upload fallback: three tries ten minutes apart, then the next free slot with fresh tries", async () => {
  const { db, f, s } = await setup({
    whySlots: ["18:30"],
    newsSlots: ["13:00", "22:00"],
  });
  const yt = s.youtube();
  yt.uploadToSession = async () => {
    throw new Error("503 backend error");
  };
  s.youtube = () => yt;
  await tick(s);
  let ep = await only(db);
  assert.equal(ep.status, "uploading");
  const wait = new Date(ep.next_attempt_at!).getTime() - Date.now();
  assert.ok(
    wait > 9 * 60_000 && wait <= 10 * 60_000 + 5_000,
    `ten minutes, got ${wait}`,
  );
  for (let i = 0; i < 2; i++) {
    await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
    await tick(s);
  }
  ep = (await getEpisode(db, ep.id))!;
  assert.equal(ep.status, "uploading", "moved, not failed");
  assert.equal(ep.attempts, 0, "fresh tries at the new slot");
  const [moved] = await db.query<{ detail: { to: string } }>(
    `SELECT detail FROM events WHERE kind = 'upload_moved'`,
  );
  assert.ok(moved, "moved to the next free slot");
  assert.equal(new Date(ep.publish_at!).toISOString(), moved!.detail.to);
  assert.ok(f.notifications.some((n) => /refused .* three times/.test(n)));
  // The move happens once (UPLOAD_MOVES=1); three more failures and it gives up as before.
  for (let i = 0; i < 3; i++) {
    await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
    await tick(s);
  }
  assert.equal((await getEpisode(db, ep.id))!.status, "failed");
});

test("the 03:00 rule: a big overnight breaking Short moves the morning's first planned Short to the next open slot", async () => {
  const { db, f, s, setClock } = await setup({
    whySlots: ["12:00", "18:30"],
    newsSlots: ["17:00", "22:00"],
    breakingBumpScore: 90,
    minUploadGapMinutes: 60,
  });
  setClock(new Date("2026-10-16T02:00:00Z"));
  await db.query(
    `INSERT INTO episodes (id, story_hash, status, story_json, lane, priority, slot_at)
     VALUES ('ep_noon', 'why:noon', 'voiced', '{"headline":"Noon Why","items":[]}', 'news', 40, '2026-10-16T11:00:00Z')`,
  );
  assert.equal(
    await bumpForBreaking(s, "ep_brk", 80),
    undefined,
    "not bigger: stays",
  );
  assert.equal(await bumpForBreaking(s, "ep_brk", 95), "ep_noon");
  const ep = (await getEpisode(db, "ep_noon"))!;
  assert.equal(
    new Date(ep.slot_at!).toISOString(),
    "2026-10-16T16:00:00.000Z",
    "17:00, the next open slot",
  );
  assert.ok(f.notifications.some((n) => /bigger than the/.test(n)));
  // Inside the noon slot's own lead time it is too late to move.
  setClock(new Date("2026-10-16T10:00:00Z"));
  await db.query(
    `UPDATE episodes SET slot_at = '2026-10-16T11:00:00Z' WHERE id = 'ep_noon'`,
  );
  assert.equal(await bumpForBreaking(s, "ep_brk2", 99), undefined);
});

test("GTA VI descriptions name the Leonida Intel page for their day; other games' do not", async () => {
  const gta = goodScript({
    game_title: "Grand Theft Auto VI",
    headline: "GTA 6 unlock times",
  });
  const base = {
    id: "ep_g",
    story_hash: "g",
    status: "uploading",
    lane: "news",
    story_json: {
      headline: "GTA 6",
      items: [],
      gameHint: "Grand Theft Auto VI",
    },
    script_json: gta,
    assets_json: {},
  } as unknown as Parameters<typeof videoMetadata>[0];
  const at = (iso: string) =>
    videoMetadata(
      { ...base, publish_at: iso } as typeof base,
      "public",
      true,
      undefined,
      true,
    ).description;
  assert.match(
    at("2026-11-17T18:30:00Z"),
    /leonida-intel\.com\/countdown\/\?utm_source=pulse \(from the same team\)/,
  );
  assert.match(
    at("2026-11-18T12:00:00Z"),
    /gta-6-server-status\/\?utm_source=pulse/,
  );
  assert.match(at("2026-11-20T12:00:00Z"), /\/map\/\?utm_source=pulse/);
  assert.doesNotMatch(
    videoMetadata(
      { ...base, publish_at: "2026-11-17T18:30:00Z" } as typeof base,
      "public",
    ).description,
    /leonida/,
    "off by default",
  );
  const other = {
    ...base,
    script_json: goodScript(),
    story_json: { headline: "Starfield", items: [] },
  } as unknown as typeof base;
  assert.doesNotMatch(
    videoMetadata(other, "public", true, undefined, true).description,
    /leonida/,
  );
});

// ------------------------------------------------------------------ the series (format redesign plan items 1, 2, 9)

test("every news Short is saved with its series tag; with the flags off nothing else changes", async () => {
  const { db, s } = await setup();
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "published", ep.last_error ?? "");
  assert.equal(ep.lane, "news");
  assert.equal(ep.script_json!.series, "news_control");
  assert.equal(ep.script_json!.next_line, undefined, "SERIES_NEXT_LINE off: no arm recorded");
});

test("BREAKING_HOME_ONLY: a fresh official story off the home shelf does not break; on the shelf it does", async () => {
  const at = new Date("2026-10-16T08:00:00Z");
  const base = {
    dailyTarget: 4,
    newsSlots: ["19:30"],
    breakingScoreMin: 40,
    breakingHomeOnly: true,
  };
  const off = await setup({ ...base, homeShelf: ["Resident Evil"], bigStorySize: 1000 });
  off.setClock(at);
  breakingStory(off.s, at);
  await tick(off.s);
  assert.equal(
    (await listEpisodes(off.db)).filter((e) => e.lane === "news_breaking").length,
    0,
    "GTA is not on this shelf and the story is not major",
  );
  // Off the shelf but rated major by the story desk (src/discovery/storysize.ts): it still breaks.
  const major = await setup({ ...base, homeShelf: ["Resident Evil"], bigStorySize: 1 });
  major.setClock(at);
  breakingStory(major.s, at);
  await tick(major.s);
  assert.equal((await only(major.db)).lane, "news_breaking");
  const on = await setup({ ...base, homeShelf: ["GTA", "Grand Theft Auto"] });
  on.setClock(at);
  breakingStory(on.s, at);
  await tick(on.s);
  assert.equal((await only(on.db)).lane, "news_breaking");
});

test("SHORT_MIN_SECONDS: a news Short still under the floor after its rewrite is dropped and frees its slot", async () => {
  const { db, f, s } = await setup({ shortMinSeconds: 60 });
  await tick(s);
  const rejected = (await listEpisodes(db)).find((e) => e.status === "rejected");
  assert.ok(rejected, "the short draft is not made");
  assert.match(rejected!.last_error ?? "", /under the 156 a 60-second Short needs/);
  assert.ok(f.notifications.some((n) => n.startsWith("Dropped as too thin")));
  // At 30 seconds the same draft is long enough.
  const ok = await setup({ shortMinSeconds: 30 });
  await tick(ok.s);
  assert.equal((await only(ok.db)).status, "published");
});

test("Buy, Wait or Skip takes the deals slot on its days only with SERIES_VERDICT_ENABLED, with Steam's data", async () => {
  const data = {
    appId: 227300,
    name: "Euro Truck Simulator 2",
    usd: { final: "$4.99", initial: "$19.99", pct: 75 },
    gbp: "£4.24",
    eur: "4,99€",
    rating: 97,
    reviews: 147541,
    lowest: "$1.99",
    checkedAt: "2026-11-24T15:00:00.000Z",
  };
  const cfg = {
    weeklyEnabled: true,
    newsSlots: [],
    breakingEnabled: false,
    evergreenEnabled: false,
  };
  {
    // Off (the default): nothing, and Steam is never asked.
    const { db, s, setClock } = await setup(cfg);
    let asked = 0;
    s.verdictCandidates = async () => {
      asked++;
      return [data];
    };
    setClock(new Date("2026-11-24T15:30:00Z")); // Tuesday, an hour before 16:30 London
    assert.equal(await maybeSelectWeekly(s), undefined);
    assert.equal(asked, 0);
    await db.close();
  }
  {
    const { db, s, setClock } = await setup({ ...cfg, seriesVerdictEnabled: true });
    s.verdictCandidates = async () => [data];
    setClock(new Date("2026-11-23T15:30:00Z")); // Monday: not a verdict day
    assert.equal(await maybeSelectWeekly(s), undefined);
    setClock(new Date("2026-11-24T15:30:00Z"));
    const id = await maybeSelectWeekly(s);
    assert.ok(id);
    const ep = await getEpisode(db, id!);
    assert.equal(ep!.lane, "evergreen");
    const fc = ep!.factcheck_json as any;
    assert.equal(fc.topic.format, "buy_wait_skip");
    assert.equal(fc.verdict.verdict, "BUY");
    assert.match(fc.brief, /\$4\.99, down from \$19\.99/);
    assert.equal(new Date(ep!.slot_at!).toISOString(), "2026-11-24T16:30:00.000Z");
    assert.equal(await maybeSelectWeekly(s), undefined, "not twice in a day");
    await db.close();
  }
});

// STORY_PREMISE_GATE_SHARE (frontier check 25 Nov 2026): on the gate side of the slot split, a story whose whole
// point is that nothing is known goes before the editor sees the slot, and the next story is made instead.
import { maybeSelect as maybeSelectNews, discoverTick } from "../src/pipeline.ts";

async function premiseSetup(share: number, onlyWeak = false) {
  const { db, s } = await setup({ storyPremiseGateShare: share }, { pick: 0 });
  const at = new Date("2026-10-16T12:00:00Z");
  s.discover = async () =>
    clusterItems(
      [
        item("GTA 6 PS5 graphics presets remain unconfirmed", "Rockstar Newswire", "official", 900, at),
        item("GTA 6 PS5 graphics presets still unconfirmed by Rockstar", "IGN", "outlet", 900, at),
        ...(onlyWeak
          ? []
          : [
              item("Starfield second expansion delayed to early 2027", "Xbox Wire", "official", 20, at),
              item("Bethesda delays Starfield second expansion to early 2027", "IGN", "outlet", 40, at),
            ]),
      ],
      at,
    );
  await discoverTick(s);
  return { db, s };
}

const premiseEvents = (db: Db) =>
  db.query<{ detail: { arm: string; dropped: Array<{ kind: string }>; allFlagged: boolean } }>(
    `SELECT detail FROM events WHERE kind = 'premise_gate'`,
  );

test("the premise gate drops a 'nothing known' story and the slot makes the next one", async () => {
  const { db, s } = await premiseSetup(1);
  const id = await maybeSelectNews(s);
  assert.ok(id, "a news Short was selected");
  const ep = (await getEpisode(db, id!))!;
  assert.match(ep.story_json.headline, /Starfield/);
  const ev = await premiseEvents(db);
  assert.equal(ev.length, 1);
  assert.equal(ev[0]!.detail.arm, "gate");
  assert.deepEqual(ev[0]!.detail.dropped.map((d) => d.kind), ["nothing_known"]);
  await db.close();
});

test("with STORY_PREMISE_GATE_SHARE=0 a weak story is made as before and nothing is logged", async () => {
  const { db, s } = await premiseSetup(0, true);
  const id = await maybeSelectNews(s);
  assert.ok(id);
  assert.match((await getEpisode(db, id!))!.story_json.headline, /presets/);
  assert.equal((await premiseEvents(db)).length, 0);
  await db.close();
});

test("the premise gate never empties a slot: with only weak stories the slot keeps them", async () => {
  const { db, s } = await premiseSetup(1, true);
  const id = await maybeSelectNews(s);
  assert.ok(id, "the slot is still filled");
  assert.match((await getEpisode(db, id!))!.story_json.headline, /presets/);
  const ev = await premiseEvents(db);
  assert.equal(ev.length, 1);
  assert.equal(ev[0]!.detail.allFlagged, true);
  assert.equal(ev[0]!.detail.dropped.length, 0);
  await db.close();
});

test("EVIDENCE_STYLE: off, a lore Short renders as before; on, the board arm's render carries the board and the arm is kept", async () => {
  const lore = goodScript({ headline: "The secrets of Starfield's expansion" });
  const renderOf = async (cfg: Partial<Config>) => {
    const { s, db } = await setup(cfg, { script: lore });
    const props: Array<Record<string, unknown>> = [];
    const render = s.render;
    s.render = async (input) => {
      props.push(input.props as unknown as Record<string, unknown>);
      await render(input);
    };
    await tick(s);
    const [ep] = await db.query<{ assets_json: any; id: string }>(`SELECT id, assets_json FROM episodes`);
    const events = await db.query<{ detail: any }>(`SELECT detail FROM events WHERE kind = 'evidence_style'`);
    await db.close();
    return { props: props[0], arm: ep?.assets_json?.evidenceArm, events };
  };
  const off = await renderOf({});
  assert.ok(off.props, "rendered");
  assert.equal("board" in off.props!, false, "no board prop at all when off");
  assert.equal(off.arm, undefined);
  assert.equal(off.events.length, 0);
  const on = await renderOf({ evidenceStyle: true, evidenceStyleShare: 1 });
  const board = on.props!.board as { cases: Array<{ topic: string }>; stamps: Array<{ text: string }> };
  assert.equal(on.arm, "board");
  assert.equal(board.cases[0]?.topic, "THE SECRETS OF STARFIELD'S", "the headline, cut at a word to fit the card");
  // Stamped words are words the narrator says ("confirmed", "delayed"), spaced out.
  assert.ok(board.stamps.length >= 1 && board.stamps.every((x) => /^(CONFIRMED|DELAYED)$/.test(x.text)), JSON.stringify(board.stamps));
  assert.equal(on.events.length, 1);
  assert.match(String(on.events[0]!.detail.passMark), /10 matched/);
  const plain = await renderOf({ evidenceStyle: true, evidenceStyleShare: 0 });
  assert.equal("board" in plain.props!, false);
  assert.equal(plain.arm, "plain");
});

test("GAME_DAY_CAP: once GTA VI has its Short today, the news slot makes another game's story instead", async () => {
  const { parseGameDayCap } = await import("../src/gamecap.ts");
  const gtaStory = (s: Services) => {
    s.discover = async () => {
      const at = new Date("2026-10-16T11:50:00Z");
      return clusterItems(
        [
          item("GTA 6 patch brings seven fixes including broken autosaves", "Rockstar Newswire", "official", 900, at),
          item("Rockstar's GTA 6 patch fixes broken autosaves", "IGN", "outlet", 800, at),
          item("GTA 6 update fixes broken autosaves", "GameSpot", "outlet", 700, at),
          item("Starfield second expansion delayed to early 2027", "PC Gamer", "outlet", 5, at),
          item("Bethesda delays Starfield second expansion to early 2027", "IGN", "outlet", 6, at),
        ],
        at,
      );
    };
  };
  const pick = async (cap: string, gtaToday: boolean) => {
    const { db, s } = await setup({ dailyTarget: 3, gameDayCap: parseGameDayCap(cap) });
    gtaStory(s);
    if (gtaToday)
      await db.query(
        `INSERT INTO episodes (id, story_hash, status, story_json, lane, priority, created_at)
         VALUES ('ep_gta_am', 'h_gta_am', 'published', $1, 'news', 50, '2026-10-16T08:00:00Z')`,
        [JSON.stringify({ headline: "GTA 6 Passes 39 Million PS5 Players" })],
      );
    await discoverTick(s);
    const id = await maybeSelectNews(s);
    assert.ok(id, "the slot makes a Short");
    return (await getEpisode(db, id!))!.story_json.headline as string;
  };
  const GTA = "GTA VI|GTA 6|Grand Theft Auto VI|Grand Theft Auto 6=1";
  // Off, or GTA VI's day not yet used: the editor's first pick, the GTA VI story, is made.
  assert.match(await pick("", true), /GTA 6/);
  assert.match(await pick(GTA, false), /GTA 6/);
  // GTA VI already has its one Short today: the GTA VI story leaves the list and Starfield is made.
  assert.match(await pick(GTA, true), /Starfield/);
});

// ------------------------------------------------------------------ the Why lane's yield (10 Dec 2026)
import { advance } from "../src/pipeline.ts";

const WHY_EVERY_DAY = {
  whyEnabled: true,
  whyDays: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  whySlots: ["12:00"],
  whySlot: "12:00",
  whyFreshDays: 14,
};
const STARFIELD_LINE = "Bethesda has delayed the second Starfield expansion to early 2027.";

test("WHY_ANSWER_CHECK: a pick whose sources never say why gives way to one more; the writer gets their answer and lines", async () => {
  const { db, f, s, setClock } = await setup({ ...WHY_EVERY_DAY, whyAnswerCheck: true });
  setClock(new Date("2026-11-03T10:30:00Z"));
  f.whyTopics = [
    whyTopic("Diablo II", "Why did Blizzard stop patching Diablo II?"),
    whyTopic("Starfield", "Why did Starfield's second expansion slip?"),
  ];
  f.whyAnswers = [
    { answered: false, answer: "", evidence: [] },
    { answered: true, answer: "Bethesda delayed it to early 2027.", evidence: [STARFIELD_LINE] },
  ];
  const id = await maybeSelectWhy(s);
  assert.ok(id, "the second pick gets the slot");
  const ep = (await getEpisode(db, id!))!;
  assert.equal(ep.story_json.why?.question, "Why did Starfield's second expansion slip?");
  assert.equal(ep.story_json.why?.angle, "Bethesda delayed it to early 2027.", "the sources' answer, not the editor's guess");
  assert.deepEqual(ep.story_json.why?.evidence, [STARFIELD_LINE]);
  assert.match(f.whyPrompts![1]!, /Why did Blizzard stop patching Diablo II\?": its sources never say why/);
  assert.match(f.whyAnswerPrompts![0]!, /Question: Why did Blizzard stop patching Diablo II\?/);
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_unanswered'`)).length, 1);
  await advance(s, ep);
  assert.match(f.writerPrompts![0]!, /A summary of those lines, not a source \(never go beyond the quoted lines\): Bethesda delayed it to early 2027\./);
  assert.ok(f.writerPrompts![0]!.includes(`- "${STARFIELD_LINE}"`), "the lines that give it, word for word");
  assert.match(f.writerPrompts![0]!, /never say why a company or a person did something unless a source says why/);
  await db.close();
});

test("WHY_ANSWER_CHECK: a reason quoted that is not in the sources word for word counts as no answer; two misses pass the slot", async () => {
  const { db, f, s, setClock } = await setup({ ...WHY_EVERY_DAY, whyAnswerCheck: true });
  setClock(new Date("2026-11-03T10:30:00Z"));
  f.whyTopics = [
    whyTopic("Diablo II", "Why did Blizzard stop patching Diablo II?"),
    whyTopic("Starfield", "Why did Starfield's second expansion slip?"),
  ];
  f.whyAnswers = [
    { answered: false, answer: "", evidence: [] },
    // The read "remembers" a reason the text never gives.
    { answered: true, answer: "Bethesda wanted more polish.", evidence: ["Bethesda said the team needed more time for polish."] },
  ];
  assert.equal(await maybeSelectWhy(s), undefined);
  assert.equal(await listEpisodes(db).then((e) => e.length), 0, "no Short is started on an unanswered question");
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'why_unanswered'`)).length, 2);
  const [passed] = await db.query<{ detail: { reason: string } }>(`SELECT detail FROM events WHERE kind = 'why_passed'`);
  assert.match(passed!.detail.reason, /not in its sources word for word/);
  assert.equal(await maybeSelectWhy(s), undefined, "a passed slot is not retried every tick");
  await db.close();
});

test("a Why Short's writer and fact check read every source: the research notes, and an original that won't open by what was read from it", async () => {
  const { db, f, s, setClock } = await setup({ ...WHY_EVERY_DAY, primarySources: true });
  setClock(new Date("2026-11-03T10:30:00Z"));
  const primary = (n: number, outlet: string) => ({
    n,
    url: `https://${outlet.toLowerCase().replace(/\W+/g, "")}.example/rdr-${n}`,
    outlet,
    title: `${outlet} on Red Dead Redemption`,
    chars: 120,
    excerpt: `${outlet} excerpt: Rockstar San Diego finished Red Dead Redemption in 2010 after a long development.`,
  });
  const primaries = [primary(1, "Vanity Fair"), primary(2, "The Guardian"), primary(3, "Polygon"), primary(4, "Ars Technica")];
  s.research = async () => ({
    title: "Red Dead Redemption",
    url: "https://en.wikipedia.org/wiki/Red_Dead_Redemption",
    text: `Red Dead Redemption was released for Windows in October 2024, ported by Double Eleven.⁽²⁾ ${"The port section, first and whole. ".repeat(10)}\n\n${primaries.map((p) => `[${p.outlet}] ${p.title} ⁽${p.n}⁾\n${p.excerpt}`).join("\n\n")}`,
    primaries,
  });
  s.fetchArticle = async (url) => {
    if (url.includes("wikipedia.org")) return { url, title: "Red Dead Redemption", text: `GENERIC EXTRACT. ${"Lead section only. ".repeat(20)}` };
    if (url.includes("arstechnica")) return undefined; // the original will not open at writing time
    const p = primaries.find((x) => x.url === url);
    return { url, title: "t", text: `Full article at ${url}. ${p?.outlet === "Polygon" ? p.excerpt : ""} ${"Body text. ".repeat(30)}` };
  };
  f.whyTopics = [whyTopic("Red Dead Redemption", "Why did Red Dead Redemption take 14 years to reach PC?")];
  const id = await maybeSelectWhy(s);
  assert.ok(id);
  const ep = (await getEpisode(db, id!))!;
  assert.equal(ep.story_json.items.length, 5, "the notes and four originals");
  await advance(s, ep);
  for (const seen of [f.writerPrompts![0]!, f.checkPrompts![0]!]) {
    assert.match(seen, /released for Windows in October 2024, ported by Double Eleven\./, "the research on the question");
    assert.doesNotMatch(seen, /⁽/, "no reference marks");
    assert.doesNotMatch(seen, /GENERIC EXTRACT/, "not the article's generic extract");
    assert.match(seen, /outlet="Ars Technica"[^]*?Ars Technica excerpt: Rockstar San Diego/, "the fifth source by what was read from it");
    assert.doesNotMatch(seen, /headline only/, "no source reaches either as a bare headline");
    assert.match(seen, /Full article at https:\/\/polygon\.example\/rdr-3\./, "an original that still opens is read whole");
    assert.match(seen, /not the whole article\.\)\nThe Guardian excerpt/, "one that opens on something else is read by its excerpt, marked");
    assert.equal(seen.split("Vanity Fair excerpt").length, 2, "each original once: the notes leave them to their own sources");
  }
  await db.close();
});

test("FACT_REPAIR: a news or Why Short whose rewrite still has one unsupported side clause is mended and checked again, not dropped", async () => {
  const clause = "the extra time will go on polish";
  const script = goodScript({
    beats: [
      {
        narration: `Bethesda confirmed the move on Xbox Wire this morning, and ${clause}.`,
        visual: { kind: "date", primary: "Early 2027", secondary: "new window" },
      },
      goodScript().beats[1]!,
    ],
  });
  const fail: FactCheck = {
    verdict: "fail",
    issues: [{ quote: clause, problem: "The sources don't say where the time goes.", severity: "blocker" }],
    rumour_labelling_ok: true,
    summary: "One unsupported clause.",
  };
  const { db, f, s } = await setup({}, { script, factChecks: [fail, { ...fail }] });
  await tick(s);
  const eps = await listEpisodes(db);
  assert.ok(!eps.some((e) => e.status === "rejected"), JSON.stringify(eps.map((e) => [e.status, e.last_error])));
  const ep = eps.find((e) => e.script_json)!;
  assert.equal(ep.script_json!.beats[0]!.narration, "Bethesda confirmed the move on Xbox Wire this morning.");
  assert.doesNotMatch(f.checkPrompts![2]!, /extra time will go on polish/, "the re-check read the mended Short");
  const [ev] = await db.query<{ detail: { outcome: string } }>(`SELECT detail FROM events WHERE kind = 'fact_repair'`);
  assert.equal(ev!.detail.outcome, "repaired");

  // A re-check that still fails drops the Short as before.
  const still = await setup({}, { script, factChecks: [fail, { ...fail }, { ...fail, issues: [{ quote: "this morning", problem: "no time given", severity: "blocker" }] }] });
  await tick(still.s);
  assert.ok((await listEpisodes(still.db)).some((e) => e.status === "rejected"), "nothing the checker disputes goes out");
  await db.close();
});

test("SCRIPT_ROOM=on: a Why Short the room writes gets its checked answer, the lines and the reason rule, as the normal writer does", async () => {
  const { db, f, s, setClock } = await setup({ ...WHY_EVERY_DAY, whyAnswerCheck: true, scriptRoom: "on", scriptRoomShare: 1 });
  setClock(new Date("2026-11-03T10:30:00Z"));
  f.whyTopics = [whyTopic("Starfield", "Why did Starfield's second expansion slip?")];
  f.whyAnswers = [{ answered: true, answer: "Bethesda delayed it to early 2027.", evidence: [STARFIELD_LINE] }];
  const id = await maybeSelectWhy(s);
  assert.ok(id);
  await advance(s, (await getEpisode(db, id!))!);
  // The fake has no room answers, so the pack call is the room's first and last; what it read is what matters.
  const pack = f.unexpected?.find((c) => c.site === "room.pack");
  assert.ok(pack, JSON.stringify(f.unexpected?.map((c) => c.site)));
  assert.match(pack!.content, /A summary of those lines, not a source \(never go beyond the quoted lines\): Bethesda delayed it to early 2027\./);
  assert.ok(pack!.content.includes(`- "${STARFIELD_LINE}"`));
  assert.match(pack!.content, /never say why a company or a person did something unless a source says why/);
  await db.close();
});

// ------------------------------------------------------------------ FACT_REPAIR on Shorts: Why, callback and the switch

const POLISH = "the extra time will go on polish";
const polishFail = (): FactCheck => ({
  verdict: "fail",
  issues: [{ quote: POLISH, problem: "The sources don't say where the time goes.", severity: "blocker" }],
  rumour_labelling_ok: true,
  summary: "One unsupported clause.",
});
const withPolish = (first = "Bethesda confirmed the move on Xbox Wire this morning") =>
  goodScript({
    beats: [
      { narration: `${first}, and ${POLISH}.`, visual: { kind: "date", primary: "Early 2027", secondary: "new window" } },
      goodScript().beats[1]!,
    ],
  });

test("FACT_REPAIR on a Why pick: its rewrite's unsupported side clause is cut and the Short kept on a clean re-check", async () => {
  const { db, f, s, setClock } = await setup(WHY_EVERY_DAY, { script: withPolish(), factChecks: [polishFail(), polishFail()] });
  setClock(new Date("2026-11-03T10:30:00Z"));
  f.whyTopics = [whyTopic("Starfield", "Why did Starfield's second expansion slip?")];
  const id = await maybeSelectWhy(s);
  assert.ok(id);
  await advance(s, (await getEpisode(db, id!))!);
  const ep = (await getEpisode(db, id!))!;
  assert.notEqual(ep.status, "rejected", ep.last_error ?? "");
  assert.equal(ep.script_json!.beats[0]!.narration, "Bethesda confirmed the move on Xbox Wire this morning.");
  assert.equal(f.checkPrompts!.length, 3, "the mended Short was checked again");
  await db.close();
});

test("FACT_REPAIR on a callback: the same mend, and the chain's own beat rules still hold", async () => {
  const { createEpisode } = await import("../src/episodes.ts");
  const story = {
    id: "starfield-gta",
    detail: "the expansion window",
    kind: "callback",
    angle: "Two waits, one pattern.",
    never_say: [],
    links: [
      { game: "Starfield", aliases: [], year: 2023, fact: "f", outlets: ["IGN"] },
      { game: "Grand Theft Auto VI", aliases: ["GTA 6", "GTA VI"], year: 2026, fact: "f", outlets: ["IGN"] },
    ],
  };
  const script = goodScript({
    beats: [
      { narration: `Bethesda confirmed the Starfield move on Xbox Wire this morning, and ${POLISH}.`, visual: { kind: "date", primary: "Early 2027", secondary: "new window" } },
      { ...goodScript().beats[1]!, narration: "GTA 6 waited longer still, and Rockstar never apologised for it." },
    ],
  });
  const { db, f, s } = await setup({}, { script, factChecks: [polishFail(), polishFail()] });
  const items = [item("Starfield expansion delayed", "IGN", "outlet", 20)];
  const cluster = {
    hash: "callback:starfield-gta",
    headline: "GTA 6's expansion window goes back to Starfield in 2023",
    items,
    sources: ["IGN"],
    hasOfficial: false,
    corroborated: true,
    rumourSignals: false,
    newestAt: new Date().toISOString(),
    score: 0,
    gameHint: "Grand Theft Auto VI",
    visualNeed: "game_footage",
    why: { question: "Why does GTA 6's wait look like Starfield's?", angle: story.angle },
    callback: story,
  } as never;
  assert.ok(await createEpisode(db, "ep_callback_1", cluster, { lane: "news", priority: 50 }));
  await advance(s, (await getEpisode(db, "ep_callback_1"))!);
  const ep = (await getEpisode(db, "ep_callback_1"))!;
  assert.notEqual(ep.status, "rejected", ep.last_error ?? "");
  assert.equal(ep.script_json!.beats[0]!.narration, "Bethesda confirmed the Starfield move on Xbox Wire this morning.");
  // A callback keeps its plan's brief: no Why pick's reason rule, its angle to test.
  assert.doesNotMatch(f.writerPrompts![0]!, /never say why a company or a person did something/);
  assert.match(f.writerPrompts![0]!, /Likely answer to test against the sources: Two waits, one pattern\./);
  await db.close();
});

test("SHORT_FACT_REPAIR=false: a Short with the same clause is dropped as before; FACT_REPAIR itself stays on", async () => {
  const { db, s } = await setup({ shortFactRepair: false }, { script: withPolish(), factChecks: [polishFail(), polishFail()] });
  assert.equal(s.cfg.factRepair, true);
  await tick(s);
  const eps = await listEpisodes(db);
  assert.ok(eps.some((e) => e.status === "rejected"), JSON.stringify(eps.map((e) => e.status)));
  assert.equal((await db.query(`SELECT 1 FROM events WHERE kind = 'fact_repair'`)).length, 0);
  await db.close();
});

test("WHY_ANSWER_CHECK: the refused question counts as covered, and picked again it is refused outright", async () => {
  const { db, f, s, setClock } = await setup({ ...WHY_EVERY_DAY, whyAnswerCheck: true });
  setClock(new Date("2026-11-03T10:30:00Z"));
  const q = "Why did Blizzard stop patching Diablo II?";
  f.whyTopics = [whyTopic("Diablo II", q), whyTopic("Diablo II", q)];
  f.whyAnswers = [{ answered: false, answer: "", evidence: [] }];
  assert.equal(await maybeSelectWhy(s), undefined);
  assert.ok(f.whyPrompts![1]!.includes(`- ${q}`), "listed with the questions covered");
  const [passed] = await db.query<{ detail: { reason: string } }>(`SELECT detail FROM events WHERE kind = 'why_passed'`);
  assert.match(passed!.detail.reason, /is the question just refused/);
  assert.equal(f.whyAnswerPrompts!.length, 1, "no second read is paid for the same question");
  await db.close();
});

// 10 Dec 2026: the Zelda ranking's 111 takes of Liam failed the narration check twice on a few slips, each inside one
// take, and each retry voiced every take again. A fault the local voice's takes can locate is mended there, in the step.
async function voicedInTakes(keys = ["a", "b", "c"]) {
  const set = await setup();
  const kept: Array<string[] | undefined> = [];
  const baseSynth = set.s.synthesise;
  set.s.synthesise = async (text, out, voice, opts) => {
    assert.equal(opts?.keepTakes, true, "the voice step asks the local voice to keep its takes");
    kept.push(
      await fs
        .readFile(path.join(path.dirname(out), "takes", "takes_keep.json"), "utf8")
        .then((t) => JSON.parse(t) as string[], () => undefined),
    );
    const n = await baseSynth(text, out, voice, opts);
    const third = Math.floor(n.words.length / 3);
    return {
      ...n,
      takes: [
        { key: keys[0]!, first: 0, last: third - 1 },
        { key: keys[1]!, first: third, last: 2 * third - 1 },
        { key: keys[2]!, first: 2 * third, last: n.words.length - 1 },
      ],
    };
  };
  return { ...set, kept };
}

test("a slip inside one take of the local voice is voiced again in that take, and the step goes on", async () => {
  const { db, s, kept } = await voicedInTakes();
  let checks = 0;
  s.checkNarration = async (_file, words) => {
    checks++;
    const at = words[Math.floor(words.length / 2)]!.start;
    return checks === 1
      ? { ok: false, issues: [{ at, meant: "", heard: "But" }], drift: 0, matched: 0.99, pauses: [] }
      : { ok: true, issues: [], drift: 0, matched: 1, pauses: [] };
  };
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.attempts, 0, ep.last_error ?? "");
  assert.ok(!["scripted", "failed"].includes(ep.status), ep.status);
  assert.deepEqual(kept, [undefined, ["a", "c"]], "the second voicing keeps the takes without a slip");
  const events = await db.query<{ kind: string; detail: { ok?: boolean; takes?: number[] } }>(
    `SELECT kind, detail FROM events WHERE episode_id = $1 AND kind IN ('take_redo','narration_check') ORDER BY id`,
    [ep.id],
  );
  assert.deepEqual(
    events.map((e) => [e.kind, e.detail.ok ?? e.detail.takes]),
    [
      ["take_redo", [2]],
      ["narration_check", true],
    ],
    "the mended narration's check is the step's one check",
  );
});

test("slips that keep coming back after the take-by-take rounds fall back to voicing the narration again", async () => {
  const { db, s, kept } = await voicedInTakes();
  s.checkNarration = async (_file, words) => ({
    ok: false,
    issues: [{ at: words[Math.floor(words.length / 2)]!.start, meant: "", heard: "Fjep Ship" }],
    drift: 0,
    matched: 0.99,
    pauses: [],
  });
  await tick(s);
  const ep = await only(db);
  assert.equal(ep.status, "scripted");
  assert.equal(ep.attempts, 1);
  assert.match(ep.last_error ?? "", /^narration check failed, voicing again/);
  assert.deepEqual(kept, [undefined, ["a", "c"], ["a", "c"]], "two rounds of the slipped take, then the step gives it back");
  const left = await fs.readdir(path.join(s.cfg.dataDir, "episodes", ep.id, "takes")).catch(() => []);
  assert.deepEqual(left, [], "nothing is kept for the whole re-voice");
});

// 11 Dec 2026: the Ace Combat ranking's takes 9, 18 and 22 slipped the same way in every redo round.
test("a take that slips in two checks running is voiced in parts, not rolled again as it was", async () => {
  const { db, s } = await voicedInTakes();
  const varied: Array<string[] | undefined> = [];
  const synth = s.synthesise;
  s.synthesise = async (text, out, voice, opts) => {
    varied.push(
      await fs
        .readFile(path.join(path.dirname(out), "takes", "takes_vary.json"), "utf8")
        .then((t) => JSON.parse(t) as string[], () => undefined),
    );
    return synth(text, out, voice, opts);
  };
  let checks = 0;
  s.checkNarration = async (_file, words) =>
    ++checks <= 2
      ? { ok: false, issues: [{ at: words[Math.floor(words.length / 2)]!.start, meant: "21 missions.", heard: "" }], drift: 0, matched: 0.99, pauses: [] }
      : { ok: true, issues: [], drift: 0, matched: 1, pauses: [] };
  await tick(s);
  assert.deepEqual(varied, [undefined, undefined, ["b"]], "the first redo rolls it again, the second says it in parts");
  const ep = await only(db);
  const [ev] = await db.query<{ detail: { round: number; takes: number[] } }>(
    `SELECT detail FROM events WHERE episode_id = $1 AND kind = 'take_vary'`,
    [ep.id],
  );
  assert.deepEqual(ev?.detail, { round: 2, takes: [2] });
});

const slipsStay = (s: Awaited<ReturnType<typeof setup>>["s"], issue: { meant: string; heard: string; unheard?: boolean }) => {
  s.checkNarration = async (_file, words) => ({
    ok: false,
    issues: [{ at: words[Math.floor(words.length / 2)]!.start, ...issue }],
    drift: 0,
    matched: 0.99,
    pauses: [],
  });
};

test("a long video whose words are still dropped after every mend is never sent on: it fails to be voiced again", async () => {
  const { db, s } = await voicedInTakes();
  slipsStay(s, { meant: "21 missions.", heard: "" });
  await tick(s);
  let ep = await only(db);
  assert.match(ep.last_error ?? "", /^narration check failed, voicing again/);
  await db.query(`UPDATE episodes SET lane = 'longform', next_attempt_at = NULL`);
  // Long videos move in their own lane (tickLong): one step of it.
  await advance(s, await only(db));
  ep = await only(db);
  assert.equal(ep.status, "scripted", "it waits at the voice step");
  assert.match(ep.last_error ?? "", /^narration check failed after every mend, to be voiced again: .*"21 missions\." came out as "\(nothing\)"/);
  assert.ok(!ep.assets_json?.audio, "no narration is kept for it");
  // Out of tries, it is a failed long video /admin/retry voices again from its script (src/adminretry.ts).
  for (let k = 0; k < 3 && ep.status !== "failed"; k++) {
    await db.query(`UPDATE episodes SET next_attempt_at = NULL`);
    await advance(s, ep);
    ep = await only(db);
  }
  assert.equal(ep.status, "failed");
  assert.equal(revoiceRetry(ep), true);
});

test("a Short, or a long video whose only fault is Whisper's (a word a second listen did not hear, a lone figure), still goes on", async () => {
  for (const [lane, issue] of [
    ["news", { meant: "21 missions.", heard: "" }],
    // (Short words: one of four letters or more heard at the same place twice is the voice's own, "the same slip came back".)
    ["longform", { meant: "", heard: "In Ace", unheard: true }],
    ["longform", { meant: "", heard: "8." }],
    // A name Whisper hears its own way every time: as many words heard as meant.
    ["longform", { meant: "Masanori Kato", heard: "Masa Nori Cato" }],
  ] as const) {
    const { db, s } = await voicedInTakes();
    slipsStay(s, issue);
    await tick(s);
    await db.query(`UPDATE episodes SET lane = $1, next_attempt_at = NULL`, [lane]);
    await advance(s, await only(db));
    const ep = await only(db);
    assert.ok(!["scripted", "failed"].includes(ep.status), `${lane} ${issue.heard}: ${ep.status} ${ep.last_error}`);
    assert.ok(ep.assets_json?.audio);
    await db.close();
  }
});

test("a slip in a sentence said twice voices both copies again: they share one take on disk", async () => {
  const { s, kept } = await voicedInTakes(["a", "b", "b"]);
  let checks = 0;
  s.checkNarration = async (_file, words) =>
    ++checks === 1
      ? { ok: false, issues: [{ at: words[Math.floor(words.length / 2)]!.start, meant: "", heard: "But" }], drift: 0, matched: 0.99, pauses: [] }
      : { ok: true, issues: [], drift: 0, matched: 1, pauses: [] };
  await tick(s);
  assert.deepEqual(kept, [undefined, ["a"]]);
});
