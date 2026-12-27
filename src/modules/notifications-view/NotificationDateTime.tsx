import { formatNotificationDate } from './notification-dates';

export function NotificationDateTime({ timestamp, now }: { timestamp: number; now: number }) {
    const date = formatNotificationDate(timestamp, now);
    if (!date) return null;
    return <time dateTime={date.dateTime} title={date.title} className="text-xs tabular-nums text-muted-foreground">
        {date.label}
    </time>;
}
