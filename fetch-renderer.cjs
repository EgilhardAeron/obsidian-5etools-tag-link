const fs=require("node:fs");
const path=require("node:path");
const crypto=require("node:crypto");
const {files,commit}=require("./renderer/lock.json");

async function install(file,hash) {
  const relative=file.replace(/^(js|css)\//,"");
  const dest=path.join(__dirname,"renderer",relative);
  if (fs.existsSync(dest)) return;
  let bytes;
  if (process.env.RENDERER_DIR) bytes=fs.readFileSync(path.join(process.env.RENDERER_DIR,relative));
  else {
    const response=await fetch("https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/"+commit+"/"+file);
    if (!response.ok) throw Error(file+" HTTP "+response.status);
    bytes=Buffer.from(await response.arrayBuffer());
  }
  if(crypto.createHash("sha256").update(bytes).digest("hex")!==hash) throw Error("Checksum mismatch for "+file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,bytes,{flag:"wx"});
}
Promise.all(Object.entries(files).map(args=>install(...args))).catch(error=>{console.error(error);process.exitCode=1;});
