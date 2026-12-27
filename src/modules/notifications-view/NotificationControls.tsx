import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Check, CheckCheck, ChevronDown, LoaderCircle, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NOTIFICATION_CATEGORIES, type NotificationCategory, type NotificationStatusFilter } from './notification-filters';

const STATUS_OPTIONS = [
    { id: 'unread', label: 'Непрочитані' },
    { id: 'read', label: 'Прочитані' },
] as const;

interface NotificationFiltersProps {
    query: string;
    setQuery: (query: string) => void;
    status: NotificationStatusFilter;
    setStatus: (status: NotificationStatusFilter) => void;
    category: NotificationCategory;
    setCategory: (category: NotificationCategory) => void;
    searching: boolean;
}

export function NotificationFilters({ query, setQuery, status, setStatus, category, setCategory, searching }: NotificationFiltersProps) {
    const [showAllCategories, setShowAllCategories] = useState(false);
    const all = status === 'all' && category === 'all';

    return (
        <div className="flex flex-col gap-4">
            <div className="relative w-full">
                <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={event => setQuery(event.target.value)} placeholder="Пошук сповіщень..." aria-label="Пошук сповіщень" className="h-11 w-full pl-10 pr-20" />
                {searching && <LoaderCircle className="absolute right-10 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-label="Пошук" />}
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Очистити пошук" disabled={!query}
                    onClick={() => setQuery('')} className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground disabled:invisible">
                    <X className="size-4" />
                </Button>
            </div>
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="badge" variant={all ? 'default' : 'outline'} aria-pressed={all} onClick={() => { setStatus('all'); setCategory('all'); }}>
                    Усі
                </Button>
                <span aria-hidden="true" className="my-1 w-px self-stretch bg-border" />
                {STATUS_OPTIONS.map(option => (
                    <Button key={option.id} type="button" size="badge" variant={status === option.id ? 'default' : 'outline'} aria-pressed={status === option.id}
                        onClick={() => setStatus(status === option.id ? 'all' : option.id)}>
                        {option.label}
                    </Button>
                ))}
                <span aria-hidden="true" className="my-1 w-px self-stretch bg-border" />
                {NOTIFICATION_CATEGORIES.filter((option, index) => index < 4 || showAllCategories || category === option.id).map(option => (
                    <Button key={option.id} type="button" size="badge" variant={category === option.id ? 'default' : 'outline'} aria-pressed={category === option.id}
                        onClick={() => setCategory(category === option.id ? 'all' : option.id)}>
                        {option.label}
                    </Button>
                ))}
                <Button type="button" size="badge" variant="outline" aria-label={showAllCategories ? 'Приховати категорії' : 'Показати більше категорій'}
                    aria-expanded={showAllCategories} onClick={() => setShowAllCategories(value => !value)}>
                    <ChevronDown className={`transition-transform ${showAllCategories ? 'rotate-180' : ''}`} />
                </Button>
            </div>
        </div>
    );
}

interface NotificationSelectionBarProps {
    count: number;
    busy: boolean;
    progress: number;
    success: boolean;
    canSelectAll: boolean;
    onSelectAll: () => void;
    onMarkRead: () => void;
    onCancel: () => void;
}

export function NotificationSelectionBar({ count, busy, progress, success, canSelectAll, onSelectAll, onMarkRead, onCancel }: NotificationSelectionBarProps) {
    return (
        <div className="sticky top-0 z-20 mt-3 flex items-center justify-between gap-2 rounded-md border border-border bg-card/80 px-4 py-2 shadow-sm backdrop-blur-xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-200 md:top-16">
            <span className="text-sm text-muted-foreground">Вибрано: {count}{busy && ` · ${progress}`}</span>
            <div className="flex gap-1">
                <Button size="icon-md" variant="ghost" aria-label="Вибрати всі" title="Вибрати всі" disabled={!canSelectAll || busy} onClick={onSelectAll}>
                    <Icon icon="boxicons:select-all" />
                </Button>
                <Button size="icon-md" variant="ghost" aria-label="Прочитати вибрані" title="Прочитати вибрані" disabled={!count || busy} onClick={onMarkRead}>
                    {busy ? <LoaderCircle className="motion-safe:animate-spin" /> : success
                        ? <Check className="text-success-foreground motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:fade-in motion-safe:duration-200" />
                        : <CheckCheck className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200" />}
                </Button>
                <span aria-hidden="true" className="my-2 mx-1 w-px self-stretch bg-border" />
                <Button size="icon-md" variant="ghost" aria-label="Скасувати" title="Скасувати" disabled={busy} onClick={onCancel}><X /></Button>
            </div>
        </div>
    );
}
