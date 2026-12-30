const test = require("node:test");
const assert = require("node:assert/strict");
const {engine} = require("../src/engine.cjs");
const {scripts} = require("../renderer-source.cjs");
const {parseLine} = require("../src/embed.cjs");
const renderer = engine(scripts, "https://5e.tools/");

test("embed resolves the canonical entity independently of its alias", () => {
  const {meta} = parseLine("{@monster Goblin|MM|Sentinella}", renderer);
  assert.equal(meta.page, "bestiary.html");
  assert.equal(meta.hash, "goblin_mm");
  assert.equal(meta.source, "MM");
  assert.equal(parseLine("{@spell Fireball}", renderer).meta.hash, "fireball_phb");
  assert.ok(parseLine("{@creature Goblin|MM||scaled=3}", renderer).meta.customHashId);
});

test("embed preserves inline tags and rejects ambiguous lines", () => {
  assert.equal(parseLine("{@dice 1d20}", renderer).meta, null);
  for (const text of ["{@spell Fireball} {@spell Fly}", "prefix {@spell Fly}", "{@unknown x}", "{@spell"]) {
    assert.equal(parseLine(text, renderer), null);
  }
});
