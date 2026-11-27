import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Leaderboard from "@/components/dashboard/Leaderboard";
import PicksForm from "@/components/dashboard/PicksForm";
import RaceRecapSelector from "@/components/dashboard/RaceRecapSelector";
import LastRaceRecap from "@/components/dashboard/LastRaceRecap";
import NextRacePicksStatus from "@/components/dashboard/NextRacePicksStatus";
import { getRemainingTokens } from "@/lib/scoring";
import { DRIVERS } from "@/lib/constants";
import { applyFerrariOverrideForRace, getFinalRaceId } from "@/lib/seasonFinale";
import SeasonFinaleReveal from "@/components/dashboard/SeasonFinaleReveal";
import PodiumCelebration from "@/components/dashboard/PodiumCelebration";

// Podium final (top 3) une fois le dernier GP de la saison résulté — null si
// la saison n'est pas encore terminée.
async function getSeasonPodium(season: number, finalRaceId: number | null) {
  if (!finalRaceId) return null;
  const finalResult = await prisma.raceResult.findUnique({ where: { raceId: finalRaceId } });
  if (!finalResult) return null;

  const scores = await prisma.score.groupBy({
    by: ["userId"],
    where: { race: { season } },
    _sum: { points: true },
  });
  const userIds = scores.map((s) => s.userId);
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });

  return scores
    .map((s) => ({
      userId: s.userId,
      name: users.find((u) => u.id === s.userId)?.name ?? "Inconnu",
      totalPoints: s._sum.points ?? 0,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints)
    .slice(0, 3);
}

// Course dont la deadline est passée mais sans résultat encore (week-end en cours)
async function getActiveRace(now: Date, year: number) {
  return prisma.race.findFirst({
    where: {
      season: year,
      result: { is: null },
      OR: [
        { deadline: { lte: now } },
        { deadline: null, date: { lte: now } },
      ],
    },
    orderBy: { date: "desc" },
  });
}

// Prochaine course disponible pour les picks.
// Si une course active existe (week-end en cours), on attend minuit UTC
// du lendemain de sa date avant d'afficher la suivante.
async function getNextPickRace(now: Date, year: number, activeRaceDate: Date | null) {
  if (activeRaceDate) {
    const showAfter = new Date(activeRaceDate);
    showAfter.setUTCDate(showAfter.getUTCDate() + 1);
    showAfter.setUTCHours(0, 0, 0, 0); // minuit UTC ≈ 01h00 CET ≈ lundi matin
    if (now < showAfter) return null;
  }
  return prisma.race.findFirst({
    where: { date: { gt: now }, season: year },
    orderBy: { date: "asc" },
  });
}

async function getLeaderboard() {
  const scores = await prisma.score.groupBy({
    by: ["userId"],
    _sum: { points: true },
    _count: { id: true },
  });

  const userIds = scores.map((s) => s.userId);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true },
  });

  return scores
    .map((s) => ({
      userId: s.userId,
      name: users.find((u) => u.id === s.userId)?.name ?? "Inconnu",
      totalPoints: s._sum.points ?? 0,
      pickCount: s._count.id,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints);
}

async function getMyPicks(userId: string) {
  const picks = await prisma.pick.findMany({
    where: { userId },
    include: { race: true },
    orderBy: { race: { date: "desc" } },
  });

  const scores = await prisma.score.findMany({ where: { userId } });

  return picks.map((pick) => ({
    ...pick,
    score: scores.find((s) => s.raceId === pick.raceId) ?? null,
  }));
}

async function getMyPickForRace(userId: string, raceId: number) {
  return prisma.pick.findUnique({
    where: { userId_raceId: { userId, raceId } },
  });
}

async function getRacePicksStatus(raceId: number) {
  const [allUsers, rawPicks] = await Promise.all([
    prisma.user.findMany({ select: { id: true, name: true } }),
    prisma.pick.findMany({
      where: { raceId },
      select: { userId: true, driver1: true, driver2: true, team: true, strategy: true, drsTarget: true },
    }),
  ]);
  // Stratégie Ferrari : le pilote imposé ne surcharge le pick #2 de la cible
  // qu'une fois les picks verrouillés (deadline passée) — jamais avant.
  const picks = await applyFerrariOverrideForRace(raceId, rawPicks);
  const picksByUserId = new Map(picks.map((p) => [p.userId, p]));
  return allUsers.map((u) => ({
    id: u.id,
    name: u.name,
    hasPick: picksByUserId.has(u.id),
    pick: picksByUserId.get(u.id) ?? null,
  }));
}

async function getLastRaceRecap(currentYear: number) {
  const racesWithResults = await prisma.race.findMany({
    where: { season: currentYear, result: { isNot: null } },
    orderBy: { date: "desc" },
    select: { id: true, name: true, round: true, location: true, date: true, hasSprint: true },
  });

  if (racesWithResults.length === 0) return null;

  const lastRace = racesWithResults[0];

  const [rawPicks, scores, allUsers] = await Promise.all([
    prisma.pick.findMany({ where: { raceId: lastRace.id } }),
    prisma.score.findMany({ where: { raceId: lastRace.id } }),
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);
  const picks = await applyFerrariOverrideForRace(lastRace.id, rawPicks);

  const entries = picks
    .map((p) => {
      const drsTargetUser = p.drsTarget ? allUsers.find((u) => u.id === p.drsTarget) : null;
      const scoreRecord = scores.find((s) => s.userId === p.userId);
      return {
        userId: p.userId,
        userName: allUsers.find((u) => u.id === p.userId)?.name ?? "Inconnu",
        driver1: p.driver1,
        driver2: p.driver2,
        team: p.team,
        strategy: p.strategy,
        drsTarget: p.drsTarget,
        drsTargetName: drsTargetUser?.name ?? null,
        huileMoteurTarget: p.huileMoteurTarget,
        score: scoreRecord?.points ?? null,
        breakdown: scoreRecord?.breakdown ?? null,
      };
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return {
    races: racesWithResults.map((r) => ({ id: r.id, name: r.name })),
    initialRecap: {
      race: { ...lastRace, date: lastRace.date.toISOString() },
      entries,
    },
  };
}

async function getProvisionalRecap(race: { id: number; name: string; round: number; location: string; date: Date; hasSprint: boolean } | null) {
  if (!race) return null;

  const [rawPicks, provisionalScores, allUsers] = await Promise.all([
    prisma.pick.findMany({ where: { raceId: race.id } }),
    prisma.provisionalScore.findMany({ where: { raceId: race.id } }),
    prisma.user.findMany({ select: { id: true, name: true } }),
  ]);

  if (provisionalScores.length === 0) return null;

  const picks = await applyFerrariOverrideForRace(race.id, rawPicks);

  const entries = picks
    .map((p) => {
      const drsTargetUser = p.drsTarget ? allUsers.find((u) => u.id === p.drsTarget) : null;
      const scoreRecord = provisionalScores.find((s) => s.userId === p.userId);
      return {
        userId: p.userId,
        userName: allUsers.find((u) => u.id === p.userId)?.name ?? "Inconnu",
        driver1: p.driver1,
        driver2: p.driver2,
        team: p.team,
        strategy: p.strategy,
        drsTarget: p.drsTarget,
        drsTargetName: drsTargetUser?.name ?? null,
        huileMoteurTarget: p.huileMoteurTarget,
        score: scoreRecord?.points ?? null,
        breakdown: scoreRecord?.breakdown ?? null,
      };
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));

  return {
    race: { id: race.id, name: race.name, round: race.round, location: race.location, date: race.date, hasSprint: race.hasSprint },
    entries,
  };
}

export default async function DashboardPage() {
  const session = await auth();
  const userId = session!.user!.id!;
  const now = new Date();
  const currentYear = now.getFullYear();

  const activeRace = await getActiveRace(now, currentYear);

  const [nextPickRace, leaderboard, myPicks, allUsers, finalRaceId] = await Promise.all([
    getNextPickRace(now, currentYear, activeRace?.date ?? null),
    getLeaderboard(),
    getMyPicks(userId),
    prisma.user.findMany({
      where: { id: { not: userId } },
      select: { id: true, name: true },
    }),
    getFinalRaceId(currentYear),
  ]);

  // Course affichée dans NextRacePicksStatus :
  // - activeRace si le week-end est en cours (deadline passée, picks révélés)
  // - sinon nextPickRace si on est en semaine de course (picks cachés avant deadline)
  const raceForStatus = activeRace ?? nextPickRace;

  const [existingPick, lastRaceRecap, picksStatus, provisionalRecap, seasonPodium] = await Promise.all([
    nextPickRace ? getMyPickForRace(userId, nextPickRace.id) : Promise.resolve(null),
    getLastRaceRecap(currentYear),
    raceForStatus ? getRacePicksStatus(raceForStatus.id) : Promise.resolve([]),
    getProvisionalRecap(activeRace),
    getSeasonPodium(currentYear, finalRaceId),
  ]);

  // Picks de la saison courante, hors pick de la prochaine course à picker
  const pastSeasonPicks = myPicks.filter(
    (p) => p.race.season === currentYear && p.raceId !== nextPickRace?.id
  );
  const remainingTokens = getRemainingTokens(pastSeasonPicks, currentYear, finalRaceId);

  const energyRecords = await prisma.driverEnergy.findMany({
    where: { userId, season: currentYear },
  });
  const energyMap: Record<string, number> = {};
  for (const driver of DRIVERS) energyMap[driver.code] = 1.0;
  for (const rec of energyRecords) energyMap[rec.driverCode] = rec.energy;

  // Afficher le bloc picks status ?
  const showPicksStatus = (() => {
    if (!raceForStatus || picksStatus.length === 0) return false;
    if (activeRace) return true; // semaine de course passée → toujours visible
    if (!nextPickRace) return false;
    const deadline = nextPickRace.deadline ?? nextPickRace.date;
    const msToDeadline = deadline.getTime() - now.getTime();
    return msToDeadline <= 7 * 24 * 60 * 60 * 1000; // dans la semaine du GP
  })();

  // La deadline passée concerne la course affichée dans le bloc status
  const statusDeadlinePassed = activeRace
    ? true
    : nextPickRace
      ? now >= (nextPickRace.deadline ?? nextPickRace.date)
      : false;

  // Dernier GP de la saison : plus de stratégies classiques, remplacées par
  // l'encart bonus/malus de finale directement dans le formulaire de picks.
  const isFinalRace = !!nextPickRace && nextPickRace.id === finalRaceId;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-white">Dashboard</h1>
        <p className="text-gray-400 mt-1">Saison {currentYear}</p>
      </div>

      {seasonPodium && <PodiumCelebration podium={seasonPodium} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Prochain GP - Formulaire de picks */}
        <div>
          {nextPickRace ? (
            <PicksForm
              race={nextPickRace}
              existingPick={existingPick}
              energyMap={energyMap}
              remainingTokens={remainingTokens}
              otherUsers={allUsers}
              isFinalRace={isFinalRace}
            />
          ) : (
            <div className="bg-gray-900 rounded-xl border border-gray-800 p-6">
              <h2 className="text-xl font-semibold text-white mb-2">
                Prochain Grand Prix
              </h2>
              <p className="text-gray-400">
                {activeRace
                  ? `Week-end ${activeRace.name} en cours — les paris pour le prochain GP ouvrent lundi.`
                  : "Aucune course à venir pour cette saison."}
              </p>
            </div>
          )}
        </div>

        {/* Classement + Dernier week-end */}
        <div className="space-y-8">
          <Leaderboard entries={leaderboard} currentUserId={userId} />

          {lastRaceRecap && (
            <RaceRecapSelector
              races={lastRaceRecap.races}
              initialRecap={lastRaceRecap.initialRecap}
              currentUserId={userId}
            />
          )}
        </div>
      </div>

      {/* Scores provisoires (non officiels) */}
      {provisionalRecap && (
        <div className="space-y-3">
          <div className="bg-yellow-950/40 border border-yellow-800 rounded-lg px-4 py-2.5 text-yellow-300 text-sm">
            ⚠️ Scores provisoires — calculés depuis des résultats non officiels, en attente de confirmation par un admin. Peuvent encore changer.
          </div>
          <LastRaceRecap
            race={provisionalRecap.race}
            entries={provisionalRecap.entries}
            currentUserId={userId}
          />
        </div>
      )}

      {/* Statut des paris */}
      {showPicksStatus && raceForStatus && (
        <NextRacePicksStatus
          raceName={raceForStatus.name}
          deadline={(raceForStatus.deadline ?? raceForStatus.date).toISOString()}
          deadlinePassed={statusDeadlinePassed}
          entries={picksStatus.map((p) => ({
            ...p,
            isCurrentUser: p.id === userId,
            pick: statusDeadlinePassed ? p.pick : null,
          }))}
        />
      )}

      {/* Bonus/malus de finale — révélés à tous en même temps que les picks */}
      <SeasonFinaleReveal />

    </div>
  );
}
