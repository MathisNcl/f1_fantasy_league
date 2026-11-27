import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { setBonusTarget } from "@/lib/seasonFinale";

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const body = await request.json();

  try {
    const bonus = await setBonusTarget(session.user.id!, new Date().getFullYear(), {
      targetDriver: body.targetDriver,
      targetTeam: body.targetTeam,
      targetUserId: body.targetUserId,
      targetUserDriver: body.targetUserDriver,
    });
    return NextResponse.json({ success: true, bonus });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 400 });
  }
}
