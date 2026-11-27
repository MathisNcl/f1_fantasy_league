import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { markBonusSeen } from "@/lib/seasonFinale";

export async function POST() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  await markBonusSeen(session.user.id!, new Date().getFullYear());
  return NextResponse.json({ success: true });
}
