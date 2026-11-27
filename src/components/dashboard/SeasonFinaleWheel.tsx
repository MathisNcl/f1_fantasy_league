"use client";

import { useEffect, useState, useRef } from "react";
import { DRIVERS, TEAMS } from "@/lib/constants";

type NeedsTarget = "driver" | "team" | "player_driver" | null;

type BonusInfo = {
  code: string;
  label: string;
  emoji: string;
  description: string;
  needsTarget: NeedsTarget;
  seenAt: string | null;
  resolvedAt: string | null;
  targetDriver: string | null;
  targetTeam: string | null;
  targetUserId: string | null;
  targetUserDriver: string | null;
};

type OtherUser = { id: string; name: string };

// Doit rester synchronisé avec SEASON_FINALE_BONUSES côté serveur (labels/émojis
// affichés pendant l'animation de la roue, avant le reveal).
const WHEEL_FACES = [
  { emoji: "🚪", label: "Esteban Ocon" },
  { emoji: "🛞", label: "Crevaison" },
  { emoji: "🔧", label: "Pit stop raté" },
  { emoji: "🚨", label: "Safety Car" },
  { emoji: "💨", label: "Mode Overtake" },
  { emoji: "🌧️", label: "Brésil 2024" },
  { emoji: "📻", label: "Stratégie Ferrari" },
];

// Durée totale de l'animation et nombre de "ticks" avant l'arrêt sur la bonne
// face, avec un ralentissement progressif (easing) plutôt qu'une vitesse
// constante — chaque palier rallonge le délai entre deux ticks.
const SPIN_LAPS = 3; // tours complets avant de ralentir
const SPIN_SLOWDOWN_STEPS = 8; // paliers de ralentissement final

function buildSpinSchedule(targetIndex: number): number[] {
  const delays: number[] = [];
  // Phase rapide : tours complets à vitesse constante.
  const fastTicks = SPIN_LAPS * WHEEL_FACES.length;
  for (let i = 0; i < fastTicks; i++) delays.push(110);
  // Phase de ralentissement : le délai augmente à chaque tick (easing).
  for (let i = 0; i < SPIN_SLOWDOWN_STEPS; i++) {
    const progress = i / (SPIN_SLOWDOWN_STEPS - 1);
    delays.push(Math.round(110 + progress * progress * 650));
  }
  // On complète jusqu'à tomber exactement sur targetIndex au dernier tick.
  const ticksSoFar = delays.length;
  const currentIndex = ticksSoFar % WHEEL_FACES.length;
  let extra = targetIndex - currentIndex;
  if (extra < 0) extra += WHEEL_FACES.length;
  for (let i = 0; i < extra; i++) {
    delays.push(850);
  }
  return delays;
}

export default function SeasonFinaleWheel() {
  const [bonus, setBonus] = useState<BonusInfo | null>(null);
  const [otherUsers, setOtherUsers] = useState<OtherUser[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [showWheel, setShowWheel] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [spinIndex, setSpinIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [targetDriver, setTargetDriver] = useState("");
  const [targetTeam, setTargetTeam] = useState("");
  const [targetUserId, setTargetUserId] = useState("");
  const [targetUserDriver, setTargetUserDriver] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [targetError, setTargetError] = useState("");
  const [targetSaved, setTargetSaved] = useState(false);

  useEffect(() => {
    fetch("/api/season-finale/mine")
      .then((r) => r.json())
      .then((data) => {
        const b = data.bonus ?? null;
        setBonus(b);
        setOtherUsers(data.otherUsers ?? []);
        setTargetDriver(b?.targetDriver ?? "");
        setTargetTeam(b?.targetTeam ?? "");
        setTargetUserId(b?.targetUserId ?? "");
        setTargetUserDriver(b?.targetUserDriver ?? "");
        const alreadySeen = !!b?.seenAt;
        setRevealed(alreadySeen);
        setShowWheel(!alreadySeen && !!b);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  if (!loaded || !bonus) return null;

  const targetIndex = Math.max(0, WHEEL_FACES.findIndex((f) => f.label === bonus.label));

  function runSpinSchedule(schedule: number[], onDone: () => void) {
    let step = 0;
    function tick() {
      setSpinIndex((i) => (i + 1) % WHEEL_FACES.length);
      step++;
      if (step >= schedule.length) {
        onDone();
        return;
      }
      timeoutRef.current = setTimeout(tick, schedule[step]);
    }
    timeoutRef.current = setTimeout(tick, schedule[0]);
  }

  function startSpin() {
    setSpinning(true);
    setRevealed(false);
    const schedule = buildSpinSchedule(targetIndex);
    runSpinSchedule(schedule, () => {
      setSpinIndex(targetIndex);
      setSpinning(false);
      setRevealed(true);
      if (!bonus!.seenAt) {
        fetch("/api/season-finale/seen", { method: "POST" }).catch(() => {});
        setBonus((prev) => (prev ? { ...prev, seenAt: new Date().toISOString() } : prev));
      }
    });
  }

  function replaySpin() {
    setShowWheel(true);
    setSpinIndex(0);
    startSpin();
  }

  async function submitTarget() {
    setTargetError("");
    setTargetSaved(false);
    const payload: Record<string, string> = {};
    if (bonus!.needsTarget === "driver") {
      if (!targetDriver) return setTargetError("Choisissez un pilote.");
      payload.targetDriver = targetDriver;
    } else if (bonus!.needsTarget === "team") {
      if (!targetTeam) return setTargetError("Choisissez une écurie.");
      payload.targetTeam = targetTeam;
    } else if (bonus!.needsTarget === "player_driver") {
      if (!targetUserId || !targetUserDriver) return setTargetError("Choisissez un joueur et un pilote.");
      payload.targetUserId = targetUserId;
      payload.targetUserDriver = targetUserDriver;
    }

    setSubmitting(true);
    const res = await fetch("/api/season-finale/target", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setSubmitting(false);

    if (!res.ok) {
      const data = await res.json();
      setTargetError(data.error ?? "Erreur.");
      return;
    }
    setBonus((prev) => (prev ? { ...prev, resolvedAt: new Date().toISOString() } : prev));
    setTargetSaved(true);
  }

  const currentFace = spinning || showWheel ? WHEEL_FACES[spinIndex] : null;

  return (
    <>
      {showWheel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-2xl p-6 max-w-md w-full shadow-2xl">
            {!revealed ? (
              <>
                <h2 className="text-xl font-bold text-white text-center mb-1">🏁 Roue de fin de saison</h2>
                <p className="text-gray-400 text-sm text-center mb-6">
                  7 bonus/malus, un par joueur, tirés une seule fois. Tournez la roue pour découvrir le vôtre.
                </p>

                <div className="h-28 flex items-center justify-center mb-6">
                  <div
                    className={`text-center transition-transform ${spinning ? "scale-110" : ""}`}
                    key={spinning ? spinIndex : "idle"}
                  >
                    <div className="text-5xl mb-2">{currentFace?.emoji ?? "🎡"}</div>
                    <p className="text-white font-semibold text-sm">{currentFace?.label ?? "Prêt ?"}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={startSpin}
                  disabled={spinning}
                  className="w-full bg-red-600 hover:bg-red-500 disabled:bg-red-900 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-lg transition-colors"
                >
                  {spinning ? "La roue tourne..." : "🎡 Tourner la roue"}
                </button>
              </>
            ) : (
              <>
                <div className="text-center mb-4">
                  <div className="text-6xl mb-3">{bonus.emoji}</div>
                  <h2 className="text-xl font-bold text-white">{bonus.label}</h2>
                  <p className="text-gray-400 text-sm mt-2 leading-relaxed">{bonus.description}</p>
                </div>

                <button
                  type="button"
                  onClick={() => setShowWheel(false)}
                  className="w-full bg-gray-700 hover:bg-gray-600 text-white font-semibold py-2.5 rounded-lg transition-colors mt-2"
                >
                  Fermer
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {!showWheel && revealed && (
        <div className="bg-gray-900 rounded-xl border border-gray-800 p-6">
          <div className="flex items-start justify-between gap-4 mb-2">
            <div className="flex items-center gap-3">
              <span className="text-3xl leading-none">{bonus.emoji}</span>
              <div>
                <h2 className="text-lg font-semibold text-white">{bonus.label}</h2>
                <p className="text-gray-400 text-sm mt-0.5">{bonus.description}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={replaySpin}
              className="shrink-0 text-xs text-gray-400 hover:text-white border border-gray-700 rounded-lg px-3 py-1.5 transition-colors"
            >
              🎡 Revoir l&apos;animation
            </button>
          </div>

          {bonus.needsTarget && (
            <div className="border-t border-gray-700 mt-4 pt-4 space-y-3">
              <p className="text-orange-300 text-sm font-medium">
                Votre cible {bonus.resolvedAt ? "(modifiable jusqu'à la deadline)" : ""} :
              </p>

              {bonus.needsTarget === "driver" && (
                <select
                  value={targetDriver}
                  onChange={(e) => {
                    setTargetDriver(e.target.value);
                    setTargetSaved(false);
                  }}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-red-500"
                >
                  <option value="">Choisir un pilote...</option>
                  {DRIVERS.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              )}

              {bonus.needsTarget === "team" && (
                <select
                  value={targetTeam}
                  onChange={(e) => {
                    setTargetTeam(e.target.value);
                    setTargetSaved(false);
                  }}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-red-500"
                >
                  <option value="">Choisir une écurie...</option>
                  {TEAMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              )}

              {bonus.needsTarget === "player_driver" && (
                <>
                  <select
                    value={targetUserId}
                    onChange={(e) => {
                      setTargetUserId(e.target.value);
                      setTargetSaved(false);
                    }}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Choisir un joueur...</option>
                    {otherUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetUserDriver}
                    onChange={(e) => {
                      setTargetUserDriver(e.target.value);
                      setTargetSaved(false);
                    }}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Pilote imposé en pick #2...</option>
                    {DRIVERS.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </>
              )}

              {targetError && <p className="text-red-400 text-sm">{targetError}</p>}
              {targetSaved && !targetError && <p className="text-green-400 text-sm">Cible enregistrée ✓</p>}

              <button
                type="button"
                onClick={submitTarget}
                disabled={submitting}
                className="w-full bg-red-600 hover:bg-red-500 disabled:bg-red-900 text-white font-semibold py-2.5 rounded-lg transition-colors"
              >
                {submitting ? "Validation..." : bonus.resolvedAt ? "Mettre à jour ma cible" : "Valider ma cible"}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
