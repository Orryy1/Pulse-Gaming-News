import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { postJsonLong, TAKE_TIMEOUT_MS } from "../src/voice/local.ts";

// 2 Dec 2026: Node's fetch cut every Liam request at 5 minutes (UND_ERR_HEADERS_TIMEOUT) while a cold engine load on a
// shared GPU took 8 minutes, so long videos never got a voice. The take request now has only its own timer.
async function slowServer(delayMs: number) {
  const srv = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () =>
      setTimeout(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ echo: JSON.parse(body) }));
      }, delayMs),
    );
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  return { srv, url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/x` };
}

test("a take may wait far longer than fetch's 5-minute header limit", () => {
  assert.ok(TAKE_TIMEOUT_MS > 5 * 60_000 * 2);
});

test("postJsonLong returns the status and body of a slow answer", async () => {
  const { srv, url } = await slowServer(300);
  try {
    const res = await postJsonLong(url, JSON.stringify({ text: "hi" }), 5_000);
    assert.equal(res.status, 200);
    assert.deepEqual(JSON.parse(res.text), { echo: { text: "hi" } });
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});

test("postJsonLong gives up at its own timeout", async () => {
  const { srv, url } = await slowServer(2_000);
  try {
    await assert.rejects(postJsonLong(url, "{}", 200), /timed out: no answer within/);
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});

test("postJsonLong reports a refused connection", async () => {
  await assert.rejects(postJsonLong("http://127.0.0.1:9/x", "{}", 2_000));
});
