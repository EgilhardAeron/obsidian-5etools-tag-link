import { Api } from "api/api";
import Tools5eTagLinkPlugin from "main";
import { App, Component, MarkdownPostProcessorContext } from "obsidian";
import Tools5eTagLinkPluginSettings from 'settings/settings';

import { Renderer as Renderer_ } from '../5etools/js/render';
import { PLUGIN_NAME } from "../constants";
import { notEmpty } from "utils";

const Renderer: typeof Renderer_ & {
    splitByTags: (arg: string) => string[];
    splitFirstSpace: (arg: string) => string[];
    utils: { getTagMeta: (tag: string, text: string) => { name: string, page: string, source: string, hash: string, displayText: string | null } };
} = Renderer_ as any;

export class TagProcessor extends Component {
    app: App;
    settings: Tools5eTagLinkPluginSettings;
    api: Api;

    initialize(plugin: Tools5eTagLinkPlugin) {
        this.app = plugin.app;
        this.settings = plugin.settings;
        this.api = new Api();
        this.api.initialize(plugin);
    }

    async postprocessor(element: HTMLElement, context: MarkdownPostProcessorContext) {
        const entries = element.findAll("code");

        await Promise.all(entries.map(async entry => {
            if (!entry.innerHTML) return;
            const links = await this.getLinks(entry.innerHTML);
            if (!links.length) return;

            // Creiamo un fragment per sostituire tutto in una sola operazione DOM
            const fragment = document.createDocumentFragment();
            let lastIndex = 0;
            for (const { tagText, spanTag, anchor, start, end } of links) {
                fragment.appendChild(document.createTextNode(entry.innerHTML.slice(lastIndex, start)));
                fragment.appendChild(spanTag);
                if (anchor) fragment.appendChild(anchor);
                lastIndex = end;
            }
            fragment.appendChild(document.createTextNode(entry.innerHTML.slice(lastIndex)));

            const newNode = document.createElement('span');
            newNode.setAttribute('style', 'white-space: nowrap;');
            newNode.appendChild(fragment);
            entry.replaceWith(newNode);
        }));
    }

    async getLinks(content: string) {
        if (!content) return [];
        const tagsInText = Renderer.splitByTags(content).filter(x => x.startsWith('{@') && x.endsWith('}'));
        if (!tagsInText.length) return [];

        const localCache = new Map<string, any>();
        const results = await Promise.all(tagsInText.map(async tagText => {
            const inner = tagText.slice(1, -1);
            let [tag, text] = Renderer.splitFirstSpace(inner);
            tag = this.fixTag(tag);
            text = this.fixText(text);

            if (this.settings.getOrDefault('ignoredTags').includes(tag)) return null;

            try {
                if (!text) throw new Error('No tag text');

                const { name, page, source, hash, displayText } = Renderer.utils.getTagMeta(tag, text);
                const cacheKey = `${tag}|${source}|${hash}|${name}`;
                let dataResult = localCache.get(cacheKey);
                if (!dataResult) {
                    dataResult = await this.api.downloadData(tag, source, hash, name) ?? {};
                    localCache.set(cacheKey, dataResult);
                }

                let finalHash = hash;
                const { entry: data, sourceInfo } = dataResult;
                if (data) finalHash = this.fixHash(hash, data);

                const baseUrl = this.generateBaseUrl(tag, page, finalHash);
                const url = this.generateUrl(baseUrl);
                const icon = this.getIcon(tag);
                const { color = 'Black', bgColor = 'LightGray' } = this.getColors(tag);
                const shortenedTagText = this.shortenTagText(tagText, displayText);

                const spanTag = document.createElement('span');
                spanTag.setAttribute('style', `background-color: ${bgColor}; color: ${color}; padding: 2px 4px; border-radius: 4px; white-space: nowrap;`);
                spanTag.innerHTML = `${icon ? icon + ' ' : ''}${displayText ?? name ?? ''}${sourceInfo ? ' ' : ''}`;

                if (sourceInfo) {
                    const { abbr, fullname } = sourceInfo;
                    const abbrEl = document.createElement('abbr');
                    abbrEl.setAttribute('style', 'font-size: smaller; font-variant: small-caps; text-decoration-thickness: 1px;');
                    if (fullname) abbrEl.setAttribute('title', fullname);
                    abbrEl.innerHTML = `<small>${abbr}</small>`;
                    spanTag.appendChild(abbrEl);
                }
                
                let anchor: HTMLElement | null = null;
                if (url) {
                    anchor = document.createElement('button');
                    anchor.setAttribute('onclick', `location.href = "${url}"`);
                    anchor.setAttribute('title', 'Open in 5eTools');
                    anchor.setAttribute('class', 'clickable-icon');
                    anchor.setAttribute('style', 'display: inline; font-weight: 700; color: #777777');
                    anchor.innerHTML = '⧉';
                }

                return { tagText, tag, text, spanTag, anchor, displayText, shortenedTagText, start: content.indexOf(tagText), end: content.indexOf(tagText) + tagText.length };
            } catch (err) {
                // console.error(`${PLUGIN_NAME} error`, err);
                const spanTag = document.createElement('span');
                spanTag.setAttribute('style', 'background-color: IndianRed; padding: 2px 4px; border-radius: 4px;');
                spanTag.innerHTML = `${text} ⚠️ ${err.message}`;
                return { tagText, tag, text, spanTag, anchor: null, displayText: null, shortenedTagText: null, start: content.indexOf(tagText), end: content.indexOf(tagText) + tagText.length, err };
            }
        }));

        return results.filter(notEmpty);
    }


    fixHash(hash: string, data: any): string {
        if (!(data.srd && typeof data.srd === 'string')) return hash;
        const [pageHash, sourceHash] = hash.split('_');
        return `${encodeURIComponent(data.name.toLowerCase())}_${sourceHash}`;
    }

    private fixTag(tag: string) {
        switch (tag) {
            case '@monster': return '@creature';
            case '@classtype': return '@class';
            default: return tag;
        }
    }

    private fixText(text: string) {
        return text.replace(/\\/g, '');
    }

    private shortenTagText(tagText: string, displayText: string | null) {
        if (!displayText) return displayText;
        let str = tagText.substring(1, tagText.lastIndexOf(displayText) - 1);
        if (str.endsWith(';')) str = str.substring(0, str.length - 1);
        return `{${str}}`;
    }

    private getColors(tag: string): { color?: string, bgColor?: string } {
        switch (tag) {
            case '@creature': return { bgColor: 'LightBlue' };
            case '@item': return { bgColor: 'Khaki' };
            case '@spell': return { bgColor: 'RebeccaPurple', color: 'White' };
            default: return {};
        }
    }

    private getIcon(tag: string, hideIcons?: boolean) {
        if (hideIcons) return null;
        switch (tag) {
            case '@creature': return '👤';
            case '@item': return '🗡️';
            case '@spell': return '🪄';
            default: return null;
        }
    }

    private generateBaseUrl(tag: string, page: string, hash: string, tools5eUrl?: string) {
        const base = tools5eUrl ?? this.settings.getOrDefault('tools5eUrl');
        switch (tag) {
            case '@skill': return `${base}/quickreference.html#bookref-quick,2,skills`;
            case '@sense': return `${base}/quickreference.html#bookref-quick,2,vision and light`;
            default: return `${base}/${page}#${hash}`;
        }
    }

    private generateUrl(baseUrl: string) {
        const cleanurl = baseUrl.replace(/([^:]\/)\/+/g, "$1");
        const mode = this.settings.getOrDefault('mode');
        switch (mode) {
            case 'link': return cleanurl;
            case 'opengate':
                return `obsidian://opengate?id=${this.settings.getOrDefault('openGateId')}&title=${this.settings.getOrDefault('openGateTitle')}&url=${encodeURIComponent(cleanurl)}`;
        }
    }
}
