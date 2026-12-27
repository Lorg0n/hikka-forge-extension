import type { NotificationItem } from './notifications';

export const NOTIFICATION_CATEGORIES = [
    { id: 'comments', label: 'Коментарі', types: ['comment_reply', 'comment_tag', 'edit_comment', 'collection_comment', 'article_comment'] },
    { id: 'votes', label: 'Оцінки', types: ['comment_vote', 'collection_vote', 'article_vote'] },
    { id: 'edits', label: 'Правки', types: ['edit_accepted', 'edit_denied', 'edit_updated'] },
    { id: 'follows', label: 'Підписки', types: ['follow'] },
    { id: 'anime', label: 'Аніме', types: ['schedule_anime'] },
    { id: 'hikka', label: 'Hikka', types: ['hikka_update', 'thirdparty_login'] },
] as const;

export type NotificationStatusFilter = 'all' | 'read' | 'unread';
export type NotificationCategory = 'all' | typeof NOTIFICATION_CATEGORIES[number]['id'];

export function filterNotifications(
    items: NotificationItem[],
    query: string,
    status: NotificationStatusFilter,
    category: NotificationCategory,
): NotificationItem[] {
    const needle = query.toLocaleLowerCase('uk');
    const selectedCategory = NOTIFICATION_CATEGORIES.find(option => option.id === category);
    return items.filter(item => {
        const matchesQuery = !needle || [item.title, item.description, item.preview, item.actor?.username]
            .some(value => value?.toLocaleLowerCase('uk').includes(needle));
        const matchesStatus = status === 'all' || (status === 'unread' ? !item.seen : item.seen);
        const matchesCategory = !selectedCategory || (selectedCategory.types as readonly string[]).includes(item.type);
        return matchesQuery && matchesStatus && matchesCategory;
    });
}
