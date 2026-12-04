import { notFound } from "next/navigation";
import StageStepperPlayground from "./StageStepperPlayground";

export const metadata = {
  title: "作品进度步进条预览",
  robots: { index: false, follow: false },
};

export default function StageStepperPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="min-h-screen bg-brand-surface-page px-4 py-10">
      <StageStepperPlayground />
    </main>
  );
}
