"use client";

import { useState } from "react";

export default function SeasonFinaleDraw() {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  async function draw() {
    if (
      !confirm(
        "Lancer le tirage des 7 bonus/malus de fin de saison ? Cette action est irréversible et ne peut être faite qu'une fois."
      )
    ) {
      return;
    }

    setMessage(null);
    setLoading(true);

    const res = await fetch("/api/admin/season-finale/draw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setMessage({ type: "error", text: data.error ?? "Erreur lors du tirage." });
      return;
    }

    setMessage({
      type: "success",
      text: data.alreadyDrawn
        ? `Tirage déjà effectué (${data.count} joueurs).`
        : `Tirage effectué pour ${data.count} joueurs ! Chacun découvrira son bonus/malus à sa prochaine connexion.`,
    });
  }

  return (
    <div className="bg-gray-900 rounded-xl border border-gray-800 p-6">
      <div className="mb-4">
        <h2 className="text-xl font-semibold text-white">Roue de fin de saison</h2>
        <p className="text-gray-400 text-sm mt-0.5">
          Tire une seule fois les 7 bonus/malus de finale, un par joueur. Le résultat n&apos;est pas
          révélé ici — chacun le découvre lui-même sur son dashboard.
        </p>
      </div>

      <button
        type="button"
        onClick={draw}
        disabled={loading}
        className="bg-purple-700 hover:bg-purple-600 disabled:bg-purple-950 disabled:cursor-not-allowed text-white font-semibold px-4 py-2 rounded-lg transition-colors text-sm"
      >
        {loading ? "Tirage..." : "🎡 Lancer le tirage"}
      </button>

      {message && (
        <p
          className={`text-sm rounded-lg px-4 py-2.5 border mt-4 ${
            message.type === "success"
              ? "text-green-400 bg-green-950 border-green-800"
              : "text-red-400 bg-red-950 border-red-800"
          }`}
        >
          {message.text}
        </p>
      )}
    </div>
  );
}
