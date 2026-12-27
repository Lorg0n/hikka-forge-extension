import { useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { getNotificationGroupActors, getNotificationGroupDescription } from './notification-groups';
import { getDeclensionWord } from './declension';
import { NotificationDateTime } from './NotificationDateTime';
import type { NotificationItem } from './notifications';
import MaterialSymbolsKeyboardArrowDownRounded from './icons/MaterialSymbolsKeyboardArrowDownRounded';
import MaterialSymbolsAddCommentRounded from './icons/MaterialSymbolsAddCommentRounded';
import MaterialSymbolsChangeCircleRounded from './icons/MaterialSymbolsChangeCircleRounded';
import MaterialSymbolsCheckCircleRounded from './icons/MaterialSymbolsCheckCircleRounded';
import MaterialSymbolsFavoriteRounded from './icons/MaterialSymbolsFavoriteRounded';
import MaterialSymbolsFlagCircleRounded from './icons/MaterialSymbolsFlagCircleRounded';
import MaterialSymbolsHeartMinusRounded from './icons/MaterialSymbolsHeartMinusRounded';
import MaterialSymbolsHeartPlusRounded from './icons/MaterialSymbolsHeartPlusRounded';
import MaterialSymbolsInfoRounded from './icons/MaterialSymbolsInfoRounded';
import MaterialSymbolsLiveTvRounded from './icons/MaterialSymbolsLiveTvRounded';
import MaterialSymbolsLockOpenRightOutlineRounded from './icons/MaterialSymbolsLockOpenRightOutlineRounded';
import MaterialSymbolsPersonAddRounded from './icons/MaterialSymbolsPersonAddRounded';
import MaterialSymbolsNotificationsRounded from './icons/MaterialSymbolsNotificationsRounded';
import FeMention from './icons/FeMention';

const icons = {
    edit_accepted: MaterialSymbolsCheckCircleRounded, edit_denied: MaterialSymbolsFlagCircleRounded, edit_updated: MaterialSymbolsChangeCircleRounded,
    comment_reply: MaterialSymbolsAddCommentRounded, comment_vote: MaterialSymbolsFavoriteRounded, comment_tag: FeMention,
    edit_comment: MaterialSymbolsAddCommentRounded, collection_comment: MaterialSymbolsAddCommentRounded, article_comment: MaterialSymbolsAddCommentRounded,
    hikka_update: MaterialSymbolsInfoRounded, schedule_anime: MaterialSymbolsLiveTvRounded, follow: MaterialSymbolsPersonAddRounded,
    collection_vote: MaterialSymbolsFavoriteRounded, article_vote: MaterialSymbolsFavoriteRounded, thirdparty_login: MaterialSymbolsLockOpenRightOutlineRounded,
} as const;
const accents: Record<string, string> = {
    primary: 'bg-primary text-primary-foreground border-primary-border', success: 'bg-success text-success-foreground border-success-border',
    warning: 'bg-warning text-warning-foreground border-warning-border', destructive: 'bg-destructive text-destructive-foreground border-destructive-border',
    info: 'bg-info text-info-foreground border-info-border', neutral: 'bg-muted text-muted-foreground border-border',
};
function getNotificationIcon(item: NotificationItem) {
    if (item.scoreSign) return item.scoreSign > 0 ? MaterialSymbolsHeartPlusRounded : MaterialSymbolsHeartMinusRounded;
    return icons[item.type] || MaterialSymbolsNotificationsRounded;
}

interface NotificationEntryActions {
    markSeen: (id: string) => void;
    selecting: boolean;
    toggle: (id: string) => void;
    dateTimeNow: number | null;
}

const MARKDOWN_ELEMENTS = ['p', 'strong', 'em', 'del', 'code'];

function NotificationMarkdown({ children }: { children: string }) {
    return <ReactMarkdown allowedElements={MARKDOWN_ELEMENTS} unwrapDisallowed>{children}</ReactMarkdown>;
}

function notificationTone(unread: boolean, selected: boolean) {
    const border = unread ? 'border-l-primary-foreground/60' : 'border-l-transparent';
    const background = selected ? 'bg-accent/65 hover:bg-accent' : unread ? 'bg-primary-foreground/10 hover:bg-muted' : 'hover:bg-muted';
    return `${border} ${background}`;
}

function useLongPress(action: () => void, disabled: boolean) {
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const origin = useRef({ x: 0, y: 0 });
    const triggered = useRef(false);
    const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
    useEffect(() => cancel, []);
    return {
        onPointerDown: (event: React.PointerEvent) => {
            if (event.pointerType !== 'touch' || disabled) return;
            triggered.current = false; origin.current = { x: event.clientX, y: event.clientY };
            cancel(); timer.current = setTimeout(() => { triggered.current = true; action(); }, 550);
        },
        onPointerMove: (event: React.PointerEvent) => { if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 10) cancel(); },
        onPointerUp: cancel,
        onPointerCancel: cancel,
        onContextMenu: (event: React.MouseEvent) => { if (triggered.current) event.preventDefault(); },
        onClickCapture: (event: React.MouseEvent) => { if (triggered.current) { event.preventDefault(); event.stopPropagation(); triggered.current = false; } },
    };
}
function NotificationSelection({ selecting, checked, partial = false, label, onChange }: {
    selecting: boolean;
    checked: boolean;
    partial?: boolean;
    label: string;
    onChange: () => void;
}) {
    return <label
        className={`absolute inset-y-0 right-1.5 my-auto flex size-10 items-center justify-center rounded-md ${selecting ? 'cursor-pointer hover:bg-accent' : 'invisible'}`}
        aria-hidden={!selecting}
        onClick={event => event.stopPropagation()}
    >
        <input
            type="checkbox"
            aria-label={label}
            disabled={!selecting}
            checked={checked}
            ref={input => { if (input) input.indeterminate = partial; }}
            onChange={onChange}
            className="size-5 cursor-pointer accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:size-4"
        />
    </label>;
}
interface NotificationRowProps extends NotificationEntryActions {
    item: NotificationItem;
    selected: boolean;
}

export function NotificationRow({ item, markSeen, selecting, selected, toggle, dateTimeNow }: NotificationRowProps) {
    const longPress = useLongPress(() => toggle(item.reference), selecting);
    const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => { if (clickTimer.current) clearTimeout(clickTimer.current); }, []);
    const NotificationIcon = getNotificationIcon(item);
    const image = item.actor?.avatar || item.contentImage;

    const handleDoubleClick = (event: React.MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
        if (clickTimer.current) clearTimeout(clickTimer.current);
        if (!selecting) toggle(item.reference);
    };
    const handleClick = (event: React.MouseEvent) => {
        if (!selecting && !event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        if (event.detail < 2) toggle(item.reference);
    };
    const handleLinkClick = (event: React.MouseEvent) => {
        if (selecting || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        if (clickTimer.current) clearTimeout(clickTimer.current);
        if (event.detail > 1) return;
        clickTimer.current = setTimeout(() => {
            if (!item.seen) markSeen(item.reference);
            window.location.assign(item.href);
        }, event.detail === 0 ? 0 : 300);
    };

    return <div {...longPress} onDoubleClick={handleDoubleClick} onClick={handleClick}
        className={`group/item relative flex gap-3 border-t border-l-4 border-border py-2.5 pr-12 pl-3 transition-colors ${notificationTone(!item.seen, selecting && selected)}`}>
        <div className="relative size-10 shrink-0">
            {image ? <img src={image} alt={item.actor?.username || ''} className="size-10 rounded-md object-cover" /> : <div className="flex size-10 items-center justify-center rounded-md border border-border bg-secondary/40"><NotificationIcon className="size-5" /></div>}
            {image && <span className={`absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-sm border ${accents[item.accent]}`}><NotificationIcon className="size-2.5" /></span>}
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col gap-1">
            {item.href !== '#' && <a href={item.href} className="absolute inset-0 z-10" aria-label={item.title} onClick={handleLinkClick} />}
            <div className="flex min-w-0 items-center gap-2">
                <span className="min-w-0 truncate text-sm font-medium leading-tight">{item.title}</span>
                {item.scoreSign && <span className={`shrink-0 rounded-sm border px-1 text-xs font-bold tabular-nums ${accents[item.accent]}`}>{item.scoreSign > 0 ? '+1' : '-1'}</span>}
            </div>
            <div className="line-clamp-2 text-xs text-muted-foreground"><NotificationMarkdown>{item.description || ''}</NotificationMarkdown></div>
            {item.preview && <blockquote className={`mt-0.5 border-l-2 border-muted-foreground/20 pl-2 text-xs text-muted-foreground ${item.type === 'comment_vote' ? 'whitespace-pre-wrap break-words' : 'line-clamp-1'}`}><NotificationMarkdown>{item.preview}</NotificationMarkdown></blockquote>}
            {dateTimeNow !== null && <NotificationDateTime timestamp={item.created} now={dateTimeNow} />}
        </div>
        <NotificationSelection selecting={selecting} checked={selected} label="Вибрати сповіщення" onChange={() => toggle(item.reference)} />
    </div>;
}
interface NotificationGroupProps extends NotificationEntryActions {
    items: NotificationItem[];
    selectedIds: Set<string>;
    toggleGroup: (ids: string[]) => void;
}

export function NotificationGroup({ items, markSeen, selecting, selectedIds, toggle, toggleGroup, dateTimeNow }: NotificationGroupProps) {
    const selectGroup = () => toggleGroup(items.map(item => item.reference));
    const longPress = useLongPress(selectGroup, selecting);
    const groupSelected = items.every(item => selectedIds.has(item.reference));
    const groupPartial = !groupSelected && items.some(item => selectedIds.has(item.reference));
    const [latest] = items;
    const actors = getNotificationGroupActors(items);
    const unseen = items.filter(item => !item.seen);
    const score = latest.scoreSign ? latest.scoreSign * items.length : 0;
    const GroupIcon = getNotificationIcon(latest);
    const image = latest.actor?.avatar || latest.contentImage;
    const avatar = (actor: typeof actors[number], className: string) => <div className={`absolute flex size-7 items-center justify-center overflow-hidden rounded-md bg-secondary text-xs font-medium uppercase ${className}`}>{actor.avatar ? <img src={actor.avatar} alt={actor.username || ''} className="size-full object-cover" /> : actor.username?.[0]}</div>;
    return <Collapsible {...longPress} className="border-t border-border first:border-t-0" onOpenChange={open => { if (open && !selecting) unseen.forEach(item => markSeen(item.reference)); }}>
        <div className={`relative border-l-4 transition-colors ${notificationTone(unseen.length > 0, selecting && groupSelected)}`}>
            <CollapsibleTrigger onDoubleClick={event => { event.preventDefault(); event.stopPropagation(); if (!selecting) selectGroup(); }}
                className="group/item flex w-full min-w-0 cursor-pointer gap-3 rounded-sm py-2.5 pr-12 pl-3 text-left outline-none focus-visible:bg-muted">
                <div className="relative size-10 shrink-0">
                    {actors[1] ? <>{avatar(actors[1], 'top-0 left-0')}{avatar(actors[0], 'right-0 bottom-0 ring-2 ring-popover')}</> : image ? <img src={image} alt={latest.actor?.username || ''} className="size-10 rounded-md object-cover" /> : <div className="flex size-10 items-center justify-center rounded-md border border-border bg-secondary/40"><GroupIcon className="size-5" /></div>}
                    {(actors[1] || image) && <div className={`absolute -right-0.5 -bottom-0.5 flex size-4 items-center justify-center rounded-sm border ${accents[latest.accent]}`}><GroupIcon className="size-2.5" /></div>}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 truncate text-sm font-medium leading-tight">{latest.title}</span>
                        <span className={`shrink-0 rounded-sm border px-1 text-xs font-bold tabular-nums ${accents[score > 0 ? 'success' : score < 0 ? 'destructive' : 'neutral']}`}>{score > 0 ? `+${score}` : score < 0 ? score : items.length}</span>
                        <MaterialSymbolsKeyboardArrowDownRounded aria-hidden="true"
                            className={`size-5 shrink-0 text-muted-foreground transition-transform group-data-[state=open]/item:rotate-180 ${selecting ? '' : 'absolute inset-y-0 right-4 my-auto'}`} />
                    </div>
                    <div className="line-clamp-2 text-xs text-muted-foreground"><NotificationMarkdown>{getNotificationGroupDescription(items)}</NotificationMarkdown></div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        {dateTimeNow !== null && <NotificationDateTime timestamp={latest.created} now={dateTimeNow} />}
                        {unseen.length > 0 && unseen.length < items.length && <span className="font-medium text-primary-foreground">{unseen.length} {getDeclensionWord(unseen.length, ['нове', 'нові', 'нових'])}</span>}
                    </div>
                </div>
            </CollapsibleTrigger>
            <NotificationSelection selecting={selecting} checked={groupSelected} partial={groupPartial}
                label="Вибрати групу" onChange={selectGroup} />
        </div>
        <CollapsibleContent className="overflow-hidden border-t border-border">{items.map(item => <div key={item.reference} className="pl-5"><NotificationRow item={item} markSeen={markSeen} selecting={selecting} dateTimeNow={dateTimeNow} selected={selectedIds.has(item.reference)} toggle={toggle} /></div>)}</CollapsibleContent>
    </Collapsible>;
}
