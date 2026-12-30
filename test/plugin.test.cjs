const test = require("node:test");
const assert = require("node:assert/strict");
const {parseHTML} = require("linkedom");
const {engine, scan, baseUrl} = require("../src/engine.cjs");
const {reading} = require("../src/display.cjs");
const {scripts} = require("../renderer-source.cjs");
const base = "http://127.0.0.1:8768/5etools/";
const renderer = engine(scripts, base);

function read(html) {
  const {document} = parseHTML("<div>" + html + "</div>");
  const el = document.firstChild;
  reading(el, {engine:renderer});
  reading(el, {engine:renderer});
  return el;
}

test("all registered tags render in the note DOM", () => {
  const samples = {
    tip:"test|details", actSaveFail:"1", actSave:"dex", atk:"mw", atkr:"rw",
    scaledice:"1d6|1-5|1d6", scaledamage:"1d6|1-5|1d6", loader:"test|https://example.org",
    unit:"2|foot|feet", ability:"str 18", skillCheck:"stealth 5", savingThrow:"dex 3",
    dice:"1d6", damage:"2d6", hit:"3", dc:"14", chance:"50", coinflip:"heads|tails",
    subclassFluff:"Champion|Fighter|PHB|PHB", subclass:"Champion|Fighter|PHB|PHB",
    classFeature:"Action Surge|Fighter||2", subclassFeature:"Improved Critical|Fighter||Champion||3",
    book:"test|PHB", adventure:"test|WDH", filter:"test|spells|level=1", link:"test|https://example.org",
    color:"test|ff0000", font:"test|Georgia", area:"test|abc", card:"test|Deck|DMG"
  };
  assert.ok(renderer.names.length >= 121);
  for (const name of renderer.names) {
    const tag = "{" + name + " " + (samples[name.slice(1)] || "Test") + "}";
    const el = read(tag);
    assert.ok(el.querySelector(".tools5e") && el.textContent && el.textContent !== tag, tag);
    assert.equal(el.querySelector("[onclick],[onmouseover]"), null);
  }
});

test("repeated, nested, legacy and escaped table tags", () => {
  const tag = "{@spell Fireball|PHB|Fuoco}";
  const el = read(tag + " " + tag + " <code>{@b {@monster Goblin}}</code> {@spell light\\|PHB}");
  assert.equal(el.textContent, "Fuoco Fuoco Goblin light");
  assert.equal(el.querySelectorAll("a").length, 4);
  assert.equal(el.querySelector("a").href, base + "spells.html#fireball_phb");
  assert.equal(el.querySelector("b a").href, base + "bestiary.html#goblin_mm");
  assert.equal(read("{@adventure Test|WDH|3|Area One}").querySelector("a").href,base+"adventure.html#wdh,3,area%20one");
});

test("literal contexts, unknown and ignored tags", () => {
  const s = "{@spell fly}";
  const el = read("<pre><code>"+s+"</code></pre><a>"+s+"</a>{@unknown x} {@spell");
  assert.equal(el.querySelector(".tools5e"), null);
  assert.deepEqual([...scan(s, engine(scripts, base, ["spell"]))], []);
});

test("notes cannot attach script handlers or non-web destinations", () => {
  const el = read("{@link test|javascript:alert(1)} {@b &lt;img src=x onerror=alert()&gt;}");
  assert.equal(el.querySelector("a,img,[onerror]"),null);
  assert.equal(baseUrl("file:///etc"),null);
  assert.equal(baseUrl(base+"//"),base);
});
