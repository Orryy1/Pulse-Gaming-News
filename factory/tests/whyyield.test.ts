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

test("WHY_ANSWER_CHECK: a quoted reason counts only as a whole sentence its sources say word for word", () => {
  const said =
    "Mikami decided to produce a remake because he felt that the original had not aged well enough and that the GameCube's capabilities could realise his vision.";
  // Case, spacing, curly quotes, the end stop and the reference marks are set aside; the words are not.
  assert.deepEqual(verifiedEvidence([said.toUpperCase()], NOTES), [said.toUpperCase()]);
  assert.equal(verifiedEvidence([said.replace(/ /g, "  ").replace(/\.$/, "")], NOTES).length, 1);
  assert.equal(verifiedEvidence([said], NOTES.replace("'", "’")).length, 1);
  // Two whole sentences quoted together count.
  assert.equal(verifiedEvidence([NOTES.replace(/⁽.*$/, "")], NOTES).length, 1);
  // A paraphrase, a remembered reason, a fragment and a line too short to carry one are refused.
  assert.deepEqual(verifiedEvidence(["Mikami remade it because the original looked dated"], NOTES), []);
  assert.deepEqual(verifiedEvidence(["Capcom wanted a GameCube exclusive to sell consoles."], NOTES), []);
  assert.deepEqual(
    verifiedEvidence(["Mikami decided to produce a remake because he felt that the original had not aged well enough"], NOTES),
    [],
    "a cut-off sentence is not the sentence",
  );
  assert.deepEqual(verifiedEvidence(["It aged badly."], "It aged badly. Fans agreed."), []);
  // A fragment never drops the guess around it, and a reported guess or denial is no reason.
  const talk =
    "Some fans speculated that the songs were cut because of licensing costs, but Rockstar denied this. Rockstar said the licences for the songs had expired in 2011.";
  assert.deepEqual(verifiedEvidence(["the songs were cut because of licensing costs"], talk), []);
  assert.deepEqual(
    verifiedEvidence(["Some fans speculated that the songs were cut because of licensing costs, but Rockstar denied this."], talk),
    [],
  );
  assert.equal(verifiedEvidence(["Rockstar said the licences for the songs had expired in 2011."], talk).length, 1);
});

test("WHY_ANSWER_CHECK: the verdict passes a pick only on its sources' own words, and an answer that says no more", () => {
  const line =
    "Mikami decided to produce a remake because he felt that the original had not aged well enough and that the GameCube's capabilities could realise his vision.";
  const ok = whyAnswerVerdict({ answered: true, answer: "Mikami felt the original had not aged well.", evidence: [line] }, NOTES);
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
  assert.match(whyAnswerPrompt(), /not a reason/);
});

test("the Why brief: the sources' answer and its lines when checked, the editor's guess to test when not, and the reason rule always", () => {
  const checked = whyBrief(
    "Why did Capcom remake Resident Evil?",
    "Mikami felt it had aged.",
    undefined,
    true,
    [
      "Mikami decided to produce a remake because he felt that the original had not aged well enough",
    ],
  );
  assert.match(
    checked,
    /The answer the sources give: Mikami felt it had aged\./,
  );
  assert.match(checked, /- "Mikami decided to produce a remake because/);
  assert.doesNotMatch(checked, /Likely answer/);
  const guessed = whyBrief(
    "Why did Capcom remake Resident Evil?",
    "The GameCube deal.",
  );
  assert.match(
    guessed,
    /Likely answer to test against the sources: The GameCube deal\./,
  );
  for (const b of [checked, guessed]) assert.ok(b.includes(WHY_REASON_RULE));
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
