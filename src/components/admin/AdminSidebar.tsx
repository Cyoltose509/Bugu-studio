"use client";

import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "@/components/ui/SiteImage";
import NotificationBell from "@/components/layout/NotificationBell";
import BarChart from "@/components/icons/fluent/bar-chart";
import VideoGame from "@/components/icons/fluent/video-game";
import BustsInSilhouette from "@/components/icons/fluent/busts-in-silhouette";
import Key from "@/components/icons/fluent/key";
import AdmissionTickets from "@/components/icons/fluent/admission-tickets";
import CircusTent from "@/components/icons/fluent/circus-tent";
import SpiralCalendar from "@/components/icons/fluent/spiral-calendar";
import LadyBeetle from "@/components/icons/fluent/lady-beetle";
import FileCabinet from "@/components/icons/fluent/file-cabinet";
import House from "@/components/icons/fluent/house";
import { usePathname } from "next/navigation";

const navItems = [
  { href: "/admin", label: "仪表盘", Icon: BarChart },
  { href: "/admin/projects", label: "作品管理", Icon: VideoGame },
  { href: "/admin/members", label: "成员管理", Icon: BustsInSilhouette },
  { href: "/admin/users", label: "用户管理", Icon: Key },
  { href: "/admin/invites", label: "邀请码", Icon: AdmissionTickets },
  { href: "/admin/activities", label: "活动管理", Icon: CircusTent },
  { href: "/admin/history-events", label: "历史事件", Icon: SpiralCalendar },
  { href: "/admin/errors", label: "前端错误", Icon: LadyBeetle },
  { href: "/admin/monitoring", label: "系统管理", Icon: FileCabinet },
];

function SidebarNav({ pathname }: { pathname: string }) {
  return (
    <nav className="flex-1 min-h-0 p-3 space-y-1 overflow-y-auto">
      {navItems.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
            pathname === item.href
              ? "bg-white/15 text-white"
              : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          <item.Icon size={16} />
          <span>{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function SidebarContent({ userEmail, pathname, bellId }: { userEmail: string; pathname: string; bellId: string }) {
  return (
    <>
      <div className="p-4 shrink-0 border-b border-white/10 flex items-center justify-between gap-2">
        <Link href="/admin" className="flex items-center gap-2 min-w-0">
          <Image src="/images/logo.png" alt="" width={28} height={28} className="rounded" />
          <span className="font-bold truncate">管理后台</span>
        </Link>
        <NotificationBell isAdmin variant="sidebar" id={bellId} />
      </div>
      <SidebarNav pathname={pathname} />
      {/* 「返回前台」是跳出后台的动作，不参与导航高亮，单独贴底放在账号信息上方 */}
      <div className="px-3 py-2 shrink-0 border-t border-white/10">
        <Link
          href="/"
          className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-white/70 hover:bg-white/10 hover:text-white transition-colors"
        >
          <House size={16} />
          <span>返回前台</span>
        </Link>
      </div>
      <div className="p-4 shrink-0 border-t border-white/10">
        <div className="text-xs text-white/50">当前登录</div>
        <div className="text-sm text-white/80 truncate">{userEmail}</div>
      </div>
    </>
  );
}

export default function AdminSidebar({ userEmail }: { userEmail: string }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  // 客户端挂载后才 Portal，避免 SSR 报错
  useEffect(() => { setMounted(true); }, []);

  // 切换页面时自动关闭侧栏
  useEffect(() => { setOpen(false); }, [pathname]);

  // ESC 关闭
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
  }, []);
  useEffect(() => {
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);

  const close = () => setOpen(false);

  return (
    <>
      {/* 
        移动端：汉堡按钮 + 遮罩层 + 侧边栏 → Portal 到 body
        绕过根布局 <div className="relative z-[1]"> 创建的层叠上下文，
        确保这些元素位于 Navbar (z-50) 之上
      */}
      {mounted &&
        createPortal(
          <>
            {/* 汉堡按钮 */}
            <button
              className="lg:hidden fixed top-3 left-3 z-[60] w-10 h-10 flex items-center justify-center rounded-lg shadow-md text-white bg-brand-navy"
              onClick={() => setOpen(!open)}
              aria-label="菜单"
            >
              {open ? "✕" : "☰"}
            </button>

            {/* 遮罩层 */}
            {open && (
              <div
                className="lg:hidden fixed inset-0 z-[45] bg-black/50"
                onClick={close}
              />
            )}

            {/* 移动端侧边栏 */}
            <aside
              className={`lg:hidden fixed inset-y-0 left-0 z-[50] w-56 text-white flex flex-col bg-brand-navy dark:bg-[#0f1923] border-r border-white/[0.08] shadow-2xl transition-transform duration-200 ${
                open ? "translate-x-0" : "-translate-x-full"
              }`}
            >
              <SidebarContent userEmail={userEmail} pathname={pathname} bellId="notif-bell-admin-mobile" />
            </aside>
          </>,
          document.body
        )}

      {/* 桌面端侧边栏 — 固定整屏高度，内部导航区单独滚动，底部「当前登录」始终可见 */}
      <aside className="hidden lg:flex w-56 shrink-0 h-full text-white bg-brand-navy flex-col">
        <SidebarContent userEmail={userEmail} pathname={pathname} bellId="notif-bell-admin-desktop" />
      </aside>

      {/* 移动端左侧占位 */}
      <div className="lg:hidden w-0 shrink-0" />
    </>
  );
}
