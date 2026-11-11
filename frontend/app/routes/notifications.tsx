import type { Notification } from "@hms/shared";
import { type JSX, useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import {
    fetchNotifications,
    markNotificationAsRead,
    NOTIFICATIONS_CHANGED_EVENT,
    NotificationApiError,
    type NotificationListResponse,
} from "../lib/notifications";
import type { Route } from "./+types/notifications";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Notifications | HMS" }];
}

const PAGE_SIZE = 20;

function NotificationItem({
    notification,
    onRead,
}: {
    notification: Notification;
    onRead: (notification: Notification) => void;
}): JSX.Element {
    const isUnread = notification.read_at === null;
    const [markingRead, setMarkingRead] = useState(false);

    const handleRead = async (): Promise<void> => {
        if (!isUnread || markingRead) {
            return;
        }
        setMarkingRead(true);
        try {
            const updated = await markNotificationAsRead(notification.id);
            onRead(updated);
            window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
        } finally {
            setMarkingRead(false);
        }
    };

    return (
        <li
            className={`rounded-xl border p-4 shadow-xs ${
                isUnread ? "border-primary-line bg-primary-soft" : "border-line bg-surface"
            }`}
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">
                        {notification.type.replaceAll("_", " ")}
                    </p>
                    <h2 className="mt-1 text-base font-semibold text-fg">{notification.title}</h2>
                </div>
                <time
                    className="shrink-0 text-sm text-fg-subtle"
                    dateTime={notification.created_at}
                >
                    {formatDateTime(notification.created_at)}
                </time>
            </div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-fg-muted">
                {notification.body}
            </p>
            {isUnread ? (
                <button
                    type="button"
                    onClick={() => void handleRead()}
                    disabled={markingRead}
                    className="mt-4 rounded-lg border border-line-strong px-3 py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-hover disabled:cursor-wait disabled:opacity-60"
                >
                    {markingRead ? "Marking as read…" : "Mark as read"}
                </button>
            ) : (
                <p className="mt-4 text-sm text-fg-subtle">Read</p>
            )}
        </li>
    );
}

export default function Notifications(): JSX.Element {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [result, setResult] = useState<NotificationListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

    const loadNotifications = useCallback(async (): Promise<void> => {
        setLoading(true);
        setError(null);
        try {
            setResult(await fetchNotifications(page, PAGE_SIZE));
        } catch (caught: unknown) {
            setError(
                caught instanceof NotificationApiError && caught.status === 401
                    ? "Your session has expired. Please sign in again."
                    : caught instanceof Error
                      ? caught.message
                      : "Unable to load notifications.",
            );
        } finally {
            setLoading(false);
        }
    }, [page]);

    useEffect(() => {
        if (getSession() === null) {
            navigate("/login", { replace: true });
            return;
        }
        void loadNotifications();
    }, [loadNotifications, navigate]);

    const updateReadNotification = (updated: Notification): void => {
        setResult((current) =>
            current === null
                ? current
                : {
                      ...current,
                      notifications: current.notifications.map((notification) =>
                          notification.id === updated.id ? updated : notification,
                      ),
                      unread_count: Math.max(
                          0,
                          current.unread_count -
                              (updated.read_at !== null &&
                              current.notifications.some(
                                  (notification) =>
                                      notification.id === updated.id &&
                                      notification.read_at === null,
                              )
                                  ? 1
                                  : 0),
                      ),
                  },
        );
    };

    const totalPages = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));
    const setPage = (nextPage: number): void => {
        const next = new URLSearchParams(searchParams);
        next.set("page", String(nextPage));
        setSearchParams(next);
    };

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium text-primary">HMS</p>
                        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">
                            Notifications
                        </h1>
                        <p className="mt-2 text-sm text-fg-muted">
                            Updates about your HMS activity and records.
                        </p>
                    </div>
                    {result !== null && (
                        <p className="text-sm text-fg-muted" aria-live="polite">
                            {result.unread_count} unread
                        </p>
                    )}
                </div>

                <section className="mt-6" aria-label="Notifications">
                    {loading ? (
                        <div className="space-y-3" role="status" aria-label="Loading notifications">
                            <span className="sr-only">Loading notifications</span>
                            {[1, 2, 3].map((item) => (
                                <div key={item} className="h-36 animate-pulse rounded-xl bg-line" />
                            ))}
                        </div>
                    ) : error !== null ? (
                        <div
                            className="rounded-xl border border-danger-line bg-danger-soft p-5"
                            role="alert"
                        >
                            <p className="font-medium text-danger-soft-fg">{error}</p>
                            <button
                                type="button"
                                onClick={() => void loadNotifications()}
                                className="mt-4 rounded-lg bg-danger px-3 py-2 text-sm font-medium text-danger-fg transition-colors hover:bg-danger-hover"
                            >
                                Retry
                            </button>
                        </div>
                    ) : result === null || result.notifications.length === 0 ? (
                        <div className="rounded-xl border border-line bg-surface p-8 text-center">
                            <h2 className="font-semibold text-fg">You’re all caught up</h2>
                            <p className="mt-2 text-sm text-fg-muted">
                                Appointment and verified lab updates will show here when available.
                            </p>
                        </div>
                    ) : (
                        <>
                            <ul className="space-y-3">
                                {result.notifications.map((notification) => (
                                    <NotificationItem
                                        key={notification.id}
                                        notification={notification}
                                        onRead={updateReadNotification}
                                    />
                                ))}
                            </ul>
                            {totalPages > 1 && (
                                <nav
                                    className="mt-6 flex items-center justify-between gap-4"
                                    aria-label="Notification pages"
                                >
                                    <button
                                        type="button"
                                        onClick={() => setPage(page - 1)}
                                        disabled={page <= 1}
                                        className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        Previous
                                    </button>
                                    <span className="text-sm tabular-nums text-fg-muted">
                                        Page {page} of {totalPages}
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setPage(page + 1)}
                                        disabled={page >= totalPages}
                                        className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium text-fg transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        Next
                                    </button>
                                </nav>
                            )}
                        </>
                    )}
                </section>
            </main>
            <SiteFooter />
        </div>
    );
}
