"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { updateMemberCapPosition } from "@/app/admin/members/actions";
import CapPositionEditor, { type CapPosition } from "@/components/profile/CapPositionEditor";

interface Props {
  memberId: string;
  displayName: string;
  avatarSrc: string | null;
  initialX: number | null;
  initialY: number | null;
}

/** 管理后台里为单个已毕业成员调整博士帽贴纸的位置 */
export default function CapPositionAdjustButton({
  memberId,
  displayName,
  avatarSrc,
  initialX,
  initialY,
}: Props) {
  const router = useRouter();
  const [position, setPosition] = useState<CapPosition>({
    x: initialX ?? 0,
    y: initialY ?? 0,
  });

  return (
    <CapPositionEditor
      avatarSrc={avatarSrc}
      displayName={displayName}
      value={position}
      confirmLabel="保存"
      trigger={(open) => (
        <button
          type="button"
          onClick={open}
          className="text-xs hover:underline cursor-pointer text-brand-blue"
        >
          调帽子
        </button>
      )}
      onConfirm={async (next) => {
        await updateMemberCapPosition(memberId, next.x, next.y);
        setPosition(next);
        router.refresh();
      }}
    />
  );
}
