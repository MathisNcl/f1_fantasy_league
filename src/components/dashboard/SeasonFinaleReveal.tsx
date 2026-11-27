"use client";

import { useEffect, useState } from "react";

type RevealEntry = {
  userId: string;
  userName: string;
  code: string;
  label: string;
  emoji: string;
  description: string;
  targetDriver: string | null;
  targetTeam: string | null;
  targetUserId: string | null;
  targetUserName: string | null;
  targetUserDriver: string | null;
};

function targetLabel(entry: RevealEntry): string | null {
  switch (entry.code) {
    case "CREVAISON":
      return entry.targetDriver ? `DNF forcé : ${entry.targetDriver}` : "Aucune cible choisie — effet non appliqué";
    case "PIT_STOP":
      return entry.targetTeam ? `Écurie visée : ${entry.targetTeam} (-5 pts)` : "Aucune cible choisie — effet non appliqué";
    case "FERRARI_STRATEGY":
      return entry.targetUserName && entry.targetUserDriver
        ? `${entry.targetUserName} forcé de jouer ${entry.targetUserDriver} en pilote 2`
        : "Aucune cible choisie — effet non appliqué";
    default:
      return null;
  }
}

export default function SeasonFinaleReveal() {
  const [bonuses, setBonuses] = useState<RevealEntry[] | null>(null);

  useEffect(() => {
    fetch("/api/season-finale/reveal")
      .then((r) => r.json())
      .then((data) => setBonuses(data.locked ? data.bonuses : null))
      .catch(() => setBonuses(null));
  }, []);

  if (!bonuses || bonuses.length === 0) return null;

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-6">
      <h2 className="text-lg font-semibold text-white mb-1">🏁 Bonus/malus de fin de saison</h2>
      <p className="text-gray-500 text-xs mb-4">Révélés en même temps que les picks, à la fermeture des paris.</p>

      <div className="space-y-2">
        {[...bonuses]
          .sort((a, b) => a.userName.localeCompare(b.userName))
          .map((entry) => {
            const tLabel = targetLabel(entry);
            return (
              <div
                key={entry.userId}
                className="flex items-start gap-3 px-4 py-3 rounded-lg bg-gray-800/60 border border-gray-700"
              >
                <span className="text-2xl leading-none">{entry.emoji}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-medium">
                    {entry.userName} <span className="text-gray-500">—</span> {entry.label}
                  </p>
                  <p className="text-gray-400 text-xs mt-0.5">{entry.description}</p>
                  {tLabel && <p className="text-orange-300 text-xs mt-1">{tLabel}</p>}
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}
