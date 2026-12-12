import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { serveDir } from "../src/render/render.ts";

test("render reads only the requested portion of a local video", async (t) => {
  const files = await fs.mkdtemp(path.join(os.tmpdir(), "media-serve-"));
  const bytes = Buffer.alloc(64 * 1024);
  for (let n = 0; n < bytes.length; n++) bytes[n] = n % 251;
  await fs.writeFile(path.join(files, "my clip.mp4"), bytes);
  await fs.writeFile(path.join(files, "empty.mp4"), "");
  const server = await serveDir(files);
  t.after(async () => {
    await server.close();
    await fs.rm(files, { recursive: true, force: true });
  });
  const url = server.url + "/my%20clip.mp4?v=1";
  await t.test("complete and HEAD responses", async () => {
    const head = await fetch(url, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get("content-length"), String(bytes.length));
    assert.equal(head.headers.get("accept-ranges"), "bytes");
    assert.equal(head.headers.get("content-type"), "video/mp4");
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const response = await fetch(url);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  });
  for (const [range, start, end] of [
    ["0-0", 0, 0],
    ["65530-", 65530, 65535],
    ["-16", 65520, 65535],
    ["1200-1500", 1200, 1500],
    ["65500-80000", 65500, 65535],
  ] as const) {
    await t.test(range, async () => {
      const res = await fetch(url, { headers: { Range: "bytes=" + range } });
      assert.equal(res.status, 206);
      assert.equal(
        res.headers.get("content-range"),
        "bytes " + start + "-" + end + "/" + bytes.length,
      );
      assert.equal(res.headers.get("content-length"), String(end - start + 1));
      assert.deepEqual(
        Buffer.from(await res.arrayBuffer()),
        bytes.subarray(start, end + 1),
      );
    });
  }
  await t.test("unsatisfiable and empty ranges", async () => {
    for (const range of ["65536-", "-0", "200-100"]) {
      const res = await fetch(url, { headers: { Range: "bytes=" + range } });
      assert.equal(res.status, 416);
      assert.equal(res.headers.get("content-range"), "bytes */65536");
      await res.arrayBuffer();
    }
    const empty = await fetch(server.url + "/empty.mp4");
    assert.equal((await empty.arrayBuffer()).byteLength, 0);
    const out = await fetch(server.url + "/empty.mp4", {
      headers: { Range: "bytes=0-2" },
    });
    assert.equal(out.status, 416);
  });
  await t.test(
    "missing media and cancelled transfers leave the next read usable",
    async () => {
      assert.equal((await fetch(server.url + "/missing")).status, 404);
      const response = await fetch(url);
      await response.body?.cancel();
      const next = await fetch(url, { headers: { Range: "bytes=100-150" } });
      assert.equal((await next.arrayBuffer()).byteLength, 51);
    },
  );
});
