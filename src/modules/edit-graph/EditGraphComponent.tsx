import React, { useEffect, useState } from 'react';

import { EditGraphDialog, type EditGraphTarget } from './EditGraphDialog';

const BUTTON_MARKER = 'data-hikka-forge-edit-graph-button';

const SHEET_CONTENT_SELECTOR = 'div[data-slot="sheet-content"]';
const SHEET_TITLE_SELECTOR = '[data-slot="sheet-title"]';
const SHEET_FOOTER_SELECTOR = '[data-slot="sheet-footer"]';

const GIT_BRANCH_ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>';

// Mirrors the sheet's own secondary button so the injection looks native.
const BUTTON_CLASSES =
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap text-sm font-medium outline-none transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-10 rounded-md px-3 py-2';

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

const EditGraphComponent: React.FC = () => {
    const [target, setTarget] = useState<EditGraphTarget | null>(null);

    useEffect(() => {
        let syncFrame: number | null = null;

        const injectButton = (sheet: HTMLElement, sheetTarget: EditGraphTarget) => {
            const footer = sheet.querySelector<HTMLElement>(SHEET_FOOTER_SELECTOR);
            if (!footer || footer.querySelector(`[${BUTTON_MARKER}]`)) return;

            const button = document.createElement('button');
            button.type = 'button';
            button.setAttribute(BUTTON_MARKER, 'true');
            button.className = BUTTON_CLASSES;
            button.title = 'Граф правок';
            button.innerHTML = `${GIT_BRANCH_ICON}<span>Граф</span>`;
            button.addEventListener('click', () => setTarget(sheetTarget));
            footer.append(button);
        };

        const sync = () => {
            const sheet = findEditsSheet();
            if (!sheet) return;
            const sheetTarget = parseSheetTarget(sheet);
            if (sheetTarget) injectButton(sheet, sheetTarget);
        };

        const scheduleSync = () => {
            if (syncFrame !== null) return;
            syncFrame = requestAnimationFrame(() => {
                syncFrame = null;
                sync();
            });
        };

        const observer = new MutationObserver(scheduleSync);
        observer.observe(document.documentElement, { childList: true, subtree: true });
        sync();

        return () => {
            observer.disconnect();
            if (syncFrame !== null) cancelAnimationFrame(syncFrame);
            document
                .querySelectorAll(`[${BUTTON_MARKER}]`)
                .forEach((button) => button.remove());
        };
    }, []);

    return <EditGraphDialog target={target} onClose={() => setTarget(null)} />;
};

export default EditGraphComponent;
