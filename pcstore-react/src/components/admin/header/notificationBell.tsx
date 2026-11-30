import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Bell,
    BellOff,
    MessageSquare,
    Package,
    ShieldCheck,
    ShoppingBag,
} from 'lucide-react';

export interface NotificationItem {
    id: string;
    title: string;
    content: string;
    time: string;
    gradient: string;
    icon: string;
    isRead: boolean;
    category?: 'order' | 'inventory' | 'warranty' | 'review' | 'system';
    isNew?: boolean;
}

const getCategoryIcon = (category?: NotificationItem['category']) => {
    switch (category) {
        case 'order':
            return <ShoppingBag className="w-4 h-4" aria-hidden="true" />;
        case 'inventory':
            return <Package className="w-4 h-4" aria-hidden="true" />;
        case 'warranty':
            return <ShieldCheck className="w-4 h-4" aria-hidden="true" />;
        case 'review':
            return <MessageSquare className="w-4 h-4" aria-hidden="true" />;
        case 'system':
        default:
            return <Bell className="w-4 h-4" aria-hidden="true" />;
    }
};

export const NotificationBell: React.FC = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'all' | 'unread'>('all');
    const [items, setItems] = useState<NotificationItem[]>([]);
    const [isLoading] = useState(false);
    const [announcement, setAnnouncement] = useState('');

    const rootRef = useRef<HTMLDivElement>(null);
    const bellBtnRef = useRef<HTMLButtonElement>(null);

    const unreadCount = items.filter((item) => !item.isRead).length;
    const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

    // Close on outside click
    useEffect(() => {
        const handleOutsideClick = (e: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('pointerdown', handleOutsideClick);
        }
        return () => {
            document.removeEventListener('pointerdown', handleOutsideClick);
        };
    }, [isOpen]);

    // Close on Escape key and return focus to bell
    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            if (e.key === 'Escape' && isOpen) {
                setIsOpen(false);
                bellBtnRef.current?.focus();
            }
        },
        [isOpen]
    );

    // Mark single item as read
    const handleItemClick = (id: string) => {
        setItems((prev) =>
            prev.map((it) => (it.id === id ? { ...it, isRead: true } : it))
        );
    };

    // Mark all items as read
    const handleMarkAllRead = () => {
        setItems((prev) => prev.map((item) => ({ ...item, isRead: true })));
        setAnnouncement('Đã đánh dấu tất cả thông báo là đã đọc');
    };

    const filteredItems = items.filter((item) => {
        if (activeTab === 'unread') return !item.isRead;
        return true;
    });

    return (
        <div
            ref={rootRef}
            className="relative inline-block font-sans"
            onKeyDown={handleKeyDown}
        >
            {/* Trigger Button */}
            <button
                ref={bellBtnRef}
                type="button"
                aria-expanded={isOpen}
                aria-haspopup="true"
                aria-label={`Thông báo, ${unreadCount} chưa đọc`}
                onClick={() => setIsOpen((prev) => !prev)}
                className="relative w-9 h-9 rounded-md flex items-center justify-center bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1"
            >
                <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
                {unreadCount > 0 && (
                    <span
                        className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[11px] font-semibold leading-none tabular-nums ring-2 ring-white flex items-center justify-center"
                        aria-hidden="true"
                    >
                        {badgeLabel}
                    </span>
                )}
            </button>

            {/* Popover Panel */}
            {isOpen && (
                <div
                    role="region"
                    aria-label="Danh sách thông báo"
                    className="absolute right-0 mt-2 w-[380px] max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-md shadow-md overflow-hidden z-50 text-left"
                >
                    {/* Header */}
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <h3 className="text-sm font-semibold text-slate-900">
                                Thông báo
                            </h3>
                            <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md tabular-nums">
                                {unreadCount}
                            </span>
                        </div>
                        <button
                            type="button"
                            disabled={unreadCount === 0}
                            onClick={handleMarkAllRead}
                            className="text-xs font-medium text-blue-600 hover:text-blue-700 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                        >
                            Đánh dấu đã đọc tất cả
                        </button>
                    </div>

                    {/* Filter Tabs */}
                    <div
                        className="flex items-center gap-4 border-b border-slate-200 px-4"
                        role="tablist"
                        aria-label="Lọc thông báo"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'all'}
                            onClick={() => setActiveTab('all')}
                            className={`py-2 -mb-px text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                                activeTab === 'all'
                                    ? 'border-blue-600 text-slate-900'
                                    : 'border-transparent text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            Tất cả
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={activeTab === 'unread'}
                            onClick={() => setActiveTab('unread')}
                            className={`py-2 -mb-px text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                                activeTab === 'unread'
                                    ? 'border-blue-600 text-slate-900'
                                    : 'border-transparent text-slate-500 hover:text-slate-700'
                            }`}
                        >
                            <span>Chưa đọc</span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                                ({unreadCount})
                            </span>
                        </button>
                    </div>

                    {/* Notification List */}
                    <ul
                        className="max-h-[400px] overflow-y-auto divide-y divide-slate-100"
                        aria-live="polite"
                    >
                        {isLoading ? (
                            Array.from({ length: 3 }).map((_, idx) => (
                                <li
                                    key={idx}
                                    className="px-4 py-3 flex items-start gap-3"
                                    aria-hidden="true"
                                >
                                    <div className="w-8 h-8 rounded-md bg-slate-100 shrink-0 animate-pulse" />
                                    <div className="flex-1 min-w-0 space-y-1.5">
                                        <div className="h-3 w-2/3 bg-slate-100 rounded-md animate-pulse" />
                                        <div className="h-3 w-full bg-slate-100 rounded-md animate-pulse" />
                                        <div className="h-2.5 w-20 bg-slate-100 rounded-md animate-pulse" />
                                    </div>
                                </li>
                            ))
                        ) : filteredItems.length === 0 ? (
                            <li className="py-10 px-4 text-center">
                                <BellOff
                                    className="w-7 h-7 text-slate-300 mx-auto mb-2"
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                />
                                <p className="text-xs text-slate-500">
                                    Chưa có thông báo mới
                                </p>
                            </li>
                        ) : (
                            filteredItems.map((item) => (
                                <li key={item.id}>
                                    <button
                                        type="button"
                                        aria-label={`${item.title}, ${item.content}, ${item.time}${
                                            item.isRead ? '' : ', chưa đọc'
                                        }`}
                                        onClick={() => handleItemClick(item.id)}
                                        className={`w-full px-4 py-3 flex items-start gap-3 text-left cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:bg-slate-50 ${
                                            item.isRead ? 'bg-white' : 'bg-blue-50/30'
                                        }`}
                                    >
                                        <span className="w-8 h-8 rounded-md bg-slate-100 border border-slate-200/70 text-slate-600 flex items-center justify-center shrink-0">
                                            {getCategoryIcon(item.category)}
                                        </span>

                                        <span className="flex-1 min-w-0">
                                            <span className="block text-xs font-medium text-slate-900 line-clamp-1">
                                                {item.title}
                                            </span>
                                            <span className="block text-xs text-slate-600 line-clamp-2 mt-0.5">
                                                {item.content}
                                            </span>
                                            <span className="block text-[11px] text-slate-400 tabular-nums mt-1">
                                                {item.time}
                                            </span>
                                        </span>

                                        {!item.isRead && (
                                            <span
                                                className="w-1.5 h-1.5 rounded-full bg-blue-600 mt-1.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                        )}
                                    </button>
                                </li>
                            ))
                        )}
                    </ul>

                    {/* Screen reader live region */}
                    <div className="sr-only" aria-live="polite">
                        {announcement}
                    </div>
                </div>
            )}
        </div>
    );
};

export default NotificationBell;
