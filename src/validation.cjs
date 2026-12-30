const {fold}=require("./catalog.cjs");
const {displayIndex}=require("./tags.cjs");

function problem(raw,plugin) {
  const {engine,provider}=plugin;
  const parsed=/^\{([@#][\w-]+)(?:\s+([\s\S]*))?\}$/.exec(raw.replace(/\\\|/g,"|"));
  if(!parsed) return "Incomplete tag";
  const [,key,text=""]=parsed;
  if(engine.skip.has(fold(key))) return;
  const canonical=engine.canonical.get(fold(key));
  if(!canonical) return "Unknown tag "+key;
  const tag=canonical.slice(1);
  const fields=text.split("|");
  const name=fields[0].trim();
  if (tag==="creature" && fields[3]) {
    const [option,value]=fields[3].split("=");
    if (option==="scaled" && !engine.schema.ratings.includes(value)) return "Invalid challenge rating";
    if (/^scaled(spell|class)summon$/.test(option) &&
        (!/^\d+$/.test(value) || +value<1 || +value>(option==="scaledspellsummon"?9:20))) return "Invalid summon level";
  }
  if (/^(dice|damage|hit|d20|scaledice|scaledamage)$/.test(tag) && !name) return "Missing roll";
  if (!Object.hasOwn(engine.schema.pages,tag) || tag==="quickref") return;
  if (!name) return "Missing name";
  if (/^(subclass|classFeature|subclassFeature|card)$/.test(tag) && !fields[1]) return "Missing class or set";
  if (/Feature$/.test(tag) && !/^([1-9]|1\d|20)$/.test(fields[displayIndex(tag)-2])) return "Invalid feature level";
  const cat=provider?.catalog;
  if(!cat?.rows.length || !cat.byTag.has(fold(tag))) return;
  const source=fields[displayIndex(tag)-1];
  if(source && !cat.sources.has(fold(source))) return "Unknown source "+source+" — check homebrew";
  const candidates=cat.named(tag,name);
  if(!source && new Set(candidates.map(it=>it.edition).filter(Boolean)).size>1) return "Multiple editions — specify a source";
  const meta=engine.meta(tag,text);
  if(meta && cat.find({page:meta.pageHover || meta.page,hash:meta.hashHover || meta.hash})) return;
  if(candidates.some(it=>!source || fold(it.source)===fold(source))) return;
  if(!cat.hasOfficial) return;
  const suggestion=candidates[0] || cat.search(name,tag,plugin.settings,5).find(r=>!source || fold(r.entry.source)===fold(source))?.entry;
  return (candidates.length?"Source mismatch":"Not in index")+(suggestion?" — try "+cat.reference(suggestion):"");
}

function issues(line,plugin) {
  const result=[],stack=[];
  for(let i=0;i<line.length;i++) {
    if(line[i]==="{" && /[@#]/.test(line[i+1])) stack.push(i);
    else if(line[i]==="}" && stack.length) {
      const start=stack.pop();
      if(i-start>8192 || stack.length>20) continue;
      const raw=line.slice(start,i+1);
      const message=problem(raw,plugin);
      if(message) result.push({start,end:i+1,raw,message});
    }
  }
  for(const start of stack.slice(0,20)) result.push({start,end:line.length,raw:line.slice(start),message:"Incomplete tag"});
  return result;
}
function validate(text,plugin) {
  const results=[];
  let frontmatter=false,fence;
  for (const [line,value] of text.split(/\r?\n/).entries()) {
    if(!line && value.trim()==="---") {frontmatter=true;continue;}
    if(frontmatter) {if(/^---\s*$/.test(value)) frontmatter=false;continue;}
    const block=/^ {0,3}(`{3,}|~{3,})\s*(\S*)/.exec(value);
    if(fence) {
      if(block && !block[2] && block[1].startsWith(fence[1])) {fence=null;continue;}
      if(fence[2]!=="5etools") continue;
    } else if(block) {fence=block;continue;}
    const clean=value.replace(/%%.*?%%|\[\[.*?\]\]|\[[^\]]*\]\([^)]+\)/g,s=>" ".repeat(s.length));
    for (const item of issues(clean,plugin)) results.push({...item,line});
  }
  return results;
}
module.exports={issues,problem,validate};
