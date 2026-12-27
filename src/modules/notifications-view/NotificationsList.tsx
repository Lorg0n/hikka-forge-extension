import type { Ref } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import MaterialSymbolsNotificationsRounded from './icons/MaterialSymbolsNotificationsRounded';
import { NotificationGroup, NotificationRow } from './NotificationEntries';
import type { NotificationEntry } from './notification-groups';
import type { NotificationItem } from './notifications';

const DAY_LABELS = { today: 'Сьогодні', yesterday: 'Вчора', earlier: 'Раніше' };

function NotificationsSkeleton() {
    return <div role="status" aria-label="Завантаження сповіщень">
        {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex gap-3 border-t border-border px-3 py-3">
                <Skeleton className="size-10 shrink-0" />
                <div className="flex flex-1 flex-col gap-2">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-2 w-16" />
                </div>
            </div>
        ))}
    </div>;
}

interface NotificationsListProps {
    sections: { day: keyof typeof DAY_LABELS; entries: NotificationEntry<NotificationItem>[] }[];
    limit: number;
    dateTimeNow: number | null;
    markSeen: (id: string) => void;
    selecting: boolean;
    selectedIds: Set<string>;
    toggle: (id: string) => void;
    toggleGroup: (ids: string[]) => void;
    loading: boolean;
    error: string;
    page: number;
    pages: number;
    searching: boolean;
    searchError: string;
    searchProgress: number;
    searchActive: boolean;
    filtered: boolean;
    onRetry: () => void;
    endRef?: Ref<HTMLDivElement>;
}

export function NotificationsList({
    sections, limit, dateTimeNow, markSeen, selecting, selectedIds, toggle, toggleGroup,
    loading, error, page, pages, searching, searchError, searchProgress, searchActive, filtered, onRetry, endRef,
}: NotificationsListProps) {
    const empty = sections.every(section => section.entries.length === 0);
    const entryProps = { markSeen, selecting, dateTimeNow, toggle };
    let remaining = limit;

    return (
        <div className="mt-3 overflow-hidden rounded-md border border-border">
            {sections.map(({ day, entries }) => {
                const visible = entries.slice(0, remaining);
                remaining -= visible.length;
                if (!visible.length) return null;
                return <section key={day}>
                    <div className="border-y border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-muted-foreground">{DAY_LABELS[day]}</div>
                    {visible.map(entry => entry.kind === 'group'
                        ? <NotificationGroup key={entry.key} {...entryProps} items={entry.items} selectedIds={selectedIds} toggleGroup={toggleGroup} />
                        : <NotificationRow key={entry.item.reference} {...entryProps} item={entry.item} selected={selectedIds.has(entry.item.reference)} />)}
                </section>;
            })}
            {searching && <span className="sr-only" role="status">Завантажено {searchProgress} із {pages} сторінок</span>}
            {filtered && searchError && <p className="p-4 text-sm text-destructive" role="alert">{searchError}</p>}
            {!searchActive && loading && (page === 0 ? <NotificationsSkeleton /> : (
                <div className="flex justify-center p-4" role="status" aria-label="Завантаження">
                    <LoaderCircle className="size-5 animate-spin text-muted-foreground" />
                </div>
            ))}
            {filtered && searching && empty && <NotificationsSkeleton />}
            {!searchActive && error && (
                <div className="p-4">
                    <p className="text-sm text-destructive">{error}</p>
                    <Button variant="outline" onClick={onRetry}>Спробувати ще</Button>
                </div>
            )}
            {!loading && !searching && !searchError && !error && empty && (
                <div className="p-8 text-center">
                    <MaterialSymbolsNotificationsRounded className="mx-auto mb-3 size-6 text-muted-foreground" />
                    <p className="font-medium">Сповіщень не знайдено</p>
                    <p className="text-sm text-muted-foreground">{filtered ? 'Спробуйте змінити пошуковий запит або фільтр' : 'Тут будуть відображатись майбутні сповіщення'}</p>
                </div>
            )}
            {endRef && <div ref={endRef} aria-hidden="true" className="h-px" />}
        </div>
    );
}
