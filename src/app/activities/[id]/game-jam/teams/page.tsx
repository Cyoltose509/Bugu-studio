import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db/prisma";
import Link from "next/link";
import UserAvatar from "@/components/ui/UserAvatar";
import { resolveActivityId } from "@/lib/activities/resolve";
import { JAM_ADMIN_ENTRY_TOPIC } from "@/lib/activities/jam-entries";
import { notFound } from "next/navigation";
import BustsInSilhouette from "@/components/icons/fluent/busts-in-silhouette";
import Crown from "@/components/icons/fluent/crown";

export default async function JamTeamsPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  const activityId = await resolveActivityId((await params).id);
  if (!activityId) notFound();

  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    include: {
      jamTeams: {
        include: {
          leader: { select: { id: true, name: true, image: true } },
          members: { include: { user: { select: { id: true, name: true, image: true } } } },
          _count: { select: { members: true } },
        },
      },
    },
  });

  if (!activity) return <p className="text-center text-sm py-12 text-brand-text-muted">活动不存在</p>;

  const realTeams = activity.jamTeams.filter(t => t.topic !== JAM_ADMIN_ENTRY_TOPIC);

  const myTeam = realTeams.find(t =>
    t.members.some(m => m.userId === session?.user?.id)
  ) || null;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-6">
        <Link href={`/activities/${activityId}`} className="text-sm hover:underline text-brand-text-muted">
          ← 返回活动
        </Link>
      </div>

      <div className="bg-card rounded-xl border p-6 border-brand-border-subtle">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-lg font-semibold text-brand-navy"><BustsInSilhouette size={18} className="mr-1" />参赛队伍（{realTeams.length}）</h1>
        </div>

        {realTeams.length === 0 ? (
          <p className="text-sm py-8 text-center text-brand-text-muted">暂无队伍</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {realTeams.map(team => (
              <Link
                key={team.id}
                href={`/activities/${activityId}/game-jam/teams/${team.id}`}
                className={`p-4 rounded-lg hover:bg-gray-50 transition-colors border-2 ${
                  myTeam?.id === team.id ? "border-brand-blue" : "border-brand-border-subtle"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-medium text-sm text-brand-navy">{team.name}</span>
                  {myTeam?.id === team.id && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full text-white bg-brand-blue">我的队伍</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-brand-text-muted">
                    <Crown size={12} /> {team.leader.name}
                  </span>
                  <span className="text-xs text-brand-text-muted">
                    · {team._count.members} 人
                  </span>
                </div>
                <div className="flex mt-2 gap-1.5">
                  {team.members.slice(0, 4).map(m => (
                    <UserAvatar key={m.id} src={m.user.image} name={m.user.name} size={24} />
                  ))}
                  {team._count.members > 4 && (
                    <span className="text-xs text-brand-text-muted">+{team._count.members - 4}</span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
