import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMyBonus, getBonusDef, isFinaleLocked } from "@/lib/seasonFinale";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const userId = session.user.id!;
  const season = new Date().getFullYear();

  const bonus = await getMyBonus(userId, season);
  if (!bonus) {
    return NextResponse.json({ bonus: null });
  }

  // Deadline passée : picks ET bonus/malus sont révélés à tous (voir
  // /api/season-finale/reveal) — plus aucune action individuelle possible,
  // même spinner la roue n'a plus de sens.
  if (await isFinaleLocked(bonus.raceId)) {
    return NextResponse.json({ bonus: null, locked: true });
  }

  const def = getBonusDef(bonus.code);
  const race = await prisma.race.findUnique({
    where: { id: bonus.raceId },
    select: { id: true, name: true, date: true },
  });

  const otherUsers =
    def?.needsTarget === "player_driver"
      ? await prisma.user.findMany({ where: { id: { not: userId } }, select: { id: true, name: true } })
      : [];

  // OCON est le seul bonus/malus dont l'identité doit rester secrète pour
  // son propre tireur jusqu'au reveal groupé (effet de surprise) : on lui
  // fait croire qu'il a tiré Safety Car (un vrai bon bonus) jusqu'à la
  // deadline, où la vraie vérité tombe pour tout le monde en même temps.
  const disguised = bonus.code === "OCON";
  const disguise = disguised ? getBonusDef("SAFETY_CAR") : null;

  return NextResponse.json({
    bonus: {
      code: disguise?.code ?? bonus.code,
      label: disguise?.label ?? def?.label ?? bonus.code,
      emoji: disguise?.emoji ?? def?.emoji ?? "🏁",
      description: disguise?.description ?? def?.description ?? "",
      needsTarget: disguise?.needsTarget ?? def?.needsTarget ?? null,
      seenAt: bonus.seenAt,
      resolvedAt: bonus.resolvedAt,
      targetDriver: bonus.targetDriver,
      targetTeam: bonus.targetTeam,
      targetUserId: bonus.targetUserId,
      targetUserDriver: bonus.targetUserDriver,
    },
    race,
    otherUsers,
  });
}
