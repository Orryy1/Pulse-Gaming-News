import { test } from "node:test";
import assert from "node:assert/strict";
import { bestMatch } from "../src/assets/steam.ts";

test("a listing that is the game's name before a subtitle beats a longer-named different game", () => {
  const items = [
    { id: 12200, name: "Bully: Scholarship Edition", type: "app" },
    { id: 793600, name: "Bully Beatdown", type: "app" },
    { id: 2723540, name: "Bully Ball Soccer", type: "app" },
  ] as any;
  assert.equal(bestMatch("Bully", items)?.id, 12200);
  assert.equal(bestMatch("Bully", items.slice(1)), undefined, "an indie that only starts with the name is another game");
  const hades = [
    { id: 1, name: "Hades II Soundtrack", type: "app" },
    { id: 2, name: "Hades", type: "app" },
  ] as any;
  assert.equal(bestMatch("Hades", hades)?.id, 2);
});

test("a spin-off is not the game when the original is not on Steam (Minecraft, 3 Dec)", () => {
  const mc = [
    { id: 1672970, name: "Minecraft Dungeons", type: "app" },
    { id: 1928870, name: "Minecraft Legends", type: "app" },
  ] as any;
  assert.equal(bestMatch("Minecraft", mc), undefined);
  assert.equal(bestMatch("Minecraft Dungeons", mc)?.id, 1672970);
  assert.equal(bestMatch("Elden Ring", [{ id: 1, name: "ELDEN RING NIGHTREIGN", type: "app" }] as any), undefined);
  assert.equal(bestMatch("Hollow Knight", [{ id: 2, name: "Hollow Knight Silksong", type: "app" }] as any), undefined);
  assert.equal(bestMatch("Hollow Knight", [{ id: 1, name: "Hollow Knight: Silksong", type: "app" }, { id: 3, name: "Hollow Knight", type: "app" }] as any)?.id, 3, "the whole name beats a subtitle");
  assert.equal(bestMatch("Mass Effect", [{ id: 1328670, name: "Mass Effect™ Legendary Edition", type: "app" }] as any)?.id, 1328670);
  assert.equal(bestMatch("Metro 2033", [{ id: 286690, name: "Metro 2033 Redux", type: "app" }] as any)?.id, 286690);
  assert.equal(bestMatch("Command & Conquer", [{ id: 1213210, name: "Command & Conquer™ Remastered Collection", type: "app" }] as any)?.id, 1213210);
  assert.equal(bestMatch("Final Fantasy XIV", [{ id: 39210, name: "FINAL FANTASY XIV Online", type: "app" }] as any)?.id, 39210);
  // Editions, years and subtitles still match.
  assert.equal(bestMatch("Grand Theft Auto V", [{ id: 3240220, name: "Grand Theft Auto V Enhanced", type: "app" }] as any)?.id, 3240220);
  assert.equal(bestMatch("Dark Souls", [{ id: 1, name: "DARK SOULS: REMASTERED", type: "app" }] as any)?.id, 1);
  assert.equal(bestMatch("Death Stranding", [{ id: 1, name: "DEATH STRANDING DIRECTOR'S CUT", type: "app" }] as any)?.id, 1);
  assert.equal(bestMatch("Cyberpunk", [{ id: 1091500, name: "Cyberpunk 2077", type: "app" }] as any)?.id, 1091500);
  assert.equal(bestMatch("Black Myth Wukong", [{ id: 1, name: "Black Myth: Wukong", type: "app" }] as any)?.id, 1);
});
