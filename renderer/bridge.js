// Host adapters; upstream parser.js, utils.js and render.js are unmodified.
globalThis.VetoolsConfig = { get: () => globalThis.renderStyle || 'classic' };
globalThis.renderSources = [];
// Scaling controls are deliberately disabled in static hover previews.
globalThis.ScaleCreature = { isCrInScaleRange: () => false };
const sourceRecord = source => renderSources.find(it => it.json?.toLowerCase() === String(source).toLowerCase());
globalThis.PrereleaseUtil = {
    DISPLAY_NAME: 'prerelease',
    hasSourceJson: () => false, getSource: () => null,
    getBrewProcessedFromCache: () => [],
};
globalThis.BrewUtil2 = {
    DISPLAY_NAME: 'homebrew',
    hasSourceJson: source => !!sourceRecord(source),
    sourceJsonToFull: source => sourceRecord(source)?.full || source,
    sourceJsonToAbv: source => sourceRecord(source)?.abbreviation || source,
    sourceJsonToDate: source => sourceRecord(source)?.dateReleased || '',
    sourceJsonToColor: () => '', sourceJsonToStyle: () => '',
    getSource: source => sourceRecord(source),
    sourceJsonToSource: source => sourceRecord(source),
    getBrewProcessedFromCache: () => [],
};
globalThis.SourceUtil = {
    isNonstandardSource: source => !!sourceRecord(source) || /^UA/.test(source || ''),
    isClassicSource: source => !/^X(PHB|DMG|MM)$/.test(source || ''),
    isLegacySourceWotc: source => ['PHB', 'DMG', 'MM'].includes(source),
    getAdventureBookSourceHref: () => null,
    getEntitySource: entity => entity.source,
};

globalThis.tagLinkBridge = (method, payload) => {
    if (method === 'merge') {
        const entry = JSON.parse(JSON.stringify(payload.entry));
        const parent = JSON.parse(JSON.stringify(payload.parent));
        if (entry._copy?._templates?.length) throw new Error('Homebrew _copy templates are not supported yet');
        DataUtil.generic.copyApplier.getCopy(DataUtil[payload.prop], parent, entry, null);
        return entry;
    }
    if (method === 'meta') {
        let tag = payload.tag;
        const canonical = ['classFeature','subclassFeature','itemProperty','itemMastery','backgroundFluff','classFluff','subclassFluff','creatureFluff','itemFluff','raceFluff','recipeFluff','spellFluff','crochetFluff'];
        tag = '@' + (canonical.find(it => it.toLowerCase() === tag.slice(1).toLowerCase()) || tag.slice(1));
        if (['@b','@bold','@i','@italic','@u','@s','@strike','@sup','@sub','@dc','@atk','@h'].includes(tag)) {
            return {tag,name:payload.text,page:'',source:'',hash:'',html:Renderer.get().render(`{${tag} ${payload.text}}`)};
        }
        if (['@dice','@damage','@d20','@hit','@chance','@recharge','@ability','@savingThrow','@skillCheck'].some(it => it.toLowerCase() === tag.toLowerCase())) {
            tag = ['@savingThrow','@skillCheck'].find(it => it.toLowerCase() === tag.toLowerCase()) || tag;
            return {tag, name: payload.text.split('|')[0], page:'',source:'',hash:'', dice:true,
                html:Renderer.get().render(`{${tag} ${payload.text}}`)};
        }
        if (tag === '@monster') tag = '@creature';
        if (tag === '@classtype') tag = '@class';
        const meta = Renderer.utils.getTagMeta(tag, payload.text);
        if (tag === '@deity') meta.pantheon = Renderer.splitTagByPipe(payload.text)[1] || 'forgotten realms';
        if (!meta.page || !meta.name) return null;
        if (meta.displayText) meta.displayText = Renderer.stripTags(meta.displayText);
        if (meta.subhashes?.length) meta.linkSuffix=Renderer.utils.getLinkSubhashString(meta.subhashes);
        return { ...meta, tag };
    }
    if (method === 'render') {
        renderStyle = payload.style || 'classic';
        renderSources = payload.sources || [];
        const entry = JSON.parse(JSON.stringify(payload.entry));
        const renderer = Renderer.get();
        if (payload.prop) entry.__prop = payload.prop;
        renderer.setBaseUrl(payload.base + '/');
        renderer.setFirstSection(true);
        if (payload.page === 'items.html') {
            const refs = payload.references || {};
            // Reference tables are reset per render so different homebrew settings cannot leak.
            Renderer.item._propertyMap = {};
            Renderer.item._typeMap = {};
            Renderer.item.entryMap = {};
            Renderer.item._additionalTypeEntriesMap = {};
            Renderer.item._masteryMap = {};
            for (const value of refs.itemProperty || []) Renderer.item._addProperty(value);
            for (const value of refs.itemType || []) Renderer.item._addType(value);
            for (const value of refs.itemEntry || []) Renderer.item._addEntry(value);
            for (const value of refs.itemTypeAdditionalEntries || []) Renderer.item._addAdditionalTypeEntries(value);
            for (const value of refs.itemMastery || []) Renderer.item._addMastery(value);
            Renderer.item.enhanceItem(entry);
        }
        const render = Renderer.hover.getFnRenderCompact(payload.page, { isStatic: true });
        const html = render(entry);
        return `<table class="ve-w-100 w-100 ve-stats stats">${html}</table>`;
    }
    throw new Error('Unknown renderer method');
};

