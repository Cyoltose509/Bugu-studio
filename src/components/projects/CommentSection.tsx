"use client";

import {useState, useCallback, useEffect, useRef} from "react";
import {useSession} from "next-auth/react";
import UserAvatar from "../ui/UserAvatar";
import {useLang} from "@/lib/i18n/LangProvider";
import {t} from "@/lib/i18n/dict";

interface CommentUser {
    id: string;
    name?: string | null;
    image?: string | null;
}

interface Comment {
    id: string;
    content: string;
    createdAt: string;
    user: CommentUser;
    likeCount: number;
    hasLiked: boolean;
    replies: Comment[];
}

interface Props {
    projectId: string;
    initialComments?: Comment[];
}

function Avatar({user}: { user: CommentUser }) {
    return <UserAvatar src={user.image} name={user.name} size={28} />;
}

function formatTime(iso: string, lang: "cn" | "en") {
    const d = new Date(iso);
    const now = new Date();
    const diff = (now.getTime() - d.getTime()) / 60000;
    if (diff < 1) return t(lang, "comments.justNow");
    if (diff < 60) return t(lang, "comments.minAgo", { n: Math.floor(diff) });
    if (diff < 1440) return t(lang, "comments.hourAgo", { n: Math.floor(diff / 60) });
    return d.toLocaleDateString(lang === "en" ? "en-US" : "zh-CN");
}

function HeartIcon({liked}: { liked: boolean }) {
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
    );
}

function CommentCard({c, depth = 0, session, canOperate, replyingTo, replyContent, submitting, lang, onReplyToggle, onReplyChange, onReplySubmit, onDelete, onLikeToggle}: {
    c: Comment;
    depth?: number;
    session: any;
    canOperate: boolean;
    replyingTo: string | null;
    replyContent: string;
    submitting: boolean;
    lang: "cn" | "en";
    onReplyToggle: (id: string) => void;
    onReplyChange: (value: string) => void;
    onReplySubmit: (parentId: string) => void;
    onDelete: (id: string) => void;
    onLikeToggle: (id: string) => void;
}) {
    const isMine = session?.user?.id === c.user.id;
    // 楼中楼缩进：层级越深步进越小，避免窄屏挤没
    const indent = depth > 0
        ? depth === 1 ? "1.5rem" : depth === 2 ? "1.25rem" : depth === 3 ? "1rem" : "0.75rem"
        : undefined;
    return (
        <div className={`${depth === 0 ? "py-3" : "pl-3 border-l-2 border-[#E8F0F8] dark:border-[#2a3045]"} rounded-lg`}
             style={indent ? {marginLeft: indent} : undefined}
             >
            <div className="flex items-start gap-2.5">
                <Avatar user={c.user}/>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-brand-navy">{c.user.name || t(lang, "comments.anonymous")}</span>
                        <span className="text-xs text-brand-text-muted">{formatTime(c.createdAt, lang)}</span>
                    </div>
                    <p className="text-sm mt-0.5 whitespace-pre-wrap break-words text-brand-text-body">{c.content}</p>
                    <div className="flex items-center gap-3 mt-1.5">
                        <button
                            onClick={() => onLikeToggle(c.id)}
                            disabled={!canOperate}
                            title={!canOperate ? t(lang, "comments.likeRequireLogin") : c.hasLiked ? t(lang, "comments.unlike") : t(lang, "comments.like")}
                            className={`text-xs inline-flex items-center gap-1 transition-colors active:opacity-70 ${!canOperate ? "opacity-50 cursor-not-allowed" : ""} ${c.hasLiked ? "text-brand-orange" : "text-brand-text-muted hover:text-brand-orange"}`}
                        >
                            <HeartIcon liked={c.hasLiked}/>
                            {c.likeCount > 0 ? c.likeCount : null}
                        </button>
                        {canOperate && (
                            <>
                                <button
                                    onClick={() => onReplyToggle(c.id)}
                                    className={`text-xs inline-flex items-center gap-1 hover:underline transition-colors active:opacity-70 ${replyingTo === c.id ? "text-brand-blue" : "text-brand-text-muted"}`}
                                    title={t(lang, "comments.reply")}
                                >
                                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                                    </svg>
                                    {t(lang, "comments.reply")}
                                </button>
                                {isMine && (
                                    <button
                                        onClick={() => onDelete(c.id)}
                                        className="text-xs inline-flex items-center gap-1 hover:underline transition-colors active:opacity-70 text-[#bbb] dark:text-[#6a7888]"
                                        title={t(lang, "comments.delete")}
                                    >
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path
                                                d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6h14"/>
                                        </svg>
                                        {t(lang, "comments.delete")}
                                    </button>
                                )}
                            </>
                        )}
                    </div>
                    {/* 回复表单 */}
                    {replyingTo === c.id && (
                        <div className="mt-2 flex gap-2">
                            <input value={replyContent} onChange={(e) => onReplyChange(e.target.value)}
                                   maxLength={300}
                                   placeholder={t(lang, "comments.replyPlaceholder", { name: c.user.name || t(lang, "comments.someone") })}
                                   className="flex-1 text-xs px-2 py-1.5 rounded border bg-card text-brand-text-body placeholder:text-brand-text-muted focus:outline-none focus:ring-1 focus:ring-[#3388BB] dark:focus:ring-[#5ba8d8] border-brand-border-subtle"/>
                            <button onClick={() => onReplySubmit(c.id)} disabled={!replyContent.trim() || submitting}
                                    className="text-xs px-3 py-1.5 rounded text-white disabled:opacity-40 transition-all active:scale-95 inline-flex items-center gap-1 bg-brand-blue">{submitting ? <><svg className="animate-spin h-3 w-3" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>{t(lang, "comments.sending")}</> : t(lang, "comments.send")}</button>
                            <button onClick={() => onReplyToggle(c.id)}
                                    className="text-xs px-2 py-1.5 rounded hover:text-[#25547A] dark:hover:text-[#8db8d8] transition-colors active:opacity-70 text-brand-text-muted">{t(lang, "common.cancel")}
                            </button>
                        </div>
                    )}
                </div>
            </div>
            {/* 回复列表（楼中楼，任意层级） */}
            {c.replies && c.replies.length > 0 && (
                <div className="mt-2 space-y-2">
                    {c.replies.map((r) => <CommentCard key={r.id} c={r} depth={depth + 1}
                        session={session} canOperate={canOperate}
                        replyingTo={replyingTo} replyContent={replyContent}
                        submitting={submitting} lang={lang}
                        onReplyToggle={onReplyToggle} onReplyChange={onReplyChange}
                        onReplySubmit={onReplySubmit} onDelete={onDelete} onLikeToggle={onLikeToggle}
                    />)}
                </div>
            )}
        </div>
    );
}

export default function CommentSection({projectId, initialComments = []}: Props) {
    const {data: session} = useSession();
    const {lang} = useLang();
    const isLoggedIn = !!session?.user;
    const canOperate = isLoggedIn && session.user.role !== "GUEST";

    const [comments, setComments] = useState<Comment[]>(initialComments);
    const [loading, setLoading] = useState(initialComments.length === 0);
    const [submitting, setSubmitting] = useState(false);
    const [newContent, setNewContent] = useState("");
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const likingIds = useRef<Set<string>>(new Set());

  // 如果已有服务端数据，跳过首次客户端 fetch
  const shouldSkipInitialLoad = useRef(!!(initialComments && initialComments.length > 0));

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await fetch(`/api/projects/${projectId}/comments`);
            const json = await res.json();
            if (json.success) setComments(json.data || []);
        } finally {
            setLoading(false);
        }
    }, [projectId]);

    useEffect(() => {
    // 如果已有初始数据，跳过首次 fetch（避免与 SSR 重复请求）
    if (shouldSkipInitialLoad.current) {
      shouldSkipInitialLoad.current = false;
      return;
    }
    load();
  }, [load]);

    async function submitComment(parentId?: string) {
        const content = parentId ? replyContent.trim() : newContent.trim();
        if (!content || content.length > 300) return;
        setSubmitting(true);
        try {
            const res = await fetch(`/api/projects/${projectId}/comments`, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({content, parentId: parentId || undefined}),
            });
            const json = await res.json();
            if (res.ok && json.success) {
                setNewContent("");
                setReplyContent("");
                setReplyingTo(null);

                // 乐观更新：立即插入新评论到本地状态
                const newComment: Comment = {
                    id: json.data.id,
                    content: json.data.content,
                    createdAt: json.data.createdAt,
                    user: json.data.user,
                    likeCount: 0,
                    hasLiked: false,
                    replies: [],
                };

                if (parentId) {
                    setComments(prev => insertReply(prev, parentId, newComment));
                } else {
                    // 顶层评论：插入到列表顶部
                    setComments(prev => [newComment, ...prev]);
                }

                // 后台刷新确保与服务端一致
                setTimeout(() => load(), 500);
            }
        } finally {
            setSubmitting(false);
        }
    }

    /** 递归插入回复：支持回复任意层级的留言 */
    function insertReply(list: Comment[], parentId: string, node: Comment): Comment[] {
        return list.map(c => {
            if (c.id === parentId) return {...c, replies: [...(c.replies || []), node]};
            return {...c, replies: insertReply(c.replies || [], parentId, node)};
        });
    }

    /** 递归更新树中指定 ID 的评论 */
    function updateCommentById(list: Comment[], id: string, fn: (c: Comment) => Comment): Comment[] {
        return list.map(c => c.id === id ? fn(c) : {...c, replies: updateCommentById(c.replies || [], id, fn)});
    }

    async function toggleLike(commentId: string) {
        if (!canOperate || likingIds.current.has(commentId)) return;
        likingIds.current.add(commentId);

        // 乐观更新
        setComments(prev => updateCommentById(prev, commentId, c => ({
            ...c,
            hasLiked: !c.hasLiked,
            likeCount: c.likeCount + (c.hasLiked ? -1 : 1),
        })));

        try {
            const res = await fetch(`/api/projects/${projectId}/comments`, {
                method: "PATCH",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({commentId, action: "like"}),
            });
            const json = await res.json();
            if (res.ok && json.success) {
                setComments(prev => updateCommentById(prev, commentId, c => ({
                    ...c,
                    hasLiked: json.data.liked,
                    likeCount: json.data.likeCount,
                })));
            } else {
                // 限流 / 无权限 / 服务端失败：重新拉取，回滚乐观更新
                load();
            }
        } catch {
            // 网络错误：以服务端为准
            load();
        } finally {
            likingIds.current.delete(commentId);
        }
    }

    async function deleteComment(commentId: string) {
        if (!confirm(t(lang, "comments.confirmDelete"))) return;

        // 乐观删除：立即从本地状态中移除
        setComments(prev => removeCommentById(prev, commentId));

        const res = await fetch(`/api/projects/${projectId}/comments`, {
            method: "PATCH",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({commentId, action: "delete"}),
        });
        // 后台刷新确保与服务端一致
        if (res.ok) {
            setTimeout(() => load(), 500);
        }
    }

    /** 递归从评论树中移除指定 ID 的评论（含其全部子孙），返回新数组 */
    function removeCommentById(list: Comment[], targetId: string): Comment[] {
        return list
            .filter(c => c.id !== targetId)
            .map(c => ({
                ...c,
                replies: c.replies ? removeCommentById(c.replies, targetId) : [],
            }));
    }

    /** 递归统计留言总数（含各层回复） */
    function countAll(list: Comment[]): number {
        return list.reduce((s, c) => s + 1 + countAll(c.replies || []), 0);
    }

    const handleReplyToggle = useCallback((id: string) => {
        setReplyingTo(prev => prev === id ? null : id);
    }, []);

    const handleReplyChange = useCallback((value: string) => {
        setReplyContent(value);
    }, []);

    const handleReplySubmit = useCallback((parentId: string) => {
        submitComment(parentId);
    }, [replyContent, submitting]);

    const handleDelete = useCallback((id: string) => {
        deleteComment(id);
    }, []);

    const handleLikeToggle = useCallback((id: string) => {
        toggleLike(id);
    }, [canOperate, projectId]);

    return (
        <section className="mt-8">
            <h2 className="text-lg font-semibold mb-4 text-brand-navy">
                {t(lang, "comments.title", { n: countAll(comments) })}
            </h2>

            {/* 发表留言 */}
            {canOperate && (
                <div className="mb-4">
                    <div className="flex gap-2">
            <textarea value={newContent} onChange={(e) => setNewContent(e.target.value)}
                      maxLength={300} rows={2}
                      placeholder={t(lang, "comments.placeholder")}
                      className="flex-1 text-sm px-3 py-2 rounded-lg border resize-none bg-card text-brand-text-body placeholder:text-brand-text-muted focus:outline-none focus:ring-1 focus:ring-[#3388BB] dark:focus:ring-[#5ba8d8] border-brand-border-subtle"/>
                        <button onClick={() => submitComment()} disabled={!newContent.trim() || submitting}
                                className="self-end px-4 py-2 rounded-lg text-sm text-white disabled:opacity-40 transition-all active:scale-95 hover:opacity-90 bg-brand-navy">
                            {submitting ? t(lang, "comments.sendingEllipsis") : t(lang, "comments.post")}
                        </button>
                    </div>
                    <div className="text-right text-xs mt-1 text-brand-text-muted">
                        {newContent.length}/300
                    </div>
                </div>
            )}
            {!isLoggedIn && (
                <p className="text-xs mb-3 text-brand-text-muted">{t(lang, "comments.loginToComment")}</p>
            )}

            {/* 留言列表 */}
            {loading ? (
                <p className="text-xs text-brand-text-muted">{t(lang, "common.loading")}</p>
            ) : comments.length === 0 ? (
                <p className="text-xs text-brand-text-muted">{t(lang, "comments.empty")}</p>
            ) : (
                <div className="space-y-1 divide-y divide-[#F0F0F0] dark:divide-[#2a3045]">
                    {comments.map((c) => (
                        <div key={c.id} className="first:pt-0 pt-3">
                            <CommentCard
                                c={c}
                                session={session}
                                canOperate={canOperate}
                                replyingTo={replyingTo}
                                replyContent={replyContent}
                                submitting={submitting}
                                lang={lang}
                                onReplyToggle={handleReplyToggle}
                                onReplyChange={handleReplyChange}
                                onReplySubmit={handleReplySubmit}
                                onDelete={handleDelete}
                                onLikeToggle={handleLikeToggle}
                            />
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
