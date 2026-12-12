// The watch's sign-in check (src/handsoff/gate.ts signInProblem): a signed-out Claude exe is never counted as a fix
// session. 9-10 Dec 2026: every session for 21 hours printed one API error and quit.
import test from "node:test";
import assert from "node:assert/strict";
import { signInProblem } from "../src/handsoff/gate.ts";

test("signed out: the status names it", () => {
  const out = JSON.stringify({ loggedIn: false, authMethod: "none", apiProvider: "firstParty" }, null, 2);
  assert.match(signInProblem(out) ?? "", /signed out/);
});

test("signed in: no problem", () => {
  assert.equal(signInProblem(JSON.stringify({ loggedIn: true, authMethod: "claude.ai" })), undefined);
});

test("unreadable answers never block a launch", () => {
  assert.equal(signInProblem(""), undefined);
  assert.equal(signInProblem("error: unknown command auth"), undefined);
  assert.equal(signInProblem("{not json}"), undefined);
  assert.equal(signInProblem(JSON.stringify({ authMethod: "none" })), undefined);
});

test("a warning line before the JSON is skipped", () => {
  const out = `Warning: this sign-in can end at any time\n${JSON.stringify({ loggedIn: false })}`;
  assert.match(signInProblem(out) ?? "", /signed out/);
});

test("a sign-in refusal is marked, not told apart by its wording", async () => {
  const { SignInError } = await import("../src/handsoff/gate.ts");
  const e = new SignInError("anything at all");
  assert.ok(e instanceof SignInError && e instanceof Error && e.signIn);
  assert.ok(!(new Error("Claude Code on the PC is signed out") instanceof SignInError));
});

test("a real call refused for its key or sign-in blocks a launch (11 Dec)", async () => {
  const { probeProblem } = await import("../src/handsoff/gate.ts");
  const scoped = "API Error: 400 This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header";
  assert.match(probeProblem(scoped) ?? "", /cannot reach Claude: API Error: 400/);
  assert.match(probeProblem("Failed to authenticate: this login reached its time limit and cannot be renewed.") ?? "", /cannot reach/);
  assert.match(probeProblem("Not logged in · Please run /login") ?? "", /cannot reach/);
  assert.match(probeProblem("API Error: 400 Your credit balance is too low to access the Anthropic API.") ?? "", /cannot reach/);
});

test("a working or silent test call never blocks a launch", async () => {
  const { probeProblem } = await import("../src/handsoff/gate.ts");
  assert.equal(probeProblem("ready"), undefined);
  assert.equal(probeProblem(""), undefined);
  assert.equal(probeProblem("API Error: 529 Overloaded"), undefined);
  assert.equal(probeProblem("Ready.\nThe word you asked for."), undefined);
});
