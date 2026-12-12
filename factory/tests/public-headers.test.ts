import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { applyPublicHeaders } from "../src/web/public-headers.ts";

test("public responses retain security headers and stricter route privacy", async (t) => {
  const server = http.createServer((req, res) => {
    applyPublicHeaders(res);
    if (req.url === "/private") {
      res.writeHead(200, { "referrer-policy": "no-referrer" });
    } else {
      res.writeHead(404, { "content-type": "text/plain" });
    }
    res.end("test");
  });
  server.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  for (const path of ["/missing", "/private"]) {
    const response: Response = await fetch(
      "http://127.0.0.1:" + address.port + path,
    );
    const headers = response.headers;
    assert.equal(await response.text(), "test");
    assert.equal(response.status, path === "/missing" ? 404 : 200);
    assert.equal(headers.get("strict-transport-security"), "max-age=31536000");
    assert.match(
      headers.get("content-security-policy") ?? "",
      /frame-ancestors 'self'/,
    );
    assert.equal(headers.get("x-frame-options"), "SAMEORIGIN");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      headers.get("permissions-policy"),
      "camera=(), microphone=(), geolocation=()",
    );
    assert.equal(
      headers.get("referrer-policy"),
      path === "/private" ? "no-referrer" : "strict-origin-when-cross-origin",
    );
  }
});
