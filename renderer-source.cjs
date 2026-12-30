const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "renderer");
const crypto=require("node:crypto");
for(const [file,expected] of Object.entries(require("./renderer/lock.json").files)) {
  const local=path.join(root,file.replace(/^(js|css)\//,""));
  if(!fs.existsSync(local)) throw Error("Run npm run renderer first");
  if(crypto.createHash("sha256").update(fs.readFileSync(local)).digest("hex")!==expected)
    throw Error("Unexpected renderer bytes in "+file);
}
exports.read = file => fs.readFileSync(path.join(root, file), "utf8");
exports.scripts = ["parser", "utils", "utils-ui", "render", "render-dice", "bridge"]
  .map(name => exports.read(name + ".js"));
