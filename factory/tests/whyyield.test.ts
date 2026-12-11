// The Why lane's yield (10 Dec 2026): 3 of 21 Why Shorts published in the week, 4 dropped by the fact check and 3 as
// thin. The cases below are the real ones from those days (ep_20261210_4e1666cc and the thin Vice City and Resident
// Evil picks); the description's source line is DESC_SOURCES_SCRUB's (tests/descsources.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EXCERPT_NOTE,
  notesWithoutOriginals,
  readWhySource,
  verifiedEvidence,
  whyAnswerPrompt,
  whyAnswerVerdict,
  whyBrief,
  WHY_REASON_RULE,
} from "../src/editorial/why.ts";
import { readPrimaries, refMark } from "../src/discovery/wikirefs.ts";

const NOTES = `Resident Evil was developed over the course of fourteen months as part of an exclusivity deal between Capcom and Nintendo. Mikami decided to produce a remake because he felt that the original had not aged well enough and that the GameCube's capabilities could realise his vision.${refMark(3)}`;

const SAID =
  "Mikami decided to produce a remake because he felt that the original had not aged well enough and that the GameCube's capabilities could realise his vision.";

test("WHY_ANSWER_CHECK: a quoted reason counts only as a whole sentence of its sources, returned as they have it", () => {
  // Case, spacing, curly quotes, the end stop and the reference marks are set aside; the notes' own sentence comes back.
  assert.deepEqual(verifiedEvidence([SAID.toUpperCase()], NOTES), [SAID]);
  assert.deepEqual(verifiedEvidence([SAID.replace(/ /g, "  ").replace(/\.$/, "")], NOTES), [SAID]);
  assert.equal(verifiedEvidence([SAID], NOTES.replace("'", "’")).length, 1);
  // Two whole sentences quoted together count.
  assert.equal(verifiedEvidence([NOTES.replace(/⁽.*$/, "")], NOTES).length, 1);
  // A read that slipped a word still finds its sentence (90% shared), and the notes' words are what is kept.
  assert.deepEqual(verifiedEvidence([SAID.replace("produce", "make")], NOTES), [SAID]);
  // A paraphrase, a remembered reason, a fragment and a line too short to carry one are refused.
  assert.deepEqual(verifiedEvidence(["Mikami remade it because the original looked dated"], NOTES), []);
  assert.deepEqual(verifiedEvidence(["Capcom wanted a GameCube exclusive to sell consoles."], NOTES), []);
  assert.deepEqual(
    verifiedEvidence(["Mikami decided to produce a remake because he felt that the original had not aged well enough"], NOTES),
    [],
    "a cut-off sentence is not the sentence",
  );
  assert.deepEqual(verifiedEvidence(["It aged badly."], "It aged badly. Fans agreed."), []);
});

test("WHY_ANSWER_CHECK: a reported guess, a hedge or a denial is no reason, nor a line leaning on guesses before it", () => {
  const talk =
    "Some fans speculated that the songs were cut because of licensing costs, but Rockstar denied this. Rockstar said the licences for the songs had expired in 2011.";
  assert.deepEqual(verifiedEvidence(["the songs were cut because of licensing costs"], talk), []);
  assert.deepEqual(
    verifiedEvidence(["Some fans speculated that the songs were cut because of licensing costs, but Rockstar denied this."], talk),
    [],
  );
  assert.equal(verifiedEvidence(["Rockstar said the licences for the songs had expired in 2011."], talk).length, 1);
  for (const hedged of [
    "The songs were reportedly cut when the licences for them ran out in 2011.",
    "Insiders believed the songs were cut when the licences for them ran out.",
    "A former developer suggested the songs were cut when the licences ran out.",
    "One designer claimed the songs were cut when the licences ran out in 2011.",
    "The songs may have been cut when the licences for them ran out in 2011.",
    "The songs were possibly cut when the licences for them ran out in 2011.",
    "According to a forum post, the songs were cut when the licences ran out.",
    "The songs were rumoured to be cut when the licences for them ran out.",
    "Players theorised that the songs were cut when the licences ran out.",
  ])
    assert.deepEqual(verifiedEvidence([hedged], `Intro line here. ${hedged} Outro line here.`), [], hedged);
  const set = "Fans offered several explanations for the missing songs. One was that the licences for the songs had run out in 2011.";
  assert.deepEqual(verifiedEvidence(["One was that the licences for the songs had run out in 2011."], set), []);
  // A plain statement after a plain line stands.
  const plain = "The remaster came out in 2021. Rockstar removed the songs because the licences for them had run out.";
  assert.equal(verifiedEvidence(["Rockstar removed the songs because the licences for them had run out."], plain).length, 1);
});

test("WHY_ANSWER_CHECK: sentences split where a sentence ends, never at Dr., U.S. or Mar.", () => {
  const notes =
    "Dr. Mikami told Famitsu in Mar. 2001 that the U.S. version had sold poorly. Capcom remade it because sales of the U.S. version had been poor.";
  assert.deepEqual(verifiedEvidence(["Dr. Mikami told Famitsu in Mar. 2001 that the U.S. version had sold poorly."], notes), [
    "Dr. Mikami told Famitsu in Mar. 2001 that the U.S. version had sold poorly.",
  ]);
  assert.deepEqual(verifiedEvidence(["Dr. Mikami told Famitsu in Mar."], notes), [], "no sentence ends at Mar.");
});

test("WHY_ANSWER_CHECK: the verdict passes a pick only on its sources' own words, an answer that says no more and keeps who said it", () => {
  const ok = whyAnswerVerdict({ answered: true, answer: "Mikami felt the original had not aged well.", evidence: [SAID] }, NOTES);
  assert.equal(ok.ok, true);
  assert.equal(ok.ok && ok.evidence.length, 1);
  // 5 Dec, "Why did Capcom remake the first Resident Evil only six years after it came out?": the sources never said.
  assert.deepEqual(whyAnswerVerdict({ answered: false, answer: "", evidence: [] }, NOTES), {
    ok: false,
    why: "its sources never say why",
  });
  // "Answered" with a reason from memory is no answer.
  const remembered = whyAnswerVerdict(
    { answered: true, answer: "The team was axed.", evidence: ["Rockstar axed the Red Dead team, so another studio built the port."] },
    NOTES,
  );
  assert.equal(remembered.ok, false);
  // A real line quoted beside an answer it never gives is no answer either.
  const beside = whyAnswerVerdict(
    {
      answered: true,
      answer: "Capcom wanted to sell Nintendo consoles to horror fans.",
      evidence: ["Resident Evil was developed over the course of fourteen months as part of an exclusivity deal between Capcom and Nintendo."],
    },
    NOTES,
  );
  assert.deepEqual(beside, { ok: false, why: "the answer given for it says more than the lines it quotes" });
  // An answer that is mostly the lines with one added claim fails at 80%.
  const added = whyAnswerVerdict(
    { answered: true, answer: "Mikami felt the original had not aged well and sales were collapsing.", evidence: [SAID] },
    NOTES,
  );
  assert.equal(added.ok, false);
  // The question's own words count.
  assert.equal(
    whyAnswerVerdict({ answered: true, answer: "Capcom remade it because Mikami felt it had not aged well.", evidence: [SAID] }, NOTES, "Why did Capcom remake Resident Evil?").ok,
    true,
  );
  // An answer that drops who gave the reason states it as fact: refused.
  assert.deepEqual(
    whyAnswerVerdict({ answered: true, answer: "The original had not aged well enough.", evidence: [SAID] }, NOTES),
    { ok: false, why: "the answer given for it drops who gave the reason" },
  );
  assert.match(whyAnswerPrompt(), /not a reason/);
});

test("the Why brief: the quoted lines as the only reason, the answer a labelled summary, the guess labelled, and the reason rule on picks only", async () => {
  const { whyRoomBrief, isWhyPick, BRIEF_OPEN } = await import("../src/editorial/why.ts");
  const checked = whyBrief("Why did Capcom remake Resident Evil?", "Mikami felt it had aged.", undefined, true, [SAID]);
  assert.match(checked, /Why, in the sources' own words \(the only reason you may give/);
  assert.ok(checked.includes(`- "${SAID}"`));
  assert.match(checked, /A summary of those lines, not a source \(never go beyond the quoted lines\): Mikami felt it had aged\./);
  assert.doesNotMatch(checked, /The answer the sources give/);
  const guessed = whyBrief("Why did Capcom remake Resident Evil?", "The GameCube deal.");
  assert.match(guessed, /Likely answer, the editor's guess and not a source; test it against the sources: The GameCube deal\./);
  for (const b of [checked, guessed]) assert.ok(b.includes(WHY_REASON_RULE));
  // A callback, GTA File part or launch-run topic keeps its brief from before: no reason rule, its plan's angle to test.
  const planned = whyBrief("Why does GTA 6 bring back the Cluckin' Bell?", "It goes back to San Andreas.", undefined, false, [], false);
  assert.ok(!planned.includes(WHY_REASON_RULE));
  assert.match(planned, /Likely answer to test against the sources: It goes back to San Andreas\./);
  assert.equal(isWhyPick({ why: {} }), true);
  for (const c of [{ why: {}, callback: {} }, { why: {}, gtaFile: {} }, { why: {}, run: true }, {}]) assert.equal(isWhyPick(c), false);
  // The room's brief is marked as not a source from its first line to its last.
  const room = whyRoomBrief("Why did Capcom remake Resident Evil?", "Mikami felt it had aged.", [SAID]);
  assert.ok(room.startsWith(BRIEF_OPEN) && room.trimEnd().endsWith("</brief>"));
  assert.match(room, /Every angle and every draft answers this question/);
  assert.match(WHY_REASON_RULE, /only a headline/);
});

test("a Why source: the research notes kept, an original fetched again only when it is still the piece read, else its excerpt marked as one, never a bare headline", async () => {
  const fetched: string[] = [];
  const excerpt = "Polygon reported that the port was handled by Double Eleven after years of requests.";
  const fetch = async (url: string) => {
    fetched.push(url);
    if (url.includes("polygon")) return { url, title: "Polygon", text: `Intro. ${excerpt} ${"More of the article. ".repeat(20)}` };
    if (url.includes("walled")) return { url, title: "Consent", text: "We value your privacy. Accept all cookies to continue. ".repeat(10) };
    return undefined;
  };
  const notes = await readWhySource(
    { url: "https://en.wikipedia.org/wiki/Red_Dead_Redemption", title: "Red Dead Redemption", summary: "" },
    fetch,
    "Notes on the question. ".repeat(20),
  );
  assert.match(notes!.text, /^Notes on the question/);
  assert.equal(fetched.length, 0, "the notes are not fetched again as the article's generic extract");
  const live = await readWhySource({ url: "https://polygon.example/x", title: "P", summary: excerpt }, fetch);
  assert.match(live!.text, /^Intro\. Polygon reported/, "the whole piece when it still opens");
  // A cookie wall is not the article: the excerpt stands, marked so the fact check never takes it for the whole piece.
  const walled = await readWhySource({ url: "https://walled.example/x", title: "W", summary: excerpt }, fetch);
  assert.equal(walled!.text, `${EXCERPT_NOTE}\n${excerpt}`);
  // 10 Dec: Ars Technica's piece reached the writer as a headline; now its excerpt does.
  const ars = await readWhySource(
    { url: "https://arstechnica.example/axed", title: "Rockstar cleans house", summary: "Many of those people won't have to worry about the conditions anymore." },
    fetch,
  );
  assert.match(ars!.text, /not the whole article\.\)\nMany of those people won't have to worry/);
  assert.equal(await readWhySource({ url: "https://dead.example/y", title: "Gone", summary: "" }, fetch), undefined);
  // An old episode without notes reads its Wikipedia page as before.
  await readWhySource({ url: "https://en.wikipedia.org/wiki/Halo", title: "Halo", summary: "" }, fetch);
  assert.ok(fetched.includes("https://en.wikipedia.org/wiki/Halo"));
});

test("a Why Short's notes leave the originals to their own sources; the answer check still reads them", () => {
  const research = `Lead on the question. Rockstar ported it in 2024.\n\n[Polygon] RDR on PC (2024) ⁽¹⁾\nPolygon excerpt.\n\n[IGN] Review ⁽²⁾\nIGN excerpt.`;
  assert.equal(notesWithoutOriginals(research, [{ outlet: "IGN" }, { outlet: "Polygon" }]), "Lead on the question. Rockstar ported it in 2024.");
  assert.equal(notesWithoutOriginals(research, []), research);
});

test("PRIMARY_SOURCES: each original read keeps the excerpt added under its header", async () => {
  const article = {
    title: "GTA",
    url: "https://en.wikipedia.org/wiki/GTA",
    text: `Rockstar confirmed development in February 2022.${refMark(1)}`,
    refs: [
      {
        n: 1,
        outlet: "Rockstar Games",
        title: "A Message",
        url: "https://dead.example/y",
        archive: "https://web.archive.org/y",
      },
    ],
  };
  const out = await readPrimaries(article, async (u) =>
    u.includes("archive")
      ? {
          title: "t",
          text: `${"Header filler. ".repeat(20)}\nRockstar Games confirmed in February 2022 that development of the next Grand Theft Auto is well underway.`,
        }
      : undefined,
  );
  // Read through the archive but recorded at the dead original: the excerpt is what a later read can rely on.
  assert.equal(out.primaries![0]!.url, "https://dead.example/y");
  assert.match(
    out.primaries![0]!.excerpt!,
    /^Rockstar Games confirmed in February 2022/,
  );
});

test("the plain writer: a Why pick reads the reason rule and its lines; a GTA File part and a callback keep the brief they had", async () => {
  const { writeScript } = await import("../src/editorial/editorial.ts");
  const { goodScript, item } = await import("./helpers.ts");
  const seen: string[] = [];
  const llm = { structured: async (req: { content: string }) => (seen.push(req.content), goodScript()) } as never;
  const base = {
    hash: "why:x",
    headline: "Why did Capcom remake Resident Evil?",
    items: [item("Resident Evil", "IGN")],
    sources: ["IGN"],
    hasOfficial: false,
    corroborated: true,
    rumourSignals: false,
    newestAt: new Date().toISOString(),
    score: 0,
    gameHint: "Resident Evil",
    visualNeed: "game_footage",
    why: { question: "Why did Capcom remake Resident Evil?", angle: "Mikami felt it had aged.", evidence: [SAID] },
  };
  const articles = [{ url: "https://ign.example/re", title: "RE", text: NOTES }];
  await writeScript(llm, base as never, articles, { mustLabelRumour: false });
  assert.ok(seen[0]!.includes(WHY_REASON_RULE) && seen[0]!.includes(`- "${SAID}"`), "a Why pick");
  const file = { name: "GTA VI File", franchise: "GTA", part: 2, recap: "r", facts: ["f"], ownFootage: false };
  await writeScript(llm, { ...base, run: true, gtaFile: file } as never, articles, { mustLabelRumour: false });
  await writeScript(llm, { ...base, callback: { id: "c", detail: "d", kind: "callback", angle: "a", never_say: [], links: [] } } as never, articles, {
    mustLabelRumour: false,
  });
  for (const content of seen.slice(1)) {
    assert.ok(!content.includes(WHY_REASON_RULE), "no reason rule written for a checked answer");
    assert.ok(!content.includes("A summary of those lines"), "no checked-answer wording");
    assert.match(content, /Likely answer to test against the sources: Mikami felt it had aged\./);
  }
});

test("WHY_ANSWER_CHECK: plain prose is not refused: a lone letter ends a sentence, a named person's belief is their reason, a pronoun is no speaker", () => {
  const gta = "Rockstar released Grand Theft Auto V. The game sold eleven million copies on its first day because fans had waited five years.";
  assert.equal(verifiedEvidence(["The game sold eleven million copies on its first day because fans had waited five years."], gta).length, 1);
  for (const named of [
    "According to director Shinji Mikami, the remake was made because the original had not aged well.",
    "Mikami believed the original game had aged badly and wanted to remake it.",
    "Houser suggested the team cut the mode because it was not ready in time.",
    "In an interview Mikami argued that the original had not aged well enough to sell again.",
  ])
    assert.equal(verifiedEvidence([named], `Intro line here. ${named}`).length, 1, named);
  const lean = "According to the original director, the studio needed money badly. This was why the sequel was cancelled after two years of work.";
  assert.equal(verifiedEvidence(["This was why the sequel was cancelled after two years of work."], lean).length, 1);
  const she = "She said the team wanted the game to feel less like a horror film.";
  assert.equal(whyAnswerVerdict({ answered: true, answer: "The team wanted the game to feel less like a horror film.", evidence: [she] }, `Intro. ${she}`).ok, true);
});

test("WHY_ANSWER_CHECK: an answer that turns its lines round, or adds a figure or a name, is refused", () => {
  const cut = "Rockstar cut the songs because the music licences had run out.";
  const notes = `Intro line here. ${cut}`;
  const verdict = (answer: string) => whyAnswerVerdict({ answered: true, answer, evidence: [cut] }, notes);
  assert.equal(verdict("Rockstar cut the songs because the licences had run out.").ok, true);
  assert.deepEqual(verdict("Rockstar didn't cut the songs because the licences had run out."), {
    ok: false,
    why: "the answer given for it does not keep its lines' not",
  });
  // A "not" dropped turns them round just as one added does.
  const kept = "The radio songs were not removed because the licences had expired in 2011, Rockstar said.";
  assert.deepEqual(
    whyAnswerVerdict(
      {
        answered: true,
        answer: "Rockstar said the radio songs were removed because the licences had expired in 2011.",
        evidence: [kept],
      },
      `Intro line here. ${kept}`,
    ),
    { ok: false, why: "the answer given for it does not keep its lines' not" },
  );
  assert.equal(
    whyAnswerVerdict(
      { answered: true, answer: "Rockstar said the radio songs were not removed because the licences had expired in 2011.", evidence: [kept] },
      `Intro line here. ${kept}`,
    ).ok,
    true,
  );
  assert.equal(verdict("Rockstar cut the songs in 2014 because the licences had run out.").ok, false);
  assert.equal(verdict("Rockstar cut the songs because Sony's licences had run out.").ok, false);
});
