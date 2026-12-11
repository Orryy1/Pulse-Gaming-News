import { test } from "node:test";
import assert from "node:assert/strict";
import { shell } from "../src/web/site.ts";

test("both social cards keep the same escaped preview description", () => {
  const html = shell({title: 'Test "story"', description: 'A & B', canonical: 'https://example.test/',
    body: '', image: 'https://example.test/art.jpg', imageAlt: 'Case & cover'});
  assert.match(html, /property="og:image:alt" content="Case &amp; cover"/);
  assert.match(html, /name="twitter:image:alt" content="Case &amp; cover"/);
  assert.match(html, /name="twitter:description" content="A &amp; B"/);
  assert.match(html, /name="twitter:title" content="Test &quot;story&quot;"/);
});

test("missing art and missing alternative descriptions have safe fallbacks",()=>{
  const opts={title:"A & B", description:"Test", canonical:"https://example.test/",body:""};
  const simple=shell(opts);
  assert.match(simple,/name="twitter:card" content="summary"/);
  assert.doesNotMatch(simple,/og:image|twitter:image/);
  assert.match(shell({...opts,image:"https://example.test/art.jpg"}), /property="og:image:alt" content="A &amp; B"/);
});
