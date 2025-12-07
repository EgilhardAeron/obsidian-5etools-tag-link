import { syntaxTree } from "@codemirror/language";
import { EditorSelection, Range, StateEffect, StateField, Text } from "@codemirror/state";
import {
    type DecorationSet,
    Decoration,
    EditorView,
    ViewPlugin,
    ViewUpdate,
    WidgetType,
} from "@codemirror/view";
import { type SyntaxNode } from '@lezer/common';
import { createHash, Hash } from "crypto";
import { flatten } from "lodash";
import Tools5eTagLinkPlugin from "main";
import {
    editorLivePreviewField
} from "obsidian";

function selectionAndRangeOverlap(
    selection: EditorSelection,
    rangeFrom: number,
    rangeTo: number
) {
    for (const range of selection.ranges) {
        if (range.from <= rangeTo && range.to >= rangeFrom) {
            return true;
        }
    }
    return false;
}

const RenderResultEffects = StateEffect.define<DecorationSet>();

export const renderResultField = StateField.define<DecorationSet>({
    create(state) {
        return Decoration.none;
    },
    update(value, tr) {
        for (let effect of tr.effects) {
            if (effect.is(RenderResultEffects)) {
                return effect.value
            }
        }
        return value
    },
    provide(field: StateField<DecorationSet>) {
        return EditorView.decorations.from(field);
    },
});

export function inlinePlugin(plugin: Tools5eTagLinkPlugin) {
    const typeRegex = /.*?_?inline-code_?.*/;
    const tagRegex = /^\{.*\}$/;
    let throttleTimeout: number | null = null;

    return ViewPlugin.fromClass(class {
        async update(update: ViewUpdate) {
            if (!update.state.field(editorLivePreviewField)) {
                setTimeout(() => update.view.dispatch({ effects: RenderResultEffects.of(Decoration.none) }), 20);
                return;
            }

            if (!update.docChanged && !update.viewportChanged && !update.selectionSet) return;

            // Throttle per ridurre ricalcoli frequenti
            if (throttleTimeout) clearTimeout(throttleTimeout);
            throttleTimeout = window.setTimeout(async () => {
                const currentFile = plugin.app.workspace.getActiveFile();
                if (!currentFile) return;

                const selection = update.view.state.selection;
                const localCache = new Map<string, any>();  // Cache dei link per testo

                const nodesInRange = new Set<{ node: SyntaxNode, text: string }>();

                // Iterazione solo nodi visibili nella viewport
                update.view.visibleRanges.forEach(({ from, to }) => {
                    syntaxTree(update.view.state).iterate({
                        from, to,
                        enter: ({ node }) => {
                            if (node.type.name.includes("formatting")) return;
                            if (!typeRegex.test(node.type.name)) return;
                            const text = update.view.state.doc.sliceString(node.from, node.to);
                            if (!tagRegex.test(text)) return;
                            nodesInRange.add({ node, text });
                        }
                    });
                });

                const widgetsNested = await Promise.all(Array.from(nodesInRange).map(async ({ node, text }) => {
                    const widgetsInNode: Range<Decoration>[] = [];

                    let links = localCache.get(text);
                    if (!links) {
                        links = await plugin.processor.getLinks(text);
                        localCache.set(text, links);
                    }

                    for (const link of links) {
                        let start = node.from;
                        let end = node.to;

                        // Stile bold/italic sul testo
                        widgetsInNode.push(
                            Decoration.mark({ attributes: { style: "font-weight:700;font-style:italic;" } }).range(start, end)
                        );

                        if (selectionAndRangeOverlap(selection, start, end)) continue;

                        // Widget tag
                        const tagWidget = new TagWidget(link.spanTag);
                        if (link.anchor) end = end - 1;
                        widgetsInNode.push(Decoration.replace({ widget: tagWidget }).range(start, end));

                        // Widget anchor subito dopo il tag
                        if (link.anchor) {
                            const anchorWidget = new AnchorWidget(link.anchor);
                            widgetsInNode.push(
                                Decoration.replace({ widget: anchorWidget }).range(end, end + 1)
                            );
                        }
                    }

                    return widgetsInNode;
                }));

                const decorations = Decoration.set(widgetsNested.flat(), true);
                update.view.dispatch({
                    effects: RenderResultEffects.of(decorations)
                });
            }, 50);
        }
    });
}


export class TagWidget extends WidgetType {
    readonly hash: string;

    constructor(private readonly spanTag: HTMLElement) {
        super();
        this.hash = createHash('sha256').update(this.spanTag.outerHTML).digest('base64');
    }

    eq(other: WidgetType) {
        return other instanceof TagWidget && this.hash === other.hash;
    }

    toDOM(view: EditorView): HTMLElement {
        const span = createSpan();
        span.innerHTML = this.spanTag.outerHTML;
        return span;
    }

    ignoreEvent(event: Event): boolean {
        return false;
    }
}


export class AnchorWidget extends WidgetType {
    readonly hash: string;

    constructor(
        private anchor: HTMLElement
    ) {
        super();
        this.hash = createHash('sha256').update(this.anchor.outerHTML).digest('base64');
    }

    eq(other: WidgetType) {
        if (!(other instanceof AnchorWidget)) return false;
        return this.hash === other.hash;
    }

    toDOM(view: EditorView): HTMLElement {
        const span = createSpan()
        span.innerHTML = `${this.anchor.outerHTML}`;
        return span;
    }
}