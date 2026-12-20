"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import MeetingTalksEditor, {
  type TalkDraft,
} from "@/components/activities/meeting/MeetingTalksEditor";
import AgendaTimeline, {
  type AgendaTimelineItem,
} from "@/components/activities/meeting/AgendaTimeline";
import { AgendaTypeTag, agendaTypeLabel } from "@/components/activities/meeting/AgendaRow";
import { promoteProposalToAgenda } from "@/app/admin/activities/actions";
import { useLang } from "@/lib/i18n/LangProvider";
import PlusIcon from "@/components/ui/PlusIcon";

export type UnlistedProposal = {
  id: string;
  title: string;
  speaker: string;
  proposalType: "SHARE" | "SHOWCASE";
};

function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 20h9"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PromoteButton({ proposalId }: { proposalId: string }) {
  const { t } = useLang();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  return (
    <span className="shrink-0 inline-flex items-center gap-2">
      {error ? <span className="text-[11px] text-red-600">{error}</span> : null}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError("");
          startTransition(async () => {
            const result = await promoteProposalToAgenda(proposalId);
            if (result && "error" in result && result.error) {
              setError(result.error);
              return;
            }
            router.refresh();
          });
        }}
        className="text-xs px-2.5 py-1 rounded-lg text-white bg-brand-blue disabled:opacity-60"
      >
        {pending ? t("common.processing") : t("meeting.promoteToAgenda")}
      </button>
    </span>
  );
}

export default function AgendaManagePanel({
  activityId,
  initialTalks,
  unlistedProposals = [],
  isAdmin = false,
  canAddAgenda = false,
  addLabel,
  addMode = "panel",
  addPanel,
  timelineItems,
  title,
}: {
  activityId: string;
  initialTalks: TalkDraft[];
  unlistedProposals?: UnlistedProposal[];
  isAdmin?: boolean;
  /** 报名/新增窗口开启时，所有角色都能看到 ＋ */
  canAddAgenda?: boolean;
  addLabel?: string;
  /**
   * "form"：点 ＋ 先弹下拉选 分享/展示，选完在议程序列尾部追加填写卡；
   * "panel"：点 ＋ 直接展开 addPanel（登录引导 / 已提交状态卡）。
   */
  addMode?: "form" | "panel";
  addPanel?: ReactNode;
  /** 议程时间轴数据；缺省且无草稿时不渲染时间轴 */
  timelineItems?: AgendaTimelineItem[];
  title: string;
}) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const plusBtnRef = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState<"SHARE" | "SHOWCASE" | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);
  const editorKey = initialTalks.map((tk) => tk.id || "").join(",");
  const manageLabel = open ? t("activityDetail.exitManage") : t("activityDetail.enterManage");
  const plusLabel = addLabel ?? t("meeting.addAgenda");

  // 保存成功的 banner：自动消失，也可手动关掉
  useEffect(() => {
    if (!savedBanner) return;
    const timer = window.setTimeout(() => setSavedBanner(false), 4000);
    return () => window.clearTimeout(timer);
  }, [savedBanner]);

  // 下拉菜单点外部关闭
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target instanceof Element)) return;
      if (!e.target.closest("[data-add-menu]")) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menuOpen]);

  // 菜单打开期间：页面/侧栏滚动或窗口尺寸变化即关闭，避免与按钮错位
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menuOpen]);

  /**
   * 打开类型下拉。
   * 注意：侧栏 aside 有 overflow-y-auto，且页面容器带 animate-fade-in（transform）——
   * absolute 会被侧栏裁切并撑出滚动条，fixed 也会被祖先 transform 陷阱困住。
   * 故菜单经 portal 挂到 document.body + fixed 定位，彻底脱离任何祖先裁剪；
   * 坐标取自按钮位置；空间不足时向上展开。
   */
  function toggleMenu() {
    setAddOpen(false);
    if (!menuOpen && plusBtnRef.current) {
      const r = plusBtnRef.current.getBoundingClientRect();
      const right = Math.max(8, window.innerWidth - r.right);
      const EST_MENU_H = 120; // 两个选项 + 内边距的估计高度
      if (r.bottom + 6 + EST_MENU_H > window.innerHeight) {
        setMenuPos({ bottom: window.innerHeight - r.top + 6, right });
      } else {
        setMenuPos({ top: r.bottom + 6, right });
      }
    }
    setMenuOpen((v) => !v);
  }

  function chooseDraftType(type: "SHARE" | "SHOWCASE") {
    setDraft(type);
    setMenuOpen(false);
  }

  const showTimeline = Boolean(timelineItems?.length || draft);

  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-brand-navy">{title}</h2>
        <span className="relative flex shrink-0 items-center gap-2" data-add-menu>
          {canAddAgenda && (
            <button
              ref={plusBtnRef}
              type="button"
              onClick={toggleMenu}
              title={plusLabel}
              aria-label={plusLabel}
              aria-expanded={menuOpen}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors ${
                menuOpen || draft ? "bg-brand-orange" : "bg-brand-blue hover:bg-brand-blue/90"
              }`}
            >
              <PlusIcon size={18} />
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                // 再次进入编辑态时把上一次的「已保存」提示收掉
                setSavedBanner(false);
                setOpen((v) => !v);
              }}
              title={manageLabel}
              aria-label={manageLabel}
              aria-pressed={open}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg text-white transition-colors ${
                open ? "bg-brand-orange" : "bg-brand-navy hover:bg-brand-navy/90"
              }`}
            >
              <PencilIcon />
            </button>
          )}

          {menuOpen && canAddAgenda && addMode === "form" && menuPos
            ? createPortal(
                <div
                  role="menu"
                  aria-label={plusLabel}
                  data-add-menu
                  style={{ top: menuPos.top, bottom: menuPos.bottom, right: menuPos.right }}
                  className="fixed z-50 w-28 rounded-xl border border-brand-border-subtle bg-card p-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => chooseDraftType("SHARE")}
                    className="flex w-full items-center rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-brand-surface"
                  >
                    <AgendaTypeTag type="SHARE" label={t("activityDetail.proposalShare")} />
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => chooseDraftType("SHOWCASE")}
                    className="flex w-full items-center rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-brand-surface"
                  >
                    <AgendaTypeTag type="SHOWCASE" label={t("activityDetail.proposalShowcase")} />
                  </button>
                </div>,
                document.body,
              )
            : null}
        </span>
      </div>
      {savedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="mb-3 flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3.5 py-2.5 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
            className="shrink-0"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span className="min-w-0 flex-1">{t("meetingTalks.saved")}</span>
          <button
            type="button"
            onClick={() => setSavedBanner(false)}
            aria-label={t("draw.close")}
            className="shrink-0 rounded-lg p-1 text-xs text-emerald-700/70 transition-colors hover:bg-emerald-500/10 dark:text-emerald-300/70"
          >
            ✕
          </button>
        </div>
      )}
      {open && isAdmin && (
        <div className="mb-3 space-y-3">
          {unlistedProposals.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-brand-text-secondary">
                {t("meeting.promotePending")}
              </p>
              <ul className="rounded-xl border border-brand-border-subtle bg-card divide-y divide-brand-border-subtle">
                {unlistedProposals.map((p) => (
                  <li key={p.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <AgendaTypeTag
                      type={p.proposalType}
                      label={agendaTypeLabel(
                        p.proposalType,
                        t("activityDetail.proposalShare"),
                        t("activityDetail.proposalShowcase"),
                      )}
                    />
                    <span className="min-w-0 flex-1 text-sm font-medium text-brand-navy truncate">
                      {p.title}
                    </span>
                    <span className="text-xs text-brand-text-muted shrink-0 truncate max-w-[7rem]">
                      {p.speaker}
                    </span>
                    <PromoteButton proposalId={p.id} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <MeetingTalksEditor
            key={editorKey}
            activityId={activityId}
            initialTalks={initialTalks}
            framed={false}
            // 保存成功：直接退出编辑态回到常规议程展示，成功反馈交给下面的 banner。
            // 编辑器里不再留行内「已保存」+ 转圈按钮那种自相矛盾的状态。
            onSaved={() => {
              setOpen(false);
              setSavedBanner(true);
            }}
          />
        </div>
      )}
      {addOpen && canAddAgenda && addMode === "panel" && addPanel ? (
        <div className="mb-3 rounded-xl border border-brand-border-subtle bg-card px-3.5 py-3">
          {addPanel}
        </div>
      ) : null}
      {open ? null : showTimeline ? (
        <AgendaTimeline
          items={timelineItems ?? []}
          activityId={activityId}
          isAdmin={isAdmin}
          draft={draft}
          onDraftDone={() => setDraft(null)}
        />
      ) : null}
    </section>
  );
}
