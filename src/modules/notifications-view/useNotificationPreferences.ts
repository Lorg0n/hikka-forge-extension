import { useEffect, useState } from 'react';
import browser from '@/utils/browser';

export function useNotificationPreferences() {
    const [groupNotifications, setGroupNotifications] = useState(false);
    const [showDateTime, setShowDateTime] = useState(true);
    const [now, setNow] = useState(Date.now);
    const dateTimeNow = showDateTime ? now : null;
    useEffect(() => {
        if (!showDateTime) return;
        const update = () => setNow(Date.now());
        update();
        const timer = window.setInterval(update, 60_000);
        return () => window.clearInterval(timer);
    }, [showDateTime]);
    useEffect(() => {
        const settings = {
            'module_setting_notifications-page_groupNotifications': (value: unknown) => setGroupNotifications(value === true),
            'module_setting_notifications-page_showDateTime': (value: unknown) => setShowDateTime(value !== false),
        };
        const entries = Object.entries(settings);
        let active = true;
        const changed = new Set<string>();
        const onChange = (changes: Record<string, { newValue?: unknown }>, area: string) => {
            if (area !== 'sync') return;
            for (const [key, apply] of entries) {
                if (!(key in changes)) continue;
                changed.add(key);
                apply(changes[key].newValue);
            }
        };
        browser.storage.onChanged.addListener(onChange);
        void browser.storage.sync.get(Object.keys(settings)).then(values => {
            if (!active) return;
            for (const [key, apply] of entries) {
                if (!changed.has(key)) apply(values[key]);
            }
        }).catch(() => {});
        return () => { active = false; browser.storage.onChanged.removeListener(onChange); };
    }, []);
    return { groupNotifications, dateTimeNow };
}
