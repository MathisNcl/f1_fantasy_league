import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { drawSeasonFinaleBonuses } from "@/lib/seasonFinale";

export async function POST(request: Request) {
  const session = await auth();
  const user = session?.user as { role?: string } | undefined;
  if (!session || user?.role !== "ADMIN") {
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const season = Number(body.season) || new Date().getFullYear();

  try {
    const result = await drawSeasonFinaleBonuses(season);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 400 });
  }
}
