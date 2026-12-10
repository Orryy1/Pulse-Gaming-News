// DESC_SOURCES_SCRUB: the description's "Sources:" line keeps only the story's own sources (two Why Shorts dropped on
// 4 and 9 Dec 2026 for a publisher named only in the background notes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { givenSources, hostOf, scrubScriptSourceLine, scrubSourceLine, sourceLineGiven, vaultOutlets } from "../src/editorial/credits.ts";
import { loadConfig } from "../src/config.ts";

test("the 4 Dec Liberty City line loses Take-Two and keeps the outlets it was given", () => {
  const given = givenSources({
    outlets: ["IGN", "1Up.com", "GameSpot", "AFTVnews"],
  });
  const d =
    "How Rockstar fit Liberty City on a PSP.\n\nSources: IGN, 1Up.com, Take-Two Interactive, GameSpot, AFTVnews.\n#GTA";
  const r = scrubSourceLine(d, given);
  assert.deepEqual(r.removed, ["Take-Two Interactive"]);
  assert.equal(
    r.text,
    "How Rockstar fit Liberty City on a PSP.\n\nSources: IGN, 1Up.com, GameSpot, AFTVnews.\n#GTA",
  );
});

test("the 9 Dec first-person line loses Rockstar Games; a document entry keeps its outlet", () => {
  const brief =
    "PULSE FACT VAULT (...)\nGrand Theft Auto V:\n- Released 17 September 2013 [Hardcore Gamer, review: https://hardcoregamer.com/x]\n- Publisher Rockstar Games [Steam, store page: https://store.steampowered.com/app/271590]";
  const given = givenSources({
    outlets: ["IGN", "Steam"],
    extra: vaultOutlets(brief),
  });
  const r = scrubSourceLine(
    "Sources: Hardcore Gamer's PS5 review, IGN's PS4/Xbox One and PC reviews, Rockstar Games.",
    given,
  );
  assert.deepEqual(r.removed, ["Rockstar Games"]);
  assert.equal(
    r.text,
    "Sources: Hardcore Gamer's PS5 review, IGN's PS4/Xbox One and PC reviews.",
  );
});

test("vault outlets come from the fact tags, never the brief's prose or the placeholder", () => {
  const brief =
    "Rockstar Games made it.\n- Sold 5 million [Take-Two, press release: https://x.com/a]\n- Thing [source, web page: https://y.com]";
  assert.deepEqual(vaultOutlets(brief), ["Take-Two"]);
  assert.deepEqual(vaultOutlets(undefined), []);
});

test("a no-serial-comma pair is two outlets; Pulse always stays; an emptied line goes", () => {
  const given = ["GameSpot"];
  const a = scrubSourceLine("Sources: GameSpot and Eurogamer / Pulse", given);
  assert.deepEqual(a.removed, ["Eurogamer"]);
  assert.equal(a.text, "Sources: GameSpot, Pulse");
  const b = scrubSourceLine(
    "Watch to the end.\nSource: Kotaku\nSubscribe.",
    given,
  );
  assert.equal(b.text, "Watch to the end.\nSubscribe.");
  const c = scrubSourceLine("Sources: GameSpot, Kotaku", given);
  assert.equal(c.text, "Source: GameSpot");
});

test("nothing given, nothing judged; a clean line and a description without one come back unchanged", () => {
  const d = "Sources: Take-Two Interactive, IGN";
  assert.equal(scrubSourceLine(d, []).text, d);
  assert.equal(scrubSourceLine(d, []).removed.length, 0);
  const clean = "Sources: IGN, GameSpot.";
  assert.equal(scrubSourceLine(clean, ["IGN", "GameSpot"]).text, clean);
  const none = "No source line here. The sources were great.";
  assert.equal(scrubSourceLine(none, ["IGN"]).text, none);
});

test("DESC_SOURCES_SCRUB is on by default and can be switched off", () => {
  const before = process.env.DESC_SOURCES_SCRUB;
  try {
    delete process.env.DESC_SOURCES_SCRUB;
    assert.equal(loadConfig().descSourcesScrub, true);
    process.env.DESC_SOURCES_SCRUB = "false";
    assert.equal(loadConfig().descSourcesScrub, false);
  } finally {
    if (before === undefined) delete process.env.DESC_SOURCES_SCRUB;
    else process.env.DESC_SOURCES_SCRUB = before;
  }
});

test("review fixes: whole-entry match, dates kept, serial comma, hosts, CRLF, case, bullets", () => {
  // A possessive before the outlet: judged on the whole entry too.
  assert.equal(scrubSourceLine("Sources: Marvel's Spider-Man 2 review by IGN, Kotaku.", ["IGN", "Kotaku"]).removed.length, 0);
  // Dates and figures are not names.
  const d = scrubSourceLine("Sources: IGN review, 12 March 2013; Take-Two.", ["IGN"]);
  assert.deepEqual(d.removed, ["Take-Two"]);
  assert.equal(d.text, "Sources: IGN review, 12 March 2013.");
  // A serial comma never leaves "and X" behind.
  const s = scrubSourceLine("Sources: IGN, Take-Two, and GameSpot.", ["IGN", "GameSpot"]);
  assert.deepEqual(s.removed, ["Take-Two"]);
  assert.equal(s.text, "Sources: IGN, GameSpot.");
  // A site known by its host stays; a publisher in a path does not get in.
  const given = sourceLineGiven({
    items: [{ source: "Rockstar Games", url: "https://www.rockstargames.com/newswire/article/take-two-results" }],
    articles: [{ url: "https://www.nintendolife.com/news/x" }],
    steam: false,
  });
  const h = scrubSourceLine("Sources: Rockstar Newswire, Nintendo Life, Take-Two Interactive", given);
  assert.deepEqual(h.removed, ["Take-Two Interactive"]);
  assert.equal(hostOf("not a url"), undefined);
  // CRLF kept on a rewritten line.
  assert.equal(scrubSourceLine("Intro\r\nSources: IGN, Kotaku.\r\nEnd\r\n", ["IGN"]).text, "Intro\r\nSource: IGN.\r\nEnd\r\n");
  // Any case, and a bulleted list under a bare heading.
  assert.equal(scrubSourceLine("SOURCES: IGN, Kotaku", ["IGN"]).text, "SOURCE: IGN");
  assert.equal(
    scrubSourceLine("Sources:\n- IGN\n- Take-Two Interactive\nSubscribe.", ["IGN"]).text,
    "Sources:\n- IGN\nSubscribe.",
  );
  assert.equal(scrubSourceLine("Sources:\n- Take-Two\nSubscribe.", ["IGN"]).text, "Subscribe.");
  // Long whitespace runs stay fast.
  const t0 = Date.now();
  scrubSourceLine(`Sources: IGN${" ".repeat(30000)}x`, ["IGN"]);
  assert.ok(Date.now() - t0 < 500);
});

test("a script's description is scrubbed; an untouched script comes back as it was", () => {
  const sc = { youtube: { description: "Why.\nSources: IGN, Take-Two." }, hook: "x" };
  const r = scrubScriptSourceLine(sc, ["IGN"]);
  assert.equal(r.script.youtube.description, "Why.\nSource: IGN.");
  assert.equal(r.script.hook, "x");
  assert.equal(scrubScriptSourceLine(r.script, ["IGN"]).script, r.script);
});
