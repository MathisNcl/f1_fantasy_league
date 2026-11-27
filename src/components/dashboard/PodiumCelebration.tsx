"use client";

import { useEffect } from "react";
import confetti from "canvas-confetti";

type PodiumEntry = { userId: string; name: string; totalPoints: number };

type Props = {
  podium: PodiumEntry[];
};

function fireConfetti() {
  const colors = ["#ef4444", "#facc15", "#ffffff"];
  const end = Date.now() + 1500;

  (function frame() {
    confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors });
    confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();

  confetti({ particleCount: 150, spread: 100, origin: { y: 0.6 }, colors, startVelocity: 45 });
}

const PODIUM_STYLES = [
  { order: 2, medal: "🥈", height: "h-24", color: "from-gray-300 to-gray-400" },
  { order: 1, medal: "🥇", height: "h-32", color: "from-yellow-400 to-yellow-500" },
  { order: 3, medal: "🥉", height: "h-16", color: "from-orange-400 to-orange-600" },
] as const;

export default function PodiumCelebration({ podium }: Props) {
  useEffect(() => {
    fireConfetti();
  }, []);

  if (podium.length === 0) return null;

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-6">
      <h2 className="text-xl font-bold text-white text-center mb-1">🏆 Saison terminée !</h2>
      <p className="text-gray-400 text-sm text-center mb-6">Podium final de la saison</p>

      <div className="flex items-end justify-center gap-4">
        {PODIUM_STYLES.map((slot) => {
          const entry = podium[slot.order - 1];
          if (!entry) return null;
          return (
            <div key={slot.order} className="flex flex-col items-center w-28">
              <span className="text-3xl mb-1">{slot.medal}</span>
              <p className="text-white text-sm font-semibold text-center truncate w-full">{entry.name}</p>
              <p className="text-gray-400 text-xs mb-2">{entry.totalPoints} pts</p>
              <div
                className={`w-full ${slot.height} rounded-t-lg bg-gradient-to-b ${slot.color} flex items-start justify-center pt-2`}
              >
                <span className="text-2xl font-bold text-black/70">{slot.order}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
