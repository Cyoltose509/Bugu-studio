import type { Metadata } from "next";
import { getLang } from "@/lib/i18n/getLang";
import { t } from "@/lib/i18n/dict";
import DrawBoard from "@/components/draw/DrawBoard";

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  return {
    title: t(lang, "page.draw.title"),
    description: t(lang, "page.draw.description"),
  };
}

export default function DrawPage() {
  return <DrawBoard standalone />;
}