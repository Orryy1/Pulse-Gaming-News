// The 9 Dec 2026 restyle of the HyperFrames templates used new opacities of the Pulse amber (0.06, 0.16, 0.2, 0.9);
// applyThemeToHtml only knew a fixed list, so those stayed amber on the green and purple channels.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { applyThemeToHtml, getChannelTheme } = require("../../lib/studio/v2/channel-themes");

const TEMPLATES = ["hf-thumbnail", "hf-opener", "hf-context", "hf-source", "hf-quote", "hf-timeline", "hf-takeaway"];
const AMBER = /#ff6b1a|rgba\(\s*255\s*,\s*107\s*,\s*26\b/i;

for (const channel of ["stacked", "the-signal"]) {
  test(`no Pulse amber is left in any template themed for ${channel}`, () => {
    for (const t of TEMPLATES) {
      const html = fs.readFileSync(path.join(__dirname, "..", "..", "experiments", t, "index.html"), "utf8");
      assert.doesNotMatch(applyThemeToHtml(html, getChannelTheme(channel)), AMBER, t);
    }
  });
}

test("any opacity of the amber takes the channel colour at the same opacity", () => {
  const theme = getChannelTheme("stacked");
  const out = applyThemeToHtml("a rgba(255, 107, 26, 0.06) b rgba(255,107,26,0.9) c", theme);
  assert.doesNotMatch(out, AMBER);
  assert.match(out, /, 0\.06\)/);
  assert.match(out, /, 0\.9\)/);
});
