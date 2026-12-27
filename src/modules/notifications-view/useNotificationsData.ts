import { useCallback, useEffect, useRef, useState } from 'react';
import { HIKKA_API_BASE as api } from '@/constants';
import browser from '@/utils/browser';
import type { NotificationResponse } from './notifications';

type Result = { pagination: { page: number; pages: number }; list: NotificationResponse[] };
type CachedPage = { data: Result; savedAt: number };
type NotificationsCache = { head: string; pages: Record<string, CachedPage> };
const CACHE_TTL = 30 * 24 * 60 * 60 * 1000;
const CACHE_PREFIX = 'notifications_cache_v1_';

export function useNotificationsData() {
    const [items, setItems] = useState<NotificationResponse[]>([]); const [page, setPage] = useState(0); const [pages, setPages] = useState(1);
    const [searchItems, setSearchItems] = useState<NotificationResponse[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchProgress, setSearchProgress] = useState(0);
    const [searchError, setSearchError] = useState('');
    const loadingRef = useRef(false);
    const cacheRef = useRef<NotificationsCache>({ head: '', pages: {} });
    const cacheKeyRef = useRef<string | null>(null);
    const cacheReadyRef = useRef<Promise<void> | null>(null);
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const saveCache = useCallback(() => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            saveTimerRef.current = null;
            if (cacheKeyRef.current) void browser.storage.local.set({ [cacheKeyRef.current]: cacheRef.current }).catch(() => {});
        }, 1000);
    }, []);
    useEffect(() => () => {
        if (saveTimerRef.current) {
            clearTimeout(saveTimerRef.current);
            if (cacheKeyRef.current) void browser.storage.local.set({ [cacheKeyRef.current]: cacheRef.current }).catch(() => {});
        }
    }, []);
    const prepareCache = useCallback(() => {
        if (!cacheReadyRef.current) cacheReadyRef.current = (async () => {
            try {
                const response = await fetch(`${api}/user/me`, { credentials: 'include' });
                if (!response.ok) return;
                const user = await response.json();
                if (typeof user.username !== 'string' || !user.username) return;
                const key = CACHE_PREFIX + user.username;
                const stored = await browser.storage.local.get(key);
                cacheKeyRef.current = key;
                const cached = stored[key] as NotificationsCache | undefined;
                if (cached && typeof cached.head === 'string' && cached.pages && typeof cached.pages === 'object') cacheRef.current = cached;
            } catch { /* Continue without persistent cache. */ }
        })();
        return cacheReadyRef.current;
    }, []);
    const fetchPage = useCallback(async (next: number, signal?: AbortSignal): Promise<Result> => {
        await prepareCache();
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const cached = cacheRef.current.pages[String(next)];
        if (next > 1 && cached && Date.now() - cached.savedAt < CACHE_TTL) return cached.data;
        const response = await fetch(`${api}/notifications?page=${next}&size=100`, { credentials: 'include', signal });
        if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'Увійдіть до Hikka, щоб переглянути сповіщення.' : 'Не вдалося завантажити сповіщення.');
        const data: Result = await response.json();
        if (next === 1) {
            const head = data.list.map(item => item.reference).join(',');
            if (cacheRef.current.head !== head) cacheRef.current = { head, pages: {} };
        }
        cacheRef.current.pages[String(next)] = { data, savedAt: Date.now() };
        saveCache();
        return data;
    }, [prepareCache, saveCache]);
    const [count, setCount] = useState(0); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
    const loadCount = useCallback(async () => { try { const r = await fetch(`${api}/notifications/count`, { credentials: 'include' }); if (r.ok) { const unseen = (await r.json()).unseen; setCount(unseen); window.dispatchEvent(new CustomEvent('hikka-forge-notifications-count', { detail: unseen })); } } catch { /* list remains usable */ } }, []);
    const load = useCallback(async (next: number) => {
        if (loadingRef.current) return;
        loadingRef.current = true;
        setLoading(true); setError('');
        try {
            const data = await fetchPage(next);
            setItems(previous => { if (next === 1) return data.list; const known = new Set(previous.map(item => item.reference)); return [...previous, ...data.list.filter(item => !known.has(item.reference))]; });
            setPage(data.pagination.page); setPages(data.pagination.pages);
        } catch (e) { setError(e instanceof Error ? e.message : 'Не вдалося завантажити сповіщення.'); } finally { loadingRef.current = false; setLoading(false); }
    }, [fetchPage]);
    useEffect(() => { void load(1); void loadCount(); }, [load, loadCount]);
    const hasLoadedFirstPage = page > 0;
    useEffect(() => {
        if (!hasLoadedFirstPage) return;
        const controller = new AbortController();
        setSearchItems([]); setSearchProgress(0); setSearching(true); setSearchError('');
        const run = async () => {
            try {
                const known = new Set<string>();
                for (let start = 1; start <= pages; start += 4) {
                    const batch = Array.from({ length: Math.min(4, pages - start + 1) }, (_, index) => start + index);
                    const results = await Promise.all(batch.map(current => current === 1 && cacheRef.current.pages['1']?.data ? Promise.resolve(cacheRef.current.pages['1'].data) : fetchPage(current, controller.signal)));
                    if (controller.signal.aborted) return;
                    const fresh = results.flatMap(data => data.list.filter(item => { if (known.has(item.reference)) return false; known.add(item.reference); return true; }));
                    setSearchItems(previous => [...previous, ...fresh]);
                    setSearchProgress(batch[batch.length - 1]);
                    if (results.some(data => data.list.length === 0)) break;
                }
            } catch (e) { if (!controller.signal.aborted) setSearchError(e instanceof Error ? e.message : 'Не вдалося завантажити всі сповіщення.'); }
            finally { if (!controller.signal.aborted) setSearching(false); }
        };
        void run();
        return () => controller.abort();
    }, [hasLoadedFirstPage, pages, fetchPage]);
    const markSeen = useCallback(async (id: string) => {
        const r = await fetch(`${api}/notifications/${encodeURIComponent(id)}/seen`, { method: 'POST', credentials: 'include', keepalive: true });
        if (!r.ok) throw new Error('Не вдалося позначити сповіщення прочитаним');
        setItems(previous => previous.map(item => item.reference === id ? { ...item, seen: true } : item));
        setSearchItems(previous => previous.map(item => item.reference === id ? { ...item, seen: true } : item));
        for (const entry of Object.values(cacheRef.current.pages)) entry.data.list = entry.data.list.map(item => item.reference === id ? { ...item, seen: true } : item);
        saveCache();
    }, [saveCache]);
    return { items, searchItems, page, pages, count, loading, error, setError, searching, searchError, searchProgress, load, loadCount, markSeen };
}
