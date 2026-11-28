/**
 * 「活动推荐」的排序与过期判定。
 *
 * 规则：有效条目按开始时间由近及远在前，过期条目整条保留（不撤下），
 * 按结束时间倒序跟在后面——过期的排在末尾并变灰，用来把栏目填满。
 */

type RecoLike = {
  timePending?: boolean | null;
  startTime?: Date | string | null;
  endTime?: Date | string | null;
};

export function isActivityExpired(a: RecoLike, nowMs: number): boolean {
  if (a.timePending) return false;
  const end = a.endTime
    ? new Date(a.endTime).getTime()
    : a.startTime
      ? new Date(a.startTime).getTime()
      : 0;
  return end > 0 && end < nowMs;
}

export function orderRecoByTime<T extends RecoLike>(list: T[], nowMs: number): T[] {
  const active: T[] = [];
  const past: T[] = [];
  for (const a of list) (isActivityExpired(a, nowMs) ? past : active).push(a);
  past.sort((x, y) => {
    const ax = new Date(x.endTime ?? x.startTime ?? 0).getTime();
    const ay = new Date(y.endTime ?? y.startTime ?? 0).getTime();
    return ay - ax;
  });
  return [...active, ...past];
}
