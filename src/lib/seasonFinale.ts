import { prisma } from "./prisma";
import { DRIVERS, TEAMS } from "./constants";
import { DriverResultData } from "./scoring";
import { SeasonFinaleBonus, Prisma } from "@prisma/client";
import { getPicksDeadline } from "./dates";

export type NeedsTarget = "driver" | "team" | "player_driver" | null;

export const SEASON_FINALE_BONUSES = [
  {
    code: "OCON",
    label: "Esteban Ocon",
    emoji: "🚪",
    kind: "malus" as const,
    description: "Viré du paddock avant la fin de saison : 0 pt sur ce GP.",
    needsTarget: null as NeedsTarget,
  },
  {
    code: "CREVAISON",
    label: "Crevaison",
    emoji: "🛞",
    kind: "malus" as const,
    description: "Choisissez un pilote : il sera DNF forcé pour tout le monde sur ce GP.",
    needsTarget: "driver" as NeedsTarget,
  },
  {
    code: "PIT_STOP",
    label: "Pit stop raté",
    emoji: "🔧",
    kind: "malus" as const,
    description: "Choisissez une écurie : -5 pts pour tous les joueurs qui l'ont sélectionnée.",
    needsTarget: "team" as NeedsTarget,
  },
  {
    code: "SAFETY_CAR",
    label: "Safety Car",
    emoji: "🚨",
    kind: "bonus" as const,
    description: "Si votre score est inférieur à votre moyenne de la saison, il est remplacé par votre moyenne.",
    needsTarget: null as NeedsTarget,
  },
  {
    code: "OVERTAKE",
    label: "Mode Overtake",
    emoji: "💨",
    kind: "bonus" as const,
    description: "Si le joueur juste devant vous au général fait mieux que vous sur ce GP, vous échangez vos scores : vous prenez ses points, il prend les vôtres. Sinon, rien ne change.",
    needsTarget: null as NeedsTarget,
  },
  {
    code: "BRESIL_2024",
    label: "Brésil 2024",
    emoji: "🌧️",
    kind: "bonus" as const,
    description: "Si vous êtes dernier sur ce GP (le moins de points de la course, hors Ocon le looser), vos points de la course sont triplés.",
    needsTarget: null as NeedsTarget,
  },
  {
    code: "FERRARI_STRATEGY",
    label: "Stratégie Ferrari",
    emoji: "📻",
    kind: "malus" as const,
    description: "Choisissez un joueur : il est obligé de prendre un pilote imposé en pilote n°2.",
    needsTarget: "player_driver" as NeedsTarget,
  },
] as const;

export type SeasonFinaleBonusCode = (typeof SEASON_FINALE_BONUSES)[number]["code"];

export function getBonusDef(code: string) {
  return SEASON_FINALE_BONUSES.find((b) => b.code === code) ?? null;
}

export type FinalePick = { userId: string; team: string; driver1: string; driver2: string };

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function getFinalRaceId(season: number): Promise<number | null> {
  const race = await prisma.race.findFirst({
    where: { season },
    orderBy: { round: "desc" },
    select: { id: true },
  });
  return race?.id ?? null;
}

/**
 * Vrai si la deadline des picks du dernier GP de la saison est passée — à ce
 * moment, picks ET bonus/malus de finale sont révélés à tous, et plus aucune
 * action (spin, choix de cible) n'est permise.
 */
export async function isFinaleLocked(raceId: number): Promise<boolean> {
  const race = await prisma.race.findUnique({ where: { id: raceId }, select: { date: true, deadline: true } });
  if (!race) return false;
  return new Date() >= getPicksDeadline(race.date, race.deadline);
}

/**
 * "Réserve" l'envoi d'un mail de notification pour (raceId, userId, code) —
 * retourne true seulement pour l'appelant qui a réellement créé la ligne (jamais
 * deux fois pour la même raison, même si plusieurs requêtes concurrentes ou
 * plusieurs recalculs tentent l'envoi).
 */
export async function claimFinaleNotification(raceId: number, userId: string, code: string): Promise<boolean> {
  try {
    await prisma.seasonFinaleNotification.create({ data: { raceId, userId, code } });
    return true;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

/**
 * Tirage unique (sans remise) des 7 bonus/malus parmi les joueurs ayant
 * participé à la saison. Idempotent : si un tirage existe déjà pour cette
 * saison, il n'est jamais rejoué.
 */
export async function drawSeasonFinaleBonuses(season: number): Promise<{ alreadyDrawn: boolean; count: number }> {
  const raceId = await getFinalRaceId(season);
  if (!raceId) throw new Error("Aucune course trouvée pour cette saison");

  const existing = await prisma.seasonFinaleBonus.count({ where: { season } });
  if (existing > 0) {
    return { alreadyDrawn: true, count: existing };
  }

  const participantRows = await prisma.pick.findMany({
    where: { race: { season } },
    select: { userId: true },
    distinct: ["userId"],
  });
  const playerIds = participantRows.map((p) => p.userId);
  if (playerIds.length === 0) throw new Error("Aucun joueur trouvé pour cette saison");

  const codes = shuffle(SEASON_FINALE_BONUSES.map((b) => b.code));
  const shuffledPlayers = shuffle(playerIds);
  const n = Math.min(codes.length, shuffledPlayers.length);

  await prisma.seasonFinaleBonus.createMany({
    data: shuffledPlayers.slice(0, n).map((userId, i) => ({
      userId,
      season,
      raceId,
      code: codes[i],
    })),
  });

  return { alreadyDrawn: false, count: n };
}

export async function getMyBonus(userId: string, season: number) {
  return prisma.seasonFinaleBonus.findUnique({ where: { userId_season: { userId, season } } });
}

export async function markBonusSeen(userId: string, season: number): Promise<void> {
  await prisma.seasonFinaleBonus.updateMany({
    where: { userId, season, seenAt: null },
    data: { seenAt: new Date() },
  });
}

export async function setBonusTarget(
  userId: string,
  season: number,
  payload: { targetDriver?: string; targetTeam?: string; targetUserId?: string; targetUserDriver?: string }
): Promise<SeasonFinaleBonus> {
  const bonus = await prisma.seasonFinaleBonus.findUnique({ where: { userId_season: { userId, season } } });
  if (!bonus) throw new Error("Aucun bonus trouvé");
  const def = getBonusDef(bonus.code);
  if (!def?.needsTarget) throw new Error("Ce bonus ne nécessite pas de cible");

  // Les cibles doivent être choisies avant la deadline des picks du dernier
  // GP — même règle que pour les picks eux-mêmes.
  if (await isFinaleLocked(bonus.raceId)) {
    throw new Error("La deadline des picks du dernier GP est passée, vous ne pouvez plus choisir de cible.");
  }

  if (def.needsTarget === "driver") {
    if (!payload.targetDriver || !DRIVERS.some((d) => d.code === payload.targetDriver)) {
      throw new Error("Pilote cible invalide");
    }
  }
  if (def.needsTarget === "team") {
    if (!payload.targetTeam || !(TEAMS as readonly string[]).includes(payload.targetTeam)) {
      throw new Error("Écurie cible invalide");
    }
  }
  if (def.needsTarget === "player_driver") {
    if (!payload.targetUserId || !payload.targetUserDriver || !DRIVERS.some((d) => d.code === payload.targetUserDriver)) {
      throw new Error("Cible invalide");
    }
    if (payload.targetUserId === userId) throw new Error("Vous ne pouvez pas vous cibler vous-même");
  }

  return prisma.seasonFinaleBonus.update({
    where: { userId_season: { userId, season } },
    data: {
      targetDriver: payload.targetDriver ?? null,
      targetTeam: payload.targetTeam ?? null,
      targetUserId: payload.targetUserId ?? null,
      targetUserDriver: payload.targetUserDriver ?? null,
      resolvedAt: new Date(),
    },
  });
}

/**
 * Surcharge le pick #2 de la cible d'une Stratégie Ferrari par le pilote
 * imposé — SURPRISE : la cible ne doit jamais le savoir à l'avance. Cette
 * fonction ne doit donc être appelée que pour afficher/scorer des picks déjà
 * verrouillés (deadline passée), jamais pendant la saisie du formulaire.
 */
export function overrideFerrariDriver2<T extends { userId: string; driver2: string }>(
  picks: T[],
  bonuses: Pick<SeasonFinaleBonus, "code" | "targetUserId" | "targetUserDriver">[]
): T[] {
  const ferrari = bonuses.find((b) => b.code === "FERRARI_STRATEGY");
  if (!ferrari?.targetUserId || !ferrari.targetUserDriver) return picks;
  return picks.map((p) =>
    p.userId === ferrari.targetUserId ? { ...p, driver2: ferrari.targetUserDriver! } : p
  );
}

/**
 * Variante pratique de `overrideFerrariDriver2` qui va chercher elle-même le
 * bonus de finale pour `raceId` (no-op si ce n'est pas la finale ou si aucune
 * Stratégie Ferrari n'a été tirée/résolue).
 */
export async function applyFerrariOverrideForRace<T extends { userId: string; driver2: string }>(
  raceId: number,
  picks: T[]
): Promise<T[]> {
  const bonuses = await prisma.seasonFinaleBonus.findMany({ where: { raceId, code: "FERRARI_STRATEGY" } });
  return overrideFerrariDriver2(picks, bonuses);
}

/**
 * Applique l'override "Crevaison" (DNF forcé pour tout le monde) sur les
 * résultats EN MÉMOIRE utilisés pour le calcul des scores de la finale —
 * jamais sur le DriverResult stocké, qui reste le résultat réel saisi par
 * l'admin.
 */
export function overrideCrevaison(
  driverResults: DriverResultData[],
  bonuses: Pick<SeasonFinaleBonus, "code" | "targetDriver">[]
): DriverResultData[] {
  const crevaison = bonuses.find((b) => b.code === "CREVAISON");
  if (!crevaison?.targetDriver) return driverResults;
  return driverResults.map((dr) =>
    dr.driverCode === crevaison.targetDriver ? { ...dr, isDnf: true, racePos: null } : dr
  );
}

/**
 * Applique les effets de scoring des bonus/malus de finale qui agissent
 * APRÈS le calcul normal des scores (Esteban Ocon, Pit stop raté, Safety Car,
 * Brésil 2024, Mode Overtake). La Crevaison est gérée en amont via
 * `overrideCrevaison` ; la Stratégie Ferrari n'a aucun effet de scoring (elle
 * contraint la soumission des picks).
 */
export async function applySeasonFinaleScoreEffects(
  season: number,
  raceId: number,
  bonuses: SeasonFinaleBonus[],
  picks: FinalePick[],
  scores: Record<string, number>,
  breakdowns: Record<string, Record<string, unknown>>
): Promise<{
  scores: Record<string, number>;
  breakdowns: Record<string, Record<string, unknown>>;
  overtakeVictim: { userId: string; points: number } | null;
}> {
  if (bonuses.length === 0) return { scores, breakdowns, overtakeVictim: null };

  const nextScores = { ...scores };
  const nextBreakdowns: Record<string, Record<string, unknown>> = {};
  for (const [uid, bd] of Object.entries(breakdowns)) nextBreakdowns[uid] = { ...bd };

  function addNote(uid: string, note: string) {
    if (!nextBreakdowns[uid]) nextBreakdowns[uid] = {};
    const prev = (nextBreakdowns[uid].seasonFinaleNotes as string[]) ?? [];
    nextBreakdowns[uid].seasonFinaleNotes = [...prev, note];
  }

  const byCode = new Map(bonuses.map((b) => [b.code, b]));
  const playerIds = picks.map((p) => p.userId);

  // Classement général AVANT la finale (hors cette course)
  const seasonScores = await prisma.score.findMany({
    where: { userId: { in: playerIds }, race: { season }, raceId: { not: raceId } },
  });
  const totalsBefore: Record<string, number> = {};
  const countsBefore: Record<string, number> = {};
  for (const uid of playerIds) {
    totalsBefore[uid] = 0;
    countsBefore[uid] = 0;
  }
  for (const s of seasonScores) {
    totalsBefore[s.userId] = (totalsBefore[s.userId] ?? 0) + s.points;
    countsBefore[s.userId] = (countsBefore[s.userId] ?? 0) + 1;
  }
  const standingsBefore = [...playerIds].sort((a, b) => (totalsBefore[b] ?? 0) - (totalsBefore[a] ?? 0));

  // 1. Esteban Ocon — exclu, 0 pt
  const ocon = byCode.get("OCON");
  if (ocon && nextScores[ocon.userId] !== undefined) {
    nextScores[ocon.userId] = 0;
    addNote(ocon.userId, "🚪 Bonus Esteban Ocon : exclu du paddock, 0 pt ce GP");
  }

  // 2. Crevaison — note informative (le DNF est déjà appliqué via overrideCrevaison)
  const crevaison = byCode.get("CREVAISON");
  if (crevaison?.targetDriver) {
    for (const p of picks) {
      if (p.driver1 === crevaison.targetDriver || p.driver2 === crevaison.targetDriver) {
        addNote(p.userId, `🛞 Crevaison : ${crevaison.targetDriver} forcé à l'abandon`);
      }
    }
  }

  // 3. Pit stop raté — -5 pts pour tous ceux qui ont sélectionné l'écurie visée
  const pitStop = byCode.get("PIT_STOP");
  if (pitStop?.targetTeam) {
    for (const p of picks) {
      if (p.team === pitStop.targetTeam && nextScores[p.userId] !== undefined) {
        nextScores[p.userId] -= 5;
        addNote(p.userId, `🔧 Pit stop raté (${pitStop.targetTeam}) : -5 pts`);
      }
    }
  }

  // 4. Safety Car — remplace par la moyenne de saison si pire
  const safetyCar = byCode.get("SAFETY_CAR");
  if (safetyCar && nextScores[safetyCar.userId] !== undefined) {
    const count = countsBefore[safetyCar.userId] ?? 0;
    if (count > 0) {
      const avg = totalsBefore[safetyCar.userId] / count;
      if (nextScores[safetyCar.userId] < avg) {
        const rounded = Math.round(avg);
        nextScores[safetyCar.userId] = rounded;
        addNote(safetyCar.userId, `🚨 Safety Car : score remplacé par votre moyenne (${rounded} pts)`);
      }
    }
  }

  // 5. Brésil 2024 — triple si le moins de points sur CE GP (hors le 0 forcé
  // d'Esteban Ocon, qui serait sinon toujours le minimum trivial)
  const bresil = byCode.get("BRESIL_2024");
  if (bresil && nextScores[bresil.userId] !== undefined) {
    const oconOwnerId = ocon?.userId;
    const comparisonScores = playerIds
      .filter((uid) => uid !== oconOwnerId && nextScores[uid] !== undefined)
      .map((uid) => nextScores[uid]);
    const minScore = comparisonScores.length > 0 ? Math.min(...comparisonScores) : null;
    if (minScore !== null && nextScores[bresil.userId] <= minScore) {
      nextScores[bresil.userId] = Math.round(nextScores[bresil.userId] * 3);
      addNote(bresil.userId, "🌧️ Brésil 2024 : moins de points sur ce GP, score ×3");
    }
  }

  // 6. Mode Overtake — si le joueur juste devant au général fait mieux sur ce
  // GP, échange des scores (déjà ajustés) : vous prenez ses points, il prend
  // les vôtres. Sinon, chacun garde ses points. En dernier, après les autres
  // effets.
  let overtakeVictim: { userId: string; points: number } | null = null;
  const overtake = byCode.get("OVERTAKE");
  if (overtake && nextScores[overtake.userId] !== undefined) {
    const rank = standingsBefore.indexOf(overtake.userId);
    if (rank > 0) {
      const aboveId = standingsBefore[rank - 1];
      const aboveScore = nextScores[aboveId];
      const ownScore = nextScores[overtake.userId];
      if (aboveScore !== undefined && aboveScore > ownScore) {
        nextScores[overtake.userId] = aboveScore;
        nextScores[aboveId] = ownScore;
        addNote(overtake.userId, `💨 Mode Overtake : vous doublez le joueur devant vous et prenez ses points (${aboveScore} pts)`);
        addNote(aboveId, `💨 Mode Overtake : doublé par le joueur derrière vous, vous prenez ses points (${ownScore} pts)`);
        overtakeVictim = { userId: aboveId, points: ownScore };
      }
    }
  }

  // 7. Stratégie Ferrari — aucun effet de scoring (contrainte à la soumission des picks)

  return { scores: nextScores, breakdowns: nextBreakdowns, overtakeVictim };
}
