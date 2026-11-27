/**
 * Supabase / PostgreSQL 数据库综合管理页面
 * 整合：数据库统计、表空间占用、审计日志、备份管理、野表检测
 */

import {prisma} from "@/lib/db/prisma";
import type {ReactNode} from "react";
import FloppyDisk from "@/components/icons/fluent/floppy-disk";
import FluentLink from "@/components/icons/fluent/link";
import BarChart from "@/components/icons/fluent/bar-chart";
import Memo from "@/components/icons/fluent/memo";
import FileFolder from "@/components/icons/fluent/file-folder";
import PackageEmoji from "@/components/icons/fluent/package";
import FileCabinet from "@/components/icons/fluent/file-cabinet";
import Envelope from "@/components/icons/fluent/envelope";
import Link from "next/link";
import CollapsibleTableStats from "@/components/admin/CollapsibleTableStats";
import OrphanTablesDetector from "@/components/admin/OrphanTablesDetector";
import AuditLogsSection from "@/components/admin/AuditLogsSection";
import BackupSection from "@/components/admin/BackupSection";

export const dynamic = "force-dynamic";

interface TableStat {
    table: string;
    size: string;
    rows: number;
}

function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export default async function SupabaseMonitorPage() {
    let dbSize = "N/A";
    let dbSizeBytes = 0;
    let tableStats: TableStat[] = [];
    let connections = "N/A";
    let version = "N/A";
    let error: string | null = null;

    try {
        // 5 个独立查询全部并行
        const [sizeResult, sizeBytes, rawStats, connResult, verResult] =
          await Promise.all([
            prisma.$queryRawUnsafe<{ size: string }[]>(
              `SELECT pg_size_pretty(pg_database_size(current_database())) as size`
            ),
            prisma.$queryRawUnsafe<{ size: bigint }[]>(
              `SELECT pg_database_size(current_database()) as size`
            ),
            prisma.$queryRawUnsafe<
              { relname: string; total_size: bigint; n_live_tup: bigint }[]
            >(`
              SELECT relname, pg_total_relation_size(relid) as total_size, n_live_tup
              FROM pg_stat_user_tables
              ORDER BY total_size DESC
            `),
            prisma.$queryRawUnsafe<{ count: bigint }[]>(
              `SELECT count(*) as count FROM pg_stat_activity`
            ),
            prisma.$queryRawUnsafe<{ version: string }[]>(
              `SELECT version()`
            ),
          ]);

        if (sizeResult.length > 0) dbSize = sizeResult[0].size;
        if (sizeBytes.length > 0) dbSizeBytes = Number(sizeBytes[0].size);
        if (connResult.length > 0) connections = String(connResult[0].count);
        if (verResult.length > 0) version = verResult[0].version;

        tableStats = rawStats
            .filter((r) => !r.relname.startsWith("_") && !r.relname.startsWith("pg_"))
            .map((r) => ({
                table: r.relname,
                size: formatBytes(Number(r.total_size)),
                rows: Number(r.n_live_tup),
            }));
    } catch (e: any) {
        error = e.message || "查询失败";
        console.error("[monitor/supabase]", e);
    }

    return (
        <div className="animate-fade-in">
            <div className="flex items-center gap-3 mb-6">
                <Link href="/admin/monitoring" className="text-sm hover:underline text-brand-blue">
                    ← 监控总览
                </Link>
                <h1 className="text-2xl font-bold text-brand-navy">
                    <FileCabinet size={14} /> 数据库管理
                </h1>
                {/* 子页面快捷入口 */}
                <div className="ml-auto flex gap-2">
                    <Link href="/admin/monitoring/r2" className="text-xs px-3 py-1.5 rounded-lg border transition-colors hover:bg-gray-50 border-brand-border-subtle text-brand-text-body">
                        <PackageEmoji size={14} /> R2 存储
                    </Link>
                    <Link href="/admin/monitoring/resend"
                          className="text-xs px-3 py-1.5 rounded-lg border transition-colors hover:bg-gray-50 border-brand-border-subtle text-brand-text-body">
                        <Envelope size={14} /> 邮件监控
                    </Link>
                </div>
            </div>

            {error ? (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">
                    查询失败：{error}
                </div>
            ) : (
                <div className="space-y-8">
                    {/* ============ 第 1 节：概览统计 ============ */}
                    <section>
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
                            <StatCard label="数据库大小" value={dbSize} icon={<FloppyDisk size={20} />} colorClass="text-[#3ECF8E]"/>
                            <StatCard label="当前连接" value={connections} icon={<FluentLink size={20} />} colorClass="text-brand-blue"/>
                            <StatCard label="用户表数" value={String(tableStats.length)} icon={<BarChart size={20} />} colorClass="text-[#E8A040]"/>
                            <StatCard label="总行数" value={String(tableStats.reduce((sum, t) => sum + t.rows, 0))} icon={<Memo size={20} />}
                                      colorClass="text-brand-green"/>
                        </div>
                        <div className="bg-card border rounded-lg p-3 text-xs border-brand-border-subtle text-brand-text-secondary">
                            {version}
                        </div>
                    </section>

                    {/* ============ 第 2 节：表空间占用（折叠展开） ============ */}
                    <section>
                        <h2 className="text-lg font-semibold mb-3 text-brand-navy">
                            <FileFolder size={18} /> 表空间占用
                        </h2>
                        <CollapsibleTableStats tableStats={tableStats} dbSizeBytes={dbSizeBytes}/>
                    </section>

                    {/* ============ 第 3 节：审计日志 ============ */}
                    <section>
                        <AuditLogsSection/>
                    </section>

                    {/* ============ 第 4 节：备份管理 ============ */}
                    <section>
                        <BackupSection/>
                    </section>

                    {/* ============ 第 5 节：野表检测 ============ */}
                    <section>
                        <OrphanTablesDetector/>
                    </section>
                </div>
            )}
        </div>
    );
}

function StatCard({label, value, icon, colorClass}: { label: string; value: string; icon: ReactNode; colorClass: string }) {
    return (
        <div className="bg-card border rounded-xl p-4 shadow-sm border-brand-border-subtle">
            <div className="flex items-center gap-2 mb-2">
                {icon}
                <span className="text-xs text-brand-text-secondary">{label}</span>
            </div>
            <div className={`text-2xl font-bold ${colorClass}`}>{value}</div>
        </div>
    );
}
