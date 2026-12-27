const notificationDateTimeFormatter = new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
});

const notificationRelativeTimeFormatter = new Intl.RelativeTimeFormat('uk-UA', {
    numeric: 'always',
    style: 'short',
});
const notificationDateFormatter = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' });
const notificationDateWithYearFormatter = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
});

export function formatNotificationDate(timestamp: number, now: number) {
    const date = new Date(timestamp * 1000);
    if (!Number.isFinite(date.getTime())) return null;

    const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60_000));
    const dateNeedsYear = date.getFullYear() !== new Date(now).getFullYear() || minutes >= 330 * 24 * 60;
    let label: string;
    if (dateNeedsYear) label = notificationDateWithYearFormatter.format(date);
    else if (minutes === 0) label = 'Щойно';
    else if (minutes < 60) label = notificationRelativeTimeFormatter.format(-minutes, 'minute');
    else if (minutes < 24 * 60) label = notificationRelativeTimeFormatter.format(-Math.floor(minutes / 60), 'hour');
    else label = notificationDateFormatter.format(date);

    return { label, dateTime: date.toISOString(), title: notificationDateTimeFormatter.format(date) };
}

export function getNotificationDay(timestamp: number, now = new Date()): 'today' | 'yesterday' | 'earlier' {
    const date = new Date(timestamp * 1000);
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return date >= today ? 'today' : date >= yesterday ? 'yesterday' : 'earlier';
}
