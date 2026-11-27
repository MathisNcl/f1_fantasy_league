import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFinalRaceId, isFinaleLocked, getBonusDef, claimFinaleNotification } from "@/lib/seasonFinale";
import { DRIVERS } from "@/lib/constants";
import {
  sendOconFiredEmail,
  sendCrevaisonVictimEmail,
  sendPitStopVictimEmail,
  sendFerrariVictimEmail,
} from "@/lib/email";

function driverLabel(code: string): string {
  const d = DRIVERS.find((dr) => dr.code === code);
  return d ? `${d.name} (${d.code})` : code;
}

/**
 * Révèle à TOUS les joueurs qui a eu quel bonus/malus de finale, et les
 * cibles choisies — mais seulement une fois la deadline des picks du
 * dernier GP passée (en même temps que la révélation des picks).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const season = new Date().getFullYear();
  const raceId = await getFinalRaceId(season);
  if (!raceId || !(await isFinaleLocked(raceId))) {
    return NextResponse.json({ locked: false, bonuses: [] });
  }

  const bonuses = await prisma.seasonFinaleBonus.findMany({
    where: { season, raceId },
    include: {
      user: { select: { name: true, email: true } },
      targetUser: { select: { name: true } },
    },
  });

  // Mail comique à la victime d'Esteban Ocon, déclenché une seule fois au
  // premier appel de /reveal après la deadline (pas de cron dédié : on
  // "claim" l'envoi de façon atomique pour éviter les doublons si plusieurs
  // joueurs chargent le dashboard en même temps).
  const ocon = bonuses.find((b) => b.code === "OCON" && !b.revealEmailSentAt);
  if (ocon) {
    const claimed = await prisma.seasonFinaleBonus.updateMany({
      where: { id: ocon.id, revealEmailSentAt: null },
      data: { revealEmailSentAt: new Date() },
    });
    if (claimed.count === 1) {
      sendOconFiredEmail(ocon.user.email, ocon.user.name).catch((e) =>
        console.error("Échec envoi mail Esteban Ocon :", e)
      );
    }
  }

  // Mails comiques aux "victimes" de Crevaison / Pit stop raté / Stratégie
  // Ferrari — pas au tireur du malus, mais aux joueurs qui en subissent
  // l'effet via leurs propres picks. Déjà connu dès la deadline (pas besoin
  // d'attendre les résultats de la course), contrairement à Mode Overtake
  // (voir energyReplay.ts). Idempotent via claimFinaleNotification.
  const crevaison = bonuses.find((b) => b.code === "CREVAISON");
  const pitStop = bonuses.find((b) => b.code === "PIT_STOP");
  const ferrari = bonuses.find((b) => b.code === "FERRARI_STRATEGY");

  if (crevaison?.targetDriver || pitStop?.targetTeam) {
    const picks = await prisma.pick.findMany({
      where: { raceId },
      select: {
        userId: true,
        driver1: true,
        driver2: true,
        team: true,
        user: { select: { name: true, email: true } },
      },
    });

    if (crevaison?.targetDriver) {
      const victims = picks.filter(
        (p) => p.driver1 === crevaison.targetDriver || p.driver2 === crevaison.targetDriver
      );
      for (const v of victims) {
        if (await claimFinaleNotification(raceId, v.userId, "CREVAISON_VICTIM")) {
          sendCrevaisonVictimEmail(v.user.email, v.user.name, driverLabel(crevaison.targetDriver)).catch((e) =>
            console.error("Échec envoi mail Crevaison :", e)
          );
        }
      }
    }

    if (pitStop?.targetTeam) {
      const victims = picks.filter((p) => p.team === pitStop.targetTeam);
      for (const v of victims) {
        if (await claimFinaleNotification(raceId, v.userId, "PIT_STOP_VICTIM")) {
          sendPitStopVictimEmail(v.user.email, v.user.name, pitStop.targetTeam).catch((e) =>
            console.error("Échec envoi mail Pit stop raté :", e)
          );
        }
      }
    }
  }

  if (ferrari?.targetUserId && ferrari.targetUserDriver) {
    if (await claimFinaleNotification(raceId, ferrari.targetUserId, "FERRARI_VICTIM")) {
      const victim = await prisma.user.findUnique({
        where: { id: ferrari.targetUserId },
        select: { name: true, email: true },
      });
      if (victim) {
        sendFerrariVictimEmail(victim.email, victim.name, driverLabel(ferrari.targetUserDriver)).catch((e) =>
          console.error("Échec envoi mail Stratégie Ferrari :", e)
        );
      }
    }
  }

  return NextResponse.json({
    locked: true,
    bonuses: bonuses.map((b) => {
      const def = getBonusDef(b.code);
      return {
        userId: b.userId,
        userName: b.user.name,
        code: b.code,
        label: def?.label ?? b.code,
        emoji: def?.emoji ?? "🏁",
        description: def?.description ?? "",
        targetDriver: b.targetDriver,
        targetTeam: b.targetTeam,
        targetUserId: b.targetUserId,
        targetUserName: b.targetUser?.name ?? null,
        targetUserDriver: b.targetUserDriver,
      };
    }),
  });
}
