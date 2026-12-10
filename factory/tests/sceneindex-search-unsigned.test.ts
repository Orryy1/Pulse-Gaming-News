// The scene index's source searches are never signed in (10 Dec 2026), even on a build that has the download account's
// cookies: a search the Data API could not answer went to YouTube's search page on that account's small ration. This
// captures the arguments yt-dlp is started with (child_process.execFile replaced before build.ts loads it).
import { test } from "node:test";
import assert from "node:assert/strict";
import cp from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import util from "node:util";
import { syncBuiltinESMExports } from "node:module";
import { tmpDir } from "./helpers.ts";

const calls: string[][] = [];
const MOVIE = {
  id: "mmmmmmmmmmm",
  title: "Half-Life: Blue Shift All Cutscenes Full Movie",
  uploader: "Game Cinema",
  duration: 9000,
  height: 1080,
  view_count: 1000,
};
const fake = Object.assign(() => undefined, {
  [util.promisify.custom]: async (_cmd: string, args: string[]) => {
    calls.push([...args]);
    // A search answers with one upload; a details call with the same upload in full.
    const search = args.some((a) => a.startsWith("ytsearch"));
    return {
      stdout: search ? `${JSON.stringify(MOVIE)}\n` : JSON.stringify(MOVIE),
      stderr: "",
    };
  },
});
const real = cp.execFile;
(cp as { execFile: unknown }).execFile = fake;
syncBuiltinESMExports();
const { chooseSource, fetcherRun } = await import("../src/sceneindex/build.ts");
(cp as { execFile: unknown }).execFile = real;
syncBuiltinESMExports();

test("a build with cookies signs its details call in, never its searches", async () => {
  process.env.DATA_DIR = await tmpDir();
  const cookies = path.join(process.env.DATA_DIR, "cookies.txt");
  fs.writeFileSync(cookies, "# Netscape HTTP Cookie File\n");
  // Control: the capture sees a signed call when one is made.
  calls.length = 0;
  await fetcherRun({ ytdlp: "yt-dlp", cookiesFile: cookies }, [
    "--dump-single-json",
    "https://www.youtube.com/watch?v=mmmmmmmmmmm",
  ]);
  assert.ok(
    calls[0]?.includes("--cookies"),
    "control: a details call with cookies is signed in",
  );
  calls.length = 0;
  const pick = await chooseSource(
    "Half-Life: Blue Shift",
    { ytdlp: "yt-dlp", maxHours: 12, cookiesFile: cookies },
    { complete: true },
  );
  assert.equal(pick?.videoId, MOVIE.id);
  const searches = calls.filter((a) => a.some((x) => x.startsWith("ytsearch")));
  assert.ok(searches.length > 0, "the searches ran through the capture");
  for (const a of searches)
    assert.ok(
      !a.includes("--cookies"),
      `a search went signed in: ${a.join(" ")}`,
    );
  const details = calls.filter((a) => a.includes("--dump-single-json"));
  assert.ok(
    details.length > 0 && details.every((a) => a.includes("--cookies")),
    "the details call is signed in",
  );
});
