const {Notice} = require("obsidian");

const defaults = {
  keepRolls:true, autoRoller:true, rollLimit:500, sessions:[], macros:{},
  rememberWindows:false, windows:[], hoverDelay:320, hoverEnabled:true,
  inlineFonts:false, showImages:true, edition:"any", showSources:false, showIcons:false, showAliases:true,
  embedsWidth:600, lazyEmbeds:true, enableSuggest:true, diagnostics:true,
  preferredSources:[], homebrewUrls:[], usePreloads:true, cacheDays:7,
  autoIndex:true, offline:false, showHomebrew:true, remoteCards:false
};

function installState(plugin, settings) {
  plugin.settings = {...structuredClone(defaults), ...settings};
  let writing = Promise.resolve();
  plugin.persist = () => {
    writing = writing.then(() => plugin.saveData(plugin.settings)).catch(error => {
      console.error("5etools settings", error);
      new Notice("5etools could not save the plugin data.");
    });
    return writing;
  };
}

function session(settings, id = settings.activeSession || "default") {
  let item = settings.sessions.find(s => s.id === id);
  if (!item) {
    item = {id:id || "default", name:"Dice Roller", rows:[]};
    settings.sessions.push(item);
  }
  return item;
}

function record(settings, id, row) {
  const item = session(settings,id);
  if (!row) item.rows.length = 0;
  else if (settings.keepRolls) {
    item.rows.push(row);
    item.rows.splice(0, Math.max(0, item.rows.length - settings.rollLimit));
  }
}

module.exports = {installState, defaults, session, record};
