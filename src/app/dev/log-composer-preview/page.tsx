import { notFound } from "next/navigation";
import ProjectLogActions from "@/components/projects/ProjectLogActions";

export const metadata = {
  title: "更新日志编辑器预览",
  robots: { index: false, follow: false },
};

export default function LogComposerPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="min-h-screen bg-brand-surface-page px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <p className="mb-4 text-sm text-brand-text-muted">
          只为看一眼编辑器长相，提交走真实的 /api/projects/[id]/logs，这里没有项目 id 就别点了。
        </p>
        <ProjectLogActions mode="create" projectId="preview" />
      </div>
    </main>
  );
}
