import { PLUGIN_NAME } from './../constants';
import { Mutex, withTimeout } from 'async-mutex';
import Tools5eTagLinkPlugin from "main";
import { App, Notice, requestUrl } from "obsidian";
import Tools5eTagLinkPluginSettings from 'settings/settings';
import Parser from './sources';

export class Api {
    app: App;
    settings: Tools5eTagLinkPluginSettings;

    fileCache = new Map<string, any>();
    fileCacheLock = withTimeout(new Mutex(), 2000);

    dataCache = new Map<string, any>();
    dataCacheLock = withTimeout(new Mutex(), 100);

    homebrewIndex: Record<string, string> = {};

    initialize(plugin: Tools5eTagLinkPlugin) {
        this.app = plugin.app;
        this.settings = plugin.settings;
        this.getHomebrewIndex();
    }

    async clearCache() {
        new Notice(`${PLUGIN_NAME}: Clearing cached data...`);
        this.fileCache = new Map<string, any>();
        this.dataCache = new Map<string, any>();
        this.homebrewIndex = {};
        await this.getHomebrewIndex();
    }

    get rawHomebrewRepoUrl() {
        return this.settings.getOrDefault('homebrewRepoUrl').replace('github.com', 'raw.githubusercontent.com');
    }

    async getHomebrewIndex() {
        const url = this.rawHomebrewRepoUrl + '/_generated/index-sources.json';
        try {
            const data = (await requestUrl(url)).json;
            const obj: Record<string, any> = {};
            for (const k in data) obj[k.toLowerCase()] = data[k];
            this.homebrewIndex = obj;
        } catch {
            new Notice(`${PLUGIN_NAME}: Could not get homebrew index from url '${url}'. Check your settings`);
        }
    }

    async downloadData(tag: string, source: string, hash: string, name: string) {
        const cleanTag = tag.replace('@', '');
        const lowerSource = source.toLowerCase();

        const getJsonFiles = async () => {
            const brewSource = this.homebrewIndex[lowerSource];
            if (brewSource) {
                if (!this.fileCache.has(brewSource)) {
                    const release = await this.fileCacheLock.acquire();
                    try {
                        if (!this.fileCache.has(brewSource)) {
                            try {
                                const url = `${this.rawHomebrewRepoUrl}/${brewSource}`;
                                this.fileCache.set(brewSource, (await requestUrl(url)).json);
                            } catch {
                                this.fileCache.set(brewSource, null);
                                new Notice(`${PLUGIN_NAME}: Could not get homebrew '${brewSource}'`);
                            }
                        }
                    } finally {
                        release();
                    }
                }
                return [{ filename: brewSource.split('/').pop(), file: this.fileCache.get(brewSource) }];
            } else {
                const filenames = (() => {
                    switch (cleanTag) {
                        case 'item': return ['items.json', 'items-base.json', 'magicvariants.json'];
                        case 'spell': return [`spells/spells-${lowerSource}.json`];
                        case 'creature': return [`bestiary/bestiary-${lowerSource}.json`];
                        default: return [];
                    }
                })();

                await Promise.all(filenames.map(async (filename) => {
                    if (!this.fileCache.has(filename)) {
                        const release = await this.fileCacheLock.acquire();
                        try {
                            if (!this.fileCache.has(filename)) {
                                try {
                                    const url = `${this.settings.getOrDefault('tools5eUrl')}/data/${filename}`;
                                    this.fileCache.set(filename, (await requestUrl(url)).json);
                                } catch {
                                    this.fileCache.set(filename, null);
                                    new Notice(`${PLUGIN_NAME}: Could not get json '${filename}'`);
                                }
                            }
                        } finally { release(); }
                    }
                }));

                return filenames.map(f => ({ filename: f.split('/').pop(), file: this.fileCache.get(f) }));
            }
        };

        const getData = async (fileData: any[], hash: string, name: string, source: string) => {
            if (!this.dataCache.has(hash)) {
                const release = await this.dataCacheLock.acquire();
                try {
                    if (!this.dataCache.has(hash)) {
                        const data = fileData ? getDataByTag(cleanTag, fileData, name, lowerSource) : null;
                        if (data) this.dataCache.set(hash, data);
                    }
                } finally { release(); }
            }
            return this.dataCache.get(hash);
        };

        const getDataByTag = (tag: string, fileData: any[], name: string, source: string) => {
            const lowerName = name.toLowerCase();
            const lowerSource = source.toLowerCase();

            const findByNameAndSource = <T extends { name: string; source?: string; srd?: string | boolean }>(data: any[], paths: string[]) => {
                let entry: any = undefined;
                let sourceInfo: { abbr: string; fullname?: string } = { abbr: source };
                for (const d of data) {
                    for (const p of paths) {
                        const arr: T[] = (d as any)[p];
                        if (!arr) continue;
                        for (const x of arr) {
                            const xName = x.name.toLowerCase();
                            const xSource = x.source?.toLowerCase();
                            const xSrd = typeof x.srd === 'string' ? x.srd.toLowerCase() : false;
                            if ((xName === lowerName || xSrd === lowerName) && (!x.source || xSource === lowerSource)) {
                                entry = x;
                                const brewSources = d._meta?.sources as { json: string, abbreviation: string, full: string }[] | undefined;
                                if (brewSources && entry.source) {
                                    const brewSource = brewSources.find(b => b.json === entry.source);
                                    if (brewSource) sourceInfo = { abbr: brewSource.abbreviation, fullname: brewSource.full };
                                } else if (entry.source) {
                                    const wotcSource = Parser.SOURCE_JSON_TO_FULL[entry.source];
                                    if (wotcSource) sourceInfo = { abbr: entry.source, fullname: wotcSource };
                                }
                                return { entry, sourceInfo };
                            }
                        }
                    }
                }
                return { entry, sourceInfo };
            };

            switch (tag) {
                case 'item': return findByNameAndSource(fileData, ['item', 'itemGroup', 'itemEntry', 'baseitem', 'magicvariant']);
                case 'creature': return findByNameAndSource(fileData, ['monster']);
                case 'spell': return findByNameAndSource(fileData, ['spell']);
                case 'table': return findByNameAndSource(fileData, ['table']);
                default: throw new Error(`tag '${tag}' not supported`);
            }
        };

        const files = await getJsonFiles();
        if (!files || !files.length) return { entry: undefined, sourceInfo: undefined };

        const data = await getData(files.map(f => f.file).flat(), hash, name, lowerSource);
        if (!data?.entry) return null;

        return data;
    }
}
