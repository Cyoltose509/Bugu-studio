"use client";

import { useState, useEffect, useCallback } from "react";

interface Props {
  projectId: string;
  initialCount: number;
  initialLiked?: boolean;
  /**
   * 由服务端按当前会话算好：登录且非 GUEST 才能点赞。
   * 不给默认值（false）时按钮呈只读态，与未登录一致。
   * 这里刻意不调 useSession()：本组件在详情页是服务端直出的一部分，
   * 一旦 SessionProvider 上下文缺失（SSR 重渲染 / dev 热更新），
   * useSession 会直接抛错把整页拖垮，而它需要的只是「能不能点」这一个布尔值。
   */
  canLike?: boolean;
}

export default function ProjectLikeButton({
  projectId,
  initialCount,
  initialLiked,
  canLike = false,
}: Props) {
  const [count, setCount] = useState(initialCount);
  const [liked, setLiked] = useState(initialLiked ?? false);
  const [animating, setAnimating] = useState(false);
  const [allowed, setAllowed] = useState(canLike);
  const [loading, setLoading] = useState(false);

  // 服务端没算 initialLiked 时（老调用方），再向接口要一次真实状态
  useEffect(() => {
    if (initialLiked !== undefined) return;

    fetch(`/api/projects/${projectId}/like`, { method: "GET" })
      .then((r) => r.json())
      .then((d: any) => {
        const body = d.data ?? d;
        setCount(body.likeCount ?? initialCount);
        setLiked(body.liked ?? false);
        setAllowed((prev) => body.canLike ?? prev);
      })
      .catch(() => {});
  }, [projectId, initialCount, initialLiked]);

  const toggle = useCallback(async () => {
    if (!allowed || loading) return;

    setLoading(true);
    setAnimating(true);
    setTimeout(() => setAnimating(false), 300);

    try {
      const res = await fetch(`/api/projects/${projectId}/like`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = await res.json();
      const body = json.data ?? json;

      if (res.ok) {
        setLiked(body.liked);
        setCount(body.likeCount);
      }
      // 失败时不改变状态
    } catch {
      // 网络错误：保持当前状态
    } finally {
      setLoading(false);
    }
  }, [allowed, loading, projectId]);

  const isDisabled = !allowed || loading;

  return (
    <button
      onClick={toggle}
      disabled={isDisabled}
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all select-none border-2 ${
        isDisabled ? "opacity-50 cursor-not-allowed" : "hover:shadow-sm hover:brightness-95 active:brightness-90"
      } ${liked ? "bg-brand-orange/10 border-brand-orange text-brand-orange" : "bg-brand-surface-page border-brand-border-subtle text-brand-text-body"} ${animating ? "scale-[1.15]" : "scale-100"}`}
      title={loading ? (liked ? "取消点赞中…" : "点赞中…") : !allowed ? "登录后方可点赞" : liked ? "取消点赞" : "点赞"}
      type="button"
    >
      {loading ? (
        <svg width="16" height="16" viewBox="0 0 24 24" className="animate-spin" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
      ) : (
        <svg
          width="16" height="16" viewBox="0 0 24 24"
          fill={liked ? "#E38043" : "none"}
          stroke={liked ? "#E38043" : "currentColor"}
          strokeWidth="2"
          className={`transition-transform ${animating ? "scale-[1.3]" : "scale-100"}`}
        >
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
      )}
      <span className="font-medium">
        {loading ? (liked ? "取消中…" : "点赞中…") : count}
      </span>
    </button>
  );
}
