import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { ModulePage } from '@/components/ui/module-page';
import { PageHeader } from '@/components/ui/page-header';
import logo from '@/assets/logo.svg';
import MaterialSymbolsNotificationsRounded from './icons/MaterialSymbolsNotificationsRounded';
import { NotificationFilters, NotificationSelectionBar } from './NotificationControls';
import { NotificationsList } from './NotificationsList';
import { groupSimilarNotifications } from './notification-groups';
import { getNotificationDay } from './notification-dates';
import { filterNotifications, type NotificationCategory, type NotificationStatusFilter } from './notification-filters';
import { convertNotification, type NotificationItem } from './notifications';
import { useNotificationPreferences } from './useNotificationPreferences';
import { useNotificationsData } from './useNotificationsData';

const NOTIFICATION_DAYS = ['today', 'yesterday', 'earlier'] as const;

export default function NotificationsView() {
    const [selecting, setSelecting] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [bulkBusy, setBulkBusy] = useState(false);
    const [bulkProgress, setBulkProgress] = useState(0);
    const [bulkSuccess, setBulkSuccess] = useState(false);
    useEffect(() => {
        if (!bulkSuccess) return;
        const timer = window.setTimeout(() => setBulkSuccess(false), 1200);
        return () => window.clearTimeout(timer);
    }, [bulkSuccess]);
    const toggleGroup = (ids: string[]) => {
        setSelecting(true);
        setSelectedIds(previous => {
            const next = new Set(previous);
            if (ids.every(id => next.has(id))) {
                ids.forEach(id => next.delete(id));
            } else {
                ids.forEach(id => next.add(id));
            }
            return next;
        });
    };
    const toggle = (id: string) => toggleGroup([id]);
    const cancelSelection = useCallback(() => {
        if (bulkBusy) return;
        setSelecting(false);
        setSelectedIds(new Set());
    }, [bulkBusy]);
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') cancelSelection();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [cancelSelection]);
    const { groupNotifications, dateTimeNow } = useNotificationPreferences();
    const data = useNotificationsData();
    const { items, searchItems, page, pages, count, loading, error, setError, searching, searchError, searchProgress, load, loadCount } = data;
    const [query, setQuery] = useState('');
    const [debouncedQuery, setDebouncedQuery] = useState('');
    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 400);
        return () => window.clearTimeout(timer);
    }, [query]);
    const [statusFilter, setStatusFilter] = useState<NotificationStatusFilter>('all');
    const [category, setCategory] = useState<NotificationCategory>('all');
    const [visibleEntries, setVisibleEntries] = useState(50);
    const resultsEndRef = useRef<HTMLDivElement>(null);
    useEffect(() => { setVisibleEntries(50); }, [debouncedQuery, statusFilter, category, groupNotifications]);
    const searchActive = debouncedQuery.length > 0;
    const filtered = searchActive || statusFilter !== 'all' || category !== 'all';

    const markSeen = async (id: string) => {
        await data.markSeen(id);
        setSelectedIds(previous => {
            if (!previous.has(id)) return previous;
            const next = new Set(previous);
            next.delete(id);
            return next;
        });
    };
    const markRowSeen = (id: string) => {
        void markSeen(id).then(loadCount).catch(() => setError('Не вдалося позначити сповіщення прочитаним.'));
    };

    const markSelected = async () => {
        const available = new Map([...searchItems, ...items].map(item => [item.reference, item]));
        const pending = [...selectedIds].filter(id => available.get(id)?.seen === false);
        const pendingIds = new Set(pending);
        setSelectedIds(previous => new Set([...previous].filter(id => !selectedIds.has(id) || pendingIds.has(id))));
        setBulkSuccess(false);
        setBulkBusy(true);
        setBulkProgress(0);
        let failed = false;
        for (let i = 0; i < pending.length; i += 4) {
            const batch = pending.slice(i, i + 4);
            const results = await Promise.allSettled(batch.map(markSeen));
            if (results.some(result => result.status === 'rejected')) failed = true;
            setBulkProgress(Math.min(i + 4, pending.length));
        }
        setBulkBusy(false);
        if (failed) setError('Не вдалося позначити деякі сповіщення. Спробуйте ще раз.');
        else setBulkSuccess(true);
        void loadCount();
    };
    const normalized = useMemo(() => items.map(item => convertNotification(item)).filter((item): item is NotificationItem => item !== null), [items]);
    const normalizedSearch = useMemo(() => searchItems.map(item => convertNotification(item)).filter((item): item is NotificationItem => item !== null), [searchItems]);
    const matchingSearch = useMemo(
        () => filterNotifications(normalizedSearch, debouncedQuery, statusFilter, category),
        [normalizedSearch, debouncedQuery, statusFilter, category],
    );
    const displayed = filtered ? matchingSearch : normalized;
    const sections = useMemo(() => NOTIFICATION_DAYS.map(day => {
        const list = displayed.filter(item => getNotificationDay(item.created) === day);
        return { day, entries: groupNotifications ? groupSimilarNotifications(list) : list.map(item => ({ kind: 'single' as const, item })) };
    }), [displayed, groupNotifications]);
    const totalEntries = sections.reduce((total, section) => total + section.entries.length, 0);
    const canRevealMore = visibleEntries < totalEntries;
    const canLoadNextPage = !loading && !error && !query.trim() && !searchActive &&
        statusFilter === 'all' && category === 'all' && page > 0 && page < pages;
    useEffect(() => {
        const target = resultsEndRef.current;
        if (!target || (!canRevealMore && !canLoadNextPage)) return;

        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            if (canRevealMore) {
                setVisibleEntries(current => Math.min(current + 50, totalEntries));
            } else {
                void load(page + 1);
            }
        }, { rootMargin: '400px' });
        observer.observe(target);
        return () => observer.disconnect();
    }, [canRevealMore, canLoadNextPage, visibleEntries, totalEntries, page, load]);
    return (
        <ModulePage stateKey="notifications" className="pb-[calc(var(--tab-bar-height,68px)+var(--safe-area-bottom,0px))] md:pb-0">
            <div className="flex min-h-[70vh] flex-col gap-8 md:gap-12" onDoubleClick={event => {
                if (event.target === event.currentTarget) cancelSelection();
            }}>
                <PageHeader
                    title="Сповіщення"
                    description="Ваші оновлення та активність спільноти"
                    media={<div className="flex aspect-square w-full items-center justify-center rounded-(--base-radius) bg-primary/10"><MaterialSymbolsNotificationsRounded className="size-7 text-primary-foreground" /></div>}
                    titleSuffix={count > 0 ? <Badge variant="warning">{count}</Badge> : undefined}
                    action={<img src={logo} alt="Hikka Forge" className="size-5 shrink-0 opacity-60" />}
                />
                <div className="flex min-w-0 flex-col gap-4" onDoubleClick={event => {
                    if (event.target === event.currentTarget) cancelSelection();
                }}>
                    <NotificationFilters query={query} setQuery={setQuery} status={statusFilter} setStatus={setStatusFilter}
                        category={category} setCategory={setCategory} searching={filtered && searching} />
                    {selecting && (
                        <NotificationSelectionBar count={selectedIds.size} busy={bulkBusy} progress={bulkProgress}
                            success={bulkSuccess} canSelectAll={!searching && !searchError}
                            onSelectAll={() => setSelectedIds(new Set(matchingSearch.map(item => item.reference)))}
                            onMarkRead={() => void markSelected()} onCancel={cancelSelection} />
                    )}
                    <NotificationsList sections={sections} limit={visibleEntries} dateTimeNow={dateTimeNow}
                        markSeen={markRowSeen} selecting={selecting} selectedIds={selectedIds} toggle={toggle} toggleGroup={toggleGroup}
                        loading={loading} error={error} page={page} pages={pages} searching={searching} searchError={searchError}
                        searchProgress={searchProgress} searchActive={searchActive} filtered={filtered}
                        onRetry={() => void load(page ? page + 1 : 1)}
                        endRef={canRevealMore || canLoadNextPage ? resultsEndRef : undefined} />
                </div>
            </div>
        </ModulePage>
    );
}
