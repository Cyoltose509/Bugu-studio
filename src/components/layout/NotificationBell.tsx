"use client";

import { useState, useEffect, useCallback, useRef, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLang } from "@/lib/i18n/LangProvider";
import { t } from "@/lib/i18n/dict";
import TrophyIcon from "@/components/icons/TrophyIcon";
import CheckMarkButton from "@/components/icons/fluent/check-mark-button";
import CrossMark from "@/components/icons/fluent/cross-mark";
import Clipboard from "@/components/icons/fluent/clipboard";
import SpeechBalloon from "@/components/icons/fluent/speech-balloon";
import Label from "@/components/icons/fluent/label";
import VideoGame from "@/components/icons/fluent/video-game";
import OutboxTray from "@/components/icons/fluent/outbox-tray";
import CounterclockwiseArrows from "@/components/icons/fluent/counterclockwise-arrows";
import BustInSilhouette from "@/components/icons/fluent/bust-in-silhouette";
import Microphone from "@/components/icons/fluent/microphone";
import Books from "@/components/icons/fluent/books";
import IncomingEnvelope from "@/components/icons/fluent/incoming-envelope";
import EnvelopeWithArrow from "@/components/icons/fluent/envelope-with-arrow";
import Handshake from "@/components/icons/fluent/handshake";
import LadyBeetle from "@/components/icons/fluent/lady-beetle";
import Bell from "@/components/icons/fluent/bell";
import UserAvatar from "@/components/ui/UserAvatar";
import { bucketOf, notificationTabs, type NotifBucket } from "@/lib/notifications/buckets";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  content: string;
  relatedId?: string | null;
  relatedType?: string | null;
  relatedSlug?: string | null;
  read: boolean;
  createdAt: string;
  outcome?: {
    result: "approved" | "rejected" | "dismissed";
    emoji: string;
    handler?: { name: string | null; image: string | null };
  } | null;
}

interface UnreadBuckets {
  count: number;
  review: number;
  activity: number;
  bug: number;
}

const EMPTY_UNREAD: UnreadBuckets = { count: 0, review: 0, activity: 0, bug: 0 };

let _lastFetched = 0;
let _cachedUnread: Record<string, number> | null = null;
const CACHE_TTL = 10_000;

function applyUnread(data: Record<string, number>, isAdmin: boolean, set: (v: UnreadBuckets) => void) {
  set({
    count: data.count ?? 0,
    review: isAdmin ? (data.review ?? 0) : 0,
    activity: data.activity ?? 0,
    bug: isAdmin ? (data.bug ?? 0) : 0,
  });
}

function formatTime(iso: string, lang: "cn" | "en") {
  const d = new Date(iso);
  const now = new Date();
  const diff = (now.getTime() - d.getTime()) / 60000;
  if (diff < 1) return t(lang, "notification.justNow");
  if (diff < 60) return t(lang, "notification.minutesAgo", { n: Math.floor(diff) });
  if (diff < 1440) return t(lang, "notification.hoursAgo", { n: Math.floor(diff / 60) });
  return d.toLocaleDateString(lang === "en" ? "en-US" : "zh-CN");
}

function getIcon(type: string): ReactNode {
  if (type === "PROJECT_REVIEW") return <CheckMarkButton size={16} />;
  if (type === "PROPOSAL_REVIEW") return <Clipboard size={16} />;
  if (type === "COMMENT_REPLY" || type === "COMMENT_LIKE") return <SpeechBalloon size={16} />;
  if (type === "ROLE_CHANGE") return <Label size={16} />;
  if (type === "NEW_PROJECT" || type === "PROJECT_PUBLISHED") return <VideoGame size={16} />;
  if (type === "PROJECT_SUBMIT_ACK") return <OutboxTray size={16} />;
  if (type === "PROJECT_UPDATE" || type === "PROJECT_RESUBMIT") return <CounterclockwiseArrows size={16} />;
  if (type === "NEW_USER") return <BustInSilhouette size={16} />;
  if (type === "ACTIVITY_PROPOSAL") return <Microphone size={16} />;
  if (type === "ACTIVITY_ENROLL") return <Books size={16} />;
  if (type === "ACTIVITY_SUBMISSION") return <TrophyIcon size={16} />;
  if (type === "JAM_APPLICATION") return <IncomingEnvelope size={16} />;
  if (type === "JAM_APPROVED") return <CheckMarkButton size={16} />;
  if (type === "JAM_REJECTED") return <CrossMark size={16} />;
  if (type === "JAM_INVITATION") return <EnvelopeWithArrow size={16} />;
  if (type === "JAM_INVITATION_ACCEPTED") return <Handshake size={16} />;
  if (type === "MENTION") return <SpeechBalloon size={16} />;
  if (type === "ERROR_REPORT" || type === "CSP_VIOLATION") return <LadyBeetle size={16} />;
  return <Bell size={16} />;
}

function ExpandableText({
  children,
  className,
  grow = false,
}: {
  children: ReactNode;
  className?: string;
  grow?: boolean;
}) {
  return (
    <div
      className={`${grow ? "flex-1" : ""} min-w-0 max-h-5 overflow-hidden text-ellipsis whitespace-nowrap transition-[max-height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:max-h-40 group-hover:whitespace-normal group-hover:text-clip break-words ${className ?? ""}`}
    >
      {children}
    </div>
  );
}

function destination(item: NotificationItem, isAdmin: boolean): string | null {
  if (item.type === "ERROR_REPORT") {
    return item.relatedId ? `/admin/errors?reportId=${encodeURIComponent(item.relatedId)}` : "/admin/errors";
  }
  if (item.type === "CSP_VIOLATION") return null;
  if (item.type === "JAM_INVITATION") {
    return item.relatedId ? `/activities/${item.relatedId}#jam` : "/activities";
  }
  if (item.relatedType === "Project") {
    const target = item.relatedSlug || item.relatedId;
    return target ? `/works/${target}` : "/works";
  }
  if (item.relatedType === "Activity") {
    return item.relatedId ? `/activities/${item.relatedId}` : "/activities";
  }
  if (item.type === "ROLE_CHANGE") return null;
  if (item.relatedType === "User") return isAdmin ? "/admin/users" : "/profile";
  if (item.relatedType === "JamTeam" && item.relatedId) {
    const parts = item.relatedId.split(":");
    if (parts.length === 2) return `/activities/${parts[0]}/game-jam/teams/${parts[1]}`;
  }
  if (item.relatedType === "HistoryEvent") return "/history";
  return null;
}

interface NotificationBellProps {
  isAdmin?: boolean;
  /** 同一页面可能有两个铃铛（Navbar + 后台侧栏），id 需唯一 */
  id?: string;
  /** sidebar 模式把面板 Portal 到 body 并 fixed 定位，避免被侧栏 overflow / transform 裁剪 */
  variant?: "navbar" | "sidebar";
}

export default function NotificationBell({
  isAdmin = false,
  id = "notif-bell",
  variant = "navbar",
}: NotificationBellProps) {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<NotifBucket>("review");
  const [unread, setUnread] = useState<UnreadBuckets>(EMPTY_UNREAD);
  const tabRef = useRef(tab);
  const requestSeq = useRef(0);
  tabRef.current = tab;
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelStyle, setPanelStyle] = useState<CSSProperties>({});

  const fetchUnreadCount = useCallback(async (force = false) => {
    const now = Date.now();
    if (!force && _cachedUnread && now - _lastFetched < CACHE_TTL) {
      applyUnread(_cachedUnread, isAdmin, setUnread);
      return;
    }
    _lastFetched = now;
    try {
      const res = await fetch("/api/notifications/unread-count");
      if (res.ok) {
        const json = await res.json();
        const data = json.data || {};
        _cachedUnread = data;
        applyUnread(data, isAdmin, setUnread);
      }
    } catch { /* ignore */ }
  }, [isAdmin]);

  const fetchItems = useCallback(async () => {
    const seq = ++requestSeq.current;
    const requested = isAdmin ? tab : null;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: "1", unreadOnly: "false" });
      if (requested) qs.set("bucket", requested);
      const res = await fetch(`/api/notifications?${qs}`);
      if (seq !== requestSeq.current) return;
      if (res.ok) {
        const json = await res.json();
        setItems(json.data?.items ?? []);
        const u = json.data?.unread;
        if (u) {
          setUnread({
            count: u.count ?? 0,
            review: isAdmin ? (u.review ?? 0) : 0,
            activity: u.activity ?? 0,
            bug: isAdmin ? (u.bug ?? 0) : 0,
          });
        } else {
          setUnread((prev) => ({ ...prev, count: json.data?.unreadCount ?? prev.count }));
        }
      }
    } catch {
      // 网络抖动/离线时保留上一批数据，不要把 unhandled rejection 抛给浏览器
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [isAdmin, tab]);

  useEffect(() => { fetchUnreadCount(); }, [fetchUnreadCount]);

  useEffect(() => {
    const timer = setInterval(() => fetchUnreadCount(true), 60_000);
    return () => clearInterval(timer);
  }, [fetchUnreadCount]);

  useEffect(() => {
    if (open) fetchItems();
  }, [open, fetchItems]);

  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // sidebar 模式：面板 Portal 到 body，按按钮位置 fixed 定位，避免被侧栏 overflow / transform 裁剪
  useEffect(() => {
    if (!open || variant !== "sidebar" || !buttonRef.current) return;
    function place() {
      const rect = buttonRef.current!.getBoundingClientRect();
      const width = isAdmin ? 416 : 320;
      const maxLeft = Math.max(8, window.innerWidth - width - 8);
      setPanelStyle({
        left: Math.min(rect.right + 8, maxLeft),
        top: Math.max(8, Math.min(rect.top, window.innerHeight - 428)),
      });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, variant, isAdmin]);

  useEffect(() => {
    if (open || unread.count === 0) return;
    const bucket = tabRef.current;
    fetch("/api/notifications/read", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(isAdmin ? { bucket } : {}),
    }).catch(() => {});
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread((prev) => {
      if (!isAdmin) return EMPTY_UNREAD;
      const cleared = bucket === "review" ? prev.review : bucket === "bug" ? prev.bug : prev.activity;
      return {
        ...prev,
        [bucket]: 0,
        count: Math.max(0, prev.count - cleared),
      };
    });
  }, [open]);

  const markOneRead = useCallback(async (item: NotificationItem) => {
    if (item.read) return;
    try {
      await fetch("/api/notifications/read", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
    } catch {
      // 网络失败也照常乐观更新，不抛未捕获 Promise
    }
    setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    setUnread((prev) => {
      const b = isAdmin ? bucketOf(item.type) : "activity";
      return {
        count: Math.max(0, prev.count - 1),
        review: b === "review" ? Math.max(0, prev.review - 1) : prev.review,
        activity: b === "activity" ? Math.max(0, prev.activity - 1) : prev.activity,
        bug: b === "bug" ? Math.max(0, prev.bug - 1) : prev.bug,
      };
    });
  }, [isAdmin]);

  const handleClick = useCallback(async (item: NotificationItem) => {
    await markOneRead(item);
    if (item.type === "ERROR_REPORT" || item.type === "CSP_VIOLATION") {
      setExpandedId((id) => (id === item.id ? null : item.id));
      return;
    }
    const href = destination(item, isAdmin);
    setOpen(false);
    if (href) window.location.href = href;
  }, [isAdmin, markOneRead]);

  const markAllRead = useCallback(async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await fetch("/api/notifications/read", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isAdmin ? { bucket: tab } : {}),
      });
    } catch {
      // 网络失败也照常乐观更新
    }
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread((prev) => {
      if (!isAdmin) return EMPTY_UNREAD;
      const cleared = tab === "review" ? prev.review : tab === "bug" ? prev.bug : prev.activity;
      return { ...prev, [tab]: 0, count: Math.max(0, prev.count - cleared) };
    });
  }, [isAdmin, tab]);

  async function deleteOne(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    e.preventDefault();
    const deleted = items.find((n) => n.id === id);
    try {
      await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [id] }),
      });
    } catch {
      // 网络失败也照常乐观更新
    }
    setItems((prev) => prev.filter((n) => n.id !== id));
    if (deleted && !deleted.read) {
      setUnread((prev) => ({ ...prev, count: Math.max(0, prev.count - 1) }));
    }
  }

  async function deleteAll(e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await fetch("/api/notifications", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isAdmin ? { bucket: tab } : {}),
      });
    } catch {
      // 网络失败也照常乐观更新
    }
    setItems([]);
    setUnread((prev) => {
      if (!isAdmin) return EMPTY_UNREAD;
      const cleared = items.filter((n) => !n.read).length;
      return { ...prev, [tab]: 0, count: Math.max(0, prev.count - cleared) };
    });
  }

  const tabLabel: Record<NotifBucket, string> = {
    review: t(lang, "notification.tab.review"),
    activity: t(lang, "notification.tab.activity"),
    bug: t(lang, "notification.tab.bug"),
  };
  const tabs = notificationTabs(isAdmin).map((id) => ({
    id,
    label: tabLabel[id],
    count: id === "review" ? unread.review : id === "bug" ? unread.bug : unread.activity,
  }));

  const list = (
    <>
      {loading ? (
        <div className="p-6 text-center text-xs text-brand-text-muted">{t(lang, "common.loading")}</div>
      ) : items.length === 0 ? (
        <div className="p-6 text-center text-xs text-brand-text-muted">{t(lang, "notification.empty")}</div>
      ) : (
        <div>
          {items.map((n) => {
            const expanded = expandedId === n.id;
            const errorHref = n.type === "ERROR_REPORT"
              ? destination(n, true)
              : null;
            return (
              <div
                key={n.id}
                className={`relative w-full group ${n.read ? "" : "bg-[#F0F8FF] dark:bg-[#1a2a3a]"} border-[#f0f0f0] dark:border-[#2a3045]`}
              >
                <button
                  onClick={() => handleClick(n)}
                  className="w-full text-left px-4 py-3 pr-8 border-b transition-colors hover:bg-[#F0F5F9] dark:hover:bg-[#1e2840] border-[#f0f0f0] dark:border-[#2a3045]"
                >
                  <div className="flex items-start gap-2">
                    <span className="text-sm shrink-0 mt-0.5">{getIcon(n.type)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-1.5">
                        <ExpandableText grow className={`text-sm font-medium leading-5 ${n.read ? "" : "text-[#25547A] dark:text-[#7ab8e0]"}`}>
                          {n.title}
                        </ExpandableText>
                        {n.outcome && (
                          <span
                            className="inline-flex items-center gap-1 shrink-0 mt-px"
                            title={[
                              n.outcome.result === "approved" ? "已通过" : n.outcome.result === "rejected" ? "已拒绝" : "已标记非成员",
                              n.outcome.handler?.name,
                            ].filter(Boolean).join(" · ")}
                          >
                            {n.outcome.handler && (
                              <UserAvatar
                                src={n.outcome.handler.image}
                                name={n.outcome.handler.name}
                                size={16}
                              />
                            )}
                            <span className="text-sm leading-none">{n.outcome.emoji}</span>
                          </span>
                        )}
                      </div>
                      <ExpandableText className={`text-xs mt-0.5 leading-5 text-brand-text-secondary ${expanded ? "whitespace-pre-wrap" : ""}`}>
                        {n.content}
                      </ExpandableText>
                      {expanded && errorHref && (
                        <a
                          href={errorHref}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-block mt-1.5 text-xs text-brand-blue hover:underline"
                        >
                          {t(lang, "notification.openError")}
                        </a>
                      )}
                      <div className="text-xs mt-1 text-brand-text-muted">{formatTime(n.createdAt, lang)}</div>
                    </div>
                    {!n.read && (
                      <span className="w-2 h-2 rounded-full shrink-0 mt-1.5 bg-brand-blue" />
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={(e) => deleteOne(e, n.id)}
                  className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-50 dark:hover:bg-red-950 text-brand-text-muted"
                  title={t(lang, "notification.deleteOne")}
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );

  const panelContent = isAdmin ? (
    <div className="flex max-h-[420px]">
      <aside className="w-[4.25rem] shrink-0 border-r border-brand-border-subtle py-2 flex flex-col gap-0.5">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => {
              if (tb.id === tab) return;
              requestSeq.current += 1;
              setTab(tb.id);
              setItems([]);
              setLoading(true);
              setExpandedId(null);
            }}
            className={`mx-1 px-1.5 py-2 rounded-lg text-xs leading-tight text-center transition-colors ${
              tab === tb.id
                ? "bg-[#E8F4FD] text-brand-blue font-medium"
                : "text-brand-text-secondary hover:bg-brand-surface"
            }`}
          >
            <span className="block">{tb.label}</span>
            {tb.count > 0 && (
              <span className="mt-0.5 inline-flex min-w-[1.1rem] h-4 px-1 items-center justify-center rounded-full text-[10px] text-white bg-brand-orange">
                {tb.count > 99 ? "99+" : tb.count}
              </span>
            )}
          </button>
        ))}
      </aside>
      <div className="min-w-0 flex-1 flex flex-col max-h-[420px]">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-brand-border-subtle shrink-0">
          <span className="font-semibold text-sm text-brand-navy">{tabLabel[tab]}</span>
          <div className="flex items-center gap-2">
            {unread.count > 0 && (
              <button onClick={markAllRead} className="text-xs hover:underline text-brand-blue">
                {t(lang, "notification.markAllRead")}
              </button>
            )}
            {items.length > 0 && (
              <button onClick={deleteAll} className="text-xs hover:underline text-[var(--ui-text-red)]">
                {t(lang, "notification.deleteAll")}
              </button>
            )}
          </div>
        </div>
        <div className="overflow-y-auto flex-1">{list}</div>
      </div>
    </div>
  ) : (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-brand-border-subtle">
        <span className="font-semibold text-sm text-brand-navy">{t(lang, "notification.title")}</span>
        <div className="flex items-center gap-2">
          {unread.count > 0 && (
            <button onClick={markAllRead} className="text-xs hover:underline text-brand-blue">
              {t(lang, "notification.markAllRead")}
            </button>
          )}
          {items.length > 0 && (
            <button onClick={deleteAll} className="text-xs hover:underline text-[var(--ui-text-red)]">
              {t(lang, "notification.deleteAll")}
            </button>
          )}
        </div>
      </div>
      <div className="max-h-[360px] overflow-y-auto">{list}</div>
    </>
  );

  const panel = (
    <div
      ref={panelRef}
      className={`${variant === "sidebar" ? "fixed z-[70]" : "absolute right-0 top-full mt-2 z-50"} ${
        isAdmin ? "w-[min(26rem,calc(100vw-1rem))]" : "w-80"
      } max-h-[420px] rounded-xl border bg-card shadow-xl border-brand-border-subtle overflow-hidden`}
      style={variant === "sidebar" ? panelStyle : undefined}
    >
      {panelContent}
    </div>
  );

  return (
    <div id={id} ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-lg hover:bg-white/10 transition-colors text-white/80 hover:text-white"
        title={t(lang, "notification.title")}
      >
        <span className="relative block w-5 h-5" aria-hidden>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`absolute inset-0 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              open ? "opacity-0 -translate-y-0.5 scale-75 rotate-12" : "opacity-100 translate-y-0 scale-100 rotate-0"
            }`}
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path
              d="M13.73 21a2 2 0 0 1-3.46 0"
              className={`transition-opacity duration-150 ${open ? "opacity-0" : "opacity-100"}`}
            />
          </svg>
          <span
            className={`absolute left-[3px] top-[9px] h-[2px] w-[14px] rounded-full bg-current transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
              open ? "rotate-45 opacity-100" : "rotate-0 opacity-0"
            }`}
          />
          <span
            className={`absolute left-[3px] top-[9px] h-[2px] w-[14px] rounded-full bg-current transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center ${
              open ? "-rotate-45 opacity-100" : "rotate-0 opacity-0"
            }`}
          />
        </span>
        {unread.count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center text-[10px] font-bold text-white rounded-full px-1 bg-brand-orange">
            {unread.count > 99 ? "99+" : unread.count}
          </span>
        )}
      </button>

      {open && (variant === "sidebar" ? createPortal(panel, document.body) : panel)}
    </div>
  );
}
