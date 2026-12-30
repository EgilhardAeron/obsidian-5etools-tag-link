function displayIndex(tag) {
  return ({deity:3,card:3,subclass:4,subclassfluff:4,classfeature:5,subclassfeature:7})[tag.toLowerCase()] ?? 2;
}

function formatTag(tag, {alias, scale} = {}) {
  const match = /^\{@([\w-]+) ([^{}\r\n]+)\}$/.exec(tag);
  if (!match) return tag;
  const [,type,body] = match;
  const parts = body.split("|");
  if (alias != null) {
    if (/[{}|\r\n`]/.test(alias)) throw Error("Invalid display name");
    parts[displayIndex(type)] = alias;
  }
  if (scale && type==="creature") parts[3]=scale;
  return "{@" + type+" "+parts.join("|").replace(/\|+$/,"")+"}";
}

function scaleOf(meta) {
  if (meta.summon && meta.level) return meta.summon+"="+meta.level;
  if (meta.cr && meta.baseCr && meta.cr !== meta.baseCr) return "scaled="+meta.cr;
}

module.exports = {formatTag,displayIndex,scaleOf};
