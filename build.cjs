const fs = require("node:fs");
const { scripts, read } = require("./renderer-source.cjs");
const licenses = ["htmlparser2","entities","domhandler","domutils","domelementtype","dom-serializer"]
  .map(name => name + "\n" + fs.readFileSync("node_modules/" + name + "/LICENSE", "utf8")).join("\n");
const css = ["bootstrap.css","main.css"].map(name => read(name).trim()).join("</style><style>")
  .replace(/url\(["']?\.\.\/fonts\/([\w.-]+\.woff2)["']?\)/g, (_, file) =>
    "url(data:font/woff2;base64," + fs.readFileSync("renderer/fonts/" + file).toString("base64") + ")");
const previous = fs.existsSync("main.js") ? fs.readFileSync("main.js") : null;
const result = require("esbuild").buildSync({
  entryPoints: ["src/main.cjs"], bundle: true, platform: "node", target: "node20",
  external: ["obsidian", "@codemirror/*"], write: false,
  define: { DICE_CSS: JSON.stringify(css), RENDERER_SCRIPTS: JSON.stringify(scripts) },
  banner: { js: "/* 5etools renderer\n" + read("LICENSE.md") + "\n" + licenses + "\n*/" },
});
if (previous && !previous.equals(fs.readFileSync("main.js"))) throw Error("main.js changed during build");
fs.writeFileSync("main.js", result.outputFiles[0].contents, {flag: previous ? "w" : "wx"});
