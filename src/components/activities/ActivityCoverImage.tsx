"use client";

import { useEffect, useState } from "react";
import Image from "@/components/ui/SiteImage";
import CdnImage from "@/components/ui/CdnImage";
import ActivityCoverEditor from "@/components/activities/ActivityCoverEditor";
import { DEFAULT_ACTIVITY_COVER } from "@/lib/activities/constants";
import type { Lang } from "@/lib/i18n/config";

type Props = {
  activityId: string;
  coverImage?: string | null;
  /** 议程图片候选（正式议程 + 已通过报名的配图） */
  agendaImages?: string[];
  lang: Lang;
  isAdmin: boolean;
  alt: string;
  sizes: string;
  priority?: boolean;
  /** 无封面时回退站内默认封面（详情页主封面）；false 则无封面就不画图（如引擎课头图） */
  useDefaultCover?: boolean;
  /** site：SiteImage（fill + loader）；cdn：原生 img（可传 imgClassName / imgStyle 做背景图） */
  mode?: "site" | "cdn";
  imgClassName?: string;
  imgStyle?: React.CSSProperties;
  triggerClassName?: string;
};

/**
 * 活动详情页封面图（带管理员「更换封面」入口）。
 * 保存成功后先用本地状态切到新封面，不依赖服务端缓存失效的时机；
 * ActivityCoverEditor 同时会 router.refresh() 拉最新数据，父级 prop 变化时再同步回来。
 */
export default function ActivityCoverImage({
  activityId,
  coverImage,
  agendaImages = [],
  lang,
  isAdmin,
  alt,
  sizes,
  priority = false,
  useDefaultCover = false,
  mode = "site",
  imgClassName,
  imgStyle,
  triggerClassName,
}: Props) {
  const [cover, setCover] = useState(coverImage || "");
  useEffect(() => {
    setCover(coverImage || "");
  }, [coverImage]);

  const src = cover || (useDefaultCover ? DEFAULT_ACTIVITY_COVER : "");

  return (
    <>
      {src && mode === "cdn" && (
        <CdnImage src={src} alt={alt} sizes={sizes} className={imgClassName} style={imgStyle} />
      )}
      {src && mode === "site" && (
        <Image
          src={src}
          alt={alt}
          fill
          className={imgClassName ?? "object-cover"}
          sizes={sizes}
          priority={priority}
        />
      )}
      {isAdmin && (
        <ActivityCoverEditor
          activityId={activityId}
          coverImage={coverImage}
          agendaImages={agendaImages}
          lang={lang}
          triggerClassName={triggerClassName}
          onSaved={setCover}
        />
      )}
    </>
  );
}
