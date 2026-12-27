import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import logo from '@/assets/logo.svg';
import { ChipTabs, type ChipTabOption } from '@/components/ui/chip-tabs';

import { EditGraphPanel, type EditGraphTarget } from './EditGraphPanel';

const SHEET_CONTENT_SELECTOR = 'div[data-slot="sheet-content"], div[data-slot="drawer-popup"][data-open]';
const SHEET_TITLE_SELECTOR = '[data-slot="sheet-title"], [data-slot="drawer-title"]';
const SHEET_FOOTER_SELECTOR = '[data-slot="sheet-footer"], [data-slot="drawer-footer"]';
const LIST_BODY_ATTRIBUTE = 'data-hikka-forge-edit-list-body';

const HISTORY_TABS: ChipTabOption<'list' | 'graph'>[] = [
    { value: 'list', label: 'Список' },
    { value: 'graph', label: 'Граф', icon: <img src={logo} alt="" className="forge-history-icon" /> },
];

const CONTENT_SEGMENT_TO_TYPE: Record<string, string> = {
    anime: 'anime',
    manga: 'manga',
    novel: 'novel',
    characters: 'character',
    people: 'person',
    articles: 'article',
    collections: 'collection',
};

const findEditsSheet = (): HTMLElement | null => {
    const sheets = document.querySelectorAll<HTMLElement>(SHEET_CONTENT_SELECTOR);
    for (const sheet of sheets) {
        const title = sheet.querySelector(SHEET_TITLE_SELECTOR);
        if (title?.textContent && /правок/i.test(title.textContent)) {
            return sheet;
        }
    }
    return null;
};

const parseSheetTarget = (sheet: HTMLElement): EditGraphTarget | null => {
    const createLink = sheet.querySelector<HTMLAnchorElement>('a[href*="/edit/new"]');
    if (createLink) {
        try {
            const url = new URL(createLink.getAttribute('href') ?? '', window.location.origin);
            const slug = url.searchParams.get('slug');
            const contentType = url.searchParams.get('content_type');
            if (slug && contentType) return { contentType, slug };
        } catch {
            // Fall through to the pathname parsing below.
        }
    }

    const segments = window.location.pathname.split('/').filter(Boolean);
    if (segments.length >= 2) {
        const contentType = CONTENT_SEGMENT_TO_TYPE[segments[0]];
        if (contentType) {
            return { contentType, slug: segments.slice(1).join('/') };
        }
    }

    return null;
};

interface HistoryMount {
    id: number;
    sheet: HTMLElement;
    controls: HTMLDivElement;
    graph: HTMLDivElement;
    listParent: HTMLElement;
    target: EditGraphTarget;
}

const EditHistory: React.FC<{ mount: HistoryMount }> = ({ mount }) => {
    const { sheet, controls, graph, target } = mount;
    const [showGraph, setShowGraph] = useState(false);
    const [hasOpenedGraph, setHasOpenedGraph] = useState(false);
    const [selectedId, setSelectedId] = useState<number | null>(null);

    useEffect(() => {
        sheet.toggleAttribute('data-hikka-forge-edit-graph-mode', showGraph);
        return () => sheet.removeAttribute('data-hikka-forge-edit-graph-mode');
    }, [sheet, showGraph]);

    useEffect(() => {
        const rememberEdit = (event: Event) => {
            if (!(event.target instanceof Element)) return;
            const link = event.target.closest<HTMLAnchorElement>(`[${LIST_BODY_ATTRIBUTE}] a[href]`);
            if (!link || link.origin !== window.location.origin) return;
            const match = /^\/edit\/(\d+)\/?$/.exec(link.pathname);
            if (match) setSelectedId(Number(match[1]));
        };
        sheet.addEventListener('focusin', rememberEdit);
        sheet.addEventListener('pointerover', rememberEdit);
        return () => {
            sheet.removeEventListener('focusin', rememberEdit);
            sheet.removeEventListener('pointerover', rememberEdit);
        };
    }, [sheet]);

    return (
        <>
            {createPortal(
                <ChipTabs
                    ariaLabel="Вигляд історії правок"
                    className="forge-history-tabs"
                    options={HISTORY_TABS}
                    value={showGraph ? 'graph' : 'list'}
                    onValueChange={(tab) => {
                        if (tab === 'graph') setHasOpenedGraph(true);
                        setShowGraph(tab === 'graph');
                    }}
                />,
                controls,
            )}
            {hasOpenedGraph && createPortal(
                <div hidden={!showGraph} className="forge-history-body">
                    <EditGraphPanel target={target} visible={showGraph} selectedId={selectedId} onSelect={setSelectedId} />
                </div>,
                graph,
            )}
        </>
    );
};

const EditGraphComponent: React.FC = () => {
    const [mount, setMount] = useState<HistoryMount | null>(null);

    useEffect(() => {
        let syncFrame: number | null = null;
        let current: HistoryMount | null = null;
        let nextMountId = 0;

        const detach = () => {
            if (!current) return;
            current.controls.remove();
            current.graph.remove();
            current.sheet.removeAttribute('data-hikka-forge-edit-graph-mode');
            for (const child of current.listParent.children) child.removeAttribute(LIST_BODY_ATTRIBUTE);
            current = null;
        };

        const sync = () => {
            const sheet = findEditsSheet();
            const title = sheet?.querySelector(SHEET_TITLE_SELECTOR);
            const footer = sheet?.querySelector(SHEET_FOOTER_SELECTOR);
            const target = sheet && parseSheetTarget(sheet);
            const listParent = sheet?.matches('[data-slot="drawer-popup"]') ? footer?.parentElement : sheet;
            const headerChild = listParent && Array.from(listParent.children).find((child) => child.contains(title ?? null));
            const footerChild = listParent && Array.from(listParent.children).find((child) => child.contains(footer ?? null));
            if (!sheet || !title || !target || !listParent || !footerChild || headerChild === footerChild) {
                if (current) {
                    detach();
                    setMount(null);
                }
                return;
            }

            if (current?.sheet !== sheet || current.target.slug !== target.slug ||
                current.target.contentType !== target.contentType || current.controls.previousElementSibling !== title ||
                current.listParent !== listParent || current.graph.nextElementSibling !== footerChild) {
                detach();
                const controls = document.createElement('div');
                controls.className = 'forge-history-controls';
                const graph = document.createElement('div');
                graph.className = 'forge-history-host';
                title.after(controls);
                footerChild.before(graph);
                current = { id: nextMountId++, sheet, controls, graph, listParent, target };
                setMount(current);
            }

            for (const child of listParent.children) {
                const isList = child !== headerChild && child !== footerChild && child !== current.controls && child !== current.graph &&
                    !child.matches('button, [data-slot="sheet-close"], [data-radix-focus-guard], style, script');
                child.toggleAttribute(LIST_BODY_ATTRIBUTE, isList);
            }
        };

        const scheduleSync = () => {
            if (syncFrame !== null) return;
            syncFrame = requestAnimationFrame(() => {
                syncFrame = null;
                sync();
            });
        };

        const observer = new MutationObserver(scheduleSync);
        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['data-open'],
        });
        sync();

        return () => {
            observer.disconnect();
            if (syncFrame !== null) cancelAnimationFrame(syncFrame);
            detach();
        };
    }, []);

    return mount && <EditHistory key={mount.id} mount={mount} />;
};

export default EditGraphComponent;
