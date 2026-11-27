import nodemailer from "nodemailer";
import { SignJWT, jwtVerify } from "jose";
import path from "path";
import fs from "fs";

// Transporter Gmail — utilise les App Passwords (2FA requis)
export const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

const secret = new TextEncoder().encode(process.env.NEXTAUTH_SECRET ?? "fallback");

export async function generateResetToken(userId: string): Promise<string> {
  return new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("1h")
    .setIssuedAt()
    .sign(secret);
}

export async function verifyResetToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    return (payload.userId as string) ?? null;
  } catch {
    return null;
  }
}
const OCON_VIDEO_ID = "yAjqePdBPqg";
const OCON_VIDEO_URL = `https://www.youtube.com/watch?v=${OCON_VIDEO_ID}&t=4`;
const OCON_VIDEO_THUMBNAIL = `https://img.youtube.com/vi/${OCON_VIDEO_ID}/hqdefault.jpg`;

export async function sendOconFiredEmail(to: string, userName: string): Promise<void> {
  await transporter.sendMail({
    from: `"F1 Fantasy League" <${process.env.GMAIL_USER}>`,
    to,
    subject: "Esteban, tu es viré.",
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto;background:#111;color:#fff;padding:32px;border-radius:12px">
        <img src="cid:ocon-happy" alt="Esteban Ocon" style="display:block;width:100%;border-radius:8px;margin-bottom:16px" />
        <h2 style="color:#ef4444;text-align:center;margin:0 0 4px">Esteban, this is not the place.</h2>
        <p style="text-align:center;color:#888;font-size:13px;margin:0 0 24px">Haas t'as le seum mon grand ?</p>
        <p>Salut <strong style="color:#fff">${userName}</strong>,</p>
        <p style="color:#ccc;line-height:1.6">
          On ne va pas tourner autour du cockpit : le sort a tranché, et c'est toi qui dégustes, viré du paddock avant même le dernier GP.
        </p>
        <p style="color:#ccc;line-height:1.6">
          Résultat : <strong style="color:#ef4444">0 point</strong> Pas de négociation, pas de clause de sortie, juste la porte du motorhome qui se referme.
        </p>
        <p style="color:#888;font-size:13px;margin-top:24px">
          Ciao l'ami.
        </p>
        <a href="${OCON_VIDEO_URL}" style="display:block;margin-top:24px;text-decoration:none">
          <img src="${OCON_VIDEO_THUMBNAIL}" alt="Regarder la vidéo" style="display:block;width:100%;border-radius:8px" />
          <p style="text-align:center;color:#ef4444;font-size:13px;font-weight:bold;margin-top:8px">▶ Regarder</p>
        </a>
      </div>
    `,
    attachments: [
      {
        filename: "ocon_happy.jpg",
        path: path.join(process.cwd(), "public", "ocon_happy.jpg"),
        cid: "ocon-happy",
      },
    ],
  });
}

const MEME_EXTENSIONS = [".gif", ".jpg", ".jpeg", ".png"];

/**
 * Image/GIF meme optionnel attaché en inline (cid) : cherche public/<baseName>
 * avec les extensions courantes (gif en priorité, pour l'effet meme animé).
 * Si rien n'existe encore (pas téléchargé), on envoie le mail sans image
 * plutôt que de planter l'envoi — facile à compléter plus tard en déposant
 * juste le fichier sous ce nom.
 */
function optionalMemeImage(baseName: string, cid: string, alt: string) {
  for (const ext of MEME_EXTENSIONS) {
    const filename = `${baseName}${ext}`;
    const filePath = path.join(process.cwd(), "public", filename);
    if (fs.existsSync(filePath)) {
      return {
        html: `<img src="cid:${cid}" alt="${alt}" style="display:block;width:100%;border-radius:8px;margin-bottom:16px" />`,
        attachments: [{ filename, path: filePath, cid }],
      };
    }
  }
  return { html: "", attachments: [] as nodemailer.SendMailOptions["attachments"] };
}

function finaleEmailWrapper(innerHtml: string): string {
  return `<div style="font-family:sans-serif;max-width:480px;margin:auto;background:#111;color:#fff;padding:32px;border-radius:12px">${innerHtml}</div>`;
}

export async function sendCrevaisonVictimEmail(to: string, userName: string, driverLabel: string): Promise<void> {
  const meme = optionalMemeImage("crevaison_meme", "crevaison-meme", "Crevaison");
  await transporter.sendMail({
    from: `"F1 Fantasy League" <${process.env.GMAIL_USER}>`,
    to,
    subject: `🛞 ${driverLabel} : DNF confirmé`,
    html: finaleEmailWrapper(`
      ${meme.html}
      <h2 style="color:#ef4444;text-align:center;margin:0 0 4px">Are you okay?</h2>
      <p style="text-align:center;color:#888;font-size:13px;margin:0 0 24px">"BOOOOOOOM."</p>
      <p>Salut <strong style="color:#fff">${userName}</strong>,</p>
      <p style="color:#ccc;line-height:1.6">
        Le malus Crevaison a parlé : <strong style="color:#fff">${driverLabel}</strong> n'a même pas vu le drapeau à damier.
        Pneu explosé, rentre au garage, et toi avec.
      </p>
      <p style="color:#888;font-size:13px;margin-top:24px">Vroum.</p>
    `),
    attachments: meme.attachments,
  });
}

export async function sendPitStopVictimEmail(to: string, userName: string, teamName: string): Promise<void> {
  const meme = optionalMemeImage("pitstop_meme", "pitstop-meme", "Pit stop raté");
  await transporter.sendMail({
    from: `"F1 Fantasy League" <${process.env.GMAIL_USER}>`,
    to,
    subject: `🔧 ${teamName} : pit stop catastrophique (-5 pts)`,
    html: finaleEmailWrapper(`
      ${meme.html}
      <h2 style="color:#ef4444;text-align:center;margin:0 0 4px">La roue est partie... toute seule.</h2>
      <p style="text-align:center;color:#888;font-size:13px;margin:0 0 24px">"Box this lap." — "Copy, boxing." — *roue qui roule sur la piste*</p>
      <p>Salut <strong style="color:#fff">${userName}</strong>,</p>
      <p style="color:#ccc;line-height:1.6">
        Ton écurie <strong style="color:#fff">${teamName}</strong> a tiré le malus Pit stop raté : mécano qui panique,
        écrou récalcitrant, et <strong style="color:#ef4444">-5 pts</strong> direct sur ton score.
      </p>
      <p style="color:#888;font-size:13px;margin-top:24px">Au moins c'est rapide. Raté, mais rapide.</p>
    `),
    attachments: meme.attachments,
  });
}

export async function sendFerrariVictimEmail(to: string, userName: string, forcedDriverLabel: string): Promise<void> {
  // ferrari_strategy_meme.gif existe aussi (22 Mo) mais est trop lourd pour un
  // envoi mail fiable (encodage base64 → ~30 Mo, au-dessus de la limite Gmail
  // à 25 Mo) : on utilise la photo pour l'instant.
  const meme = optionalMemeImage("ferrari_strategy", "ferrari-meme", "Stratégie Ferrari");
  await transporter.sendMail({
    from: `"F1 Fantasy League" <${process.env.GMAIL_USER}>`,
    to,
    subject: `📻 "We are checking" — ton pick #2 a été piraté`,
    html: finaleEmailWrapper(`
      ${meme.html}
      <h2 style="color:#ef4444;text-align:center;margin:0 0 4px">Ferrari a pris le volant. Pas le tien, celui de ta stratégie.</h2>
      <p style="text-align:center;color:#888;font-size:13px;margin:0 0 24px">"We are checking." — ils ne vérifient jamais rien, en fait.</p>
      <p>Salut <strong style="color:#fff">${userName}</strong>,</p>
      <p style="color:#ccc;line-height:1.6">
        Quelqu'un t'a visé avec la Stratégie Ferrari : ton pilote n°2 est désormais
        <strong style="color:#fff">${forcedDriverLabel}</strong>, qu'on le veuille ou non. Aucune négociation possible,
        c'est le mur du garage qui décide.
      </p>
      <p style="color:#888;font-size:13px;margin-top:24px">Du courage pour la suite.</p>
    `),
    attachments: meme.attachments,
  });
}

export async function sendOvertakeVictimEmail(to: string, userName: string, newPoints: number): Promise<void> {
  const meme = optionalMemeImage("overtake_meme", "overtake-meme", "Mode Overtake");
  await transporter.sendMail({
    from: `"F1 Fantasy League" <${process.env.GMAIL_USER}>`,
    to,
    subject: `💨 DRS detected — tu viens de te faire doubler`,
    html: finaleEmailWrapper(`
      ${meme.html}
      <h2 style="color:#ef4444;text-align:center;margin:0 0 4px">Mode Push activé... par le mauvais pilote.</h2>
      <p style="text-align:center;color:#888;font-size:13px;margin:0 0 24px">"Push now, push, push!" — mais c'était pour lui, pas pour toi.</p>
      <p>Salut <strong style="color:#fff">${userName}</strong>,</p>
      <p style="color:#ccc;line-height:1.6">
        Le joueur juste derrière toi au général a tiré Mode Overtake, et il a fait moins bien que toi sur ce GP.
        Résultat : vos scores sont échangés, et tu te retrouves avec
        <strong style="color:#ef4444">${newPoints} pts</strong> sur cette course.
      </p>
      <p style="color:#888;font-size:13px;margin-top:24px">DRS activé, mais dans le mauvais sens.</p>
    `),
    attachments: meme.attachments,
  });
}

export async function sendResetEmail(to: string, token: string): Promise<void> {
  const url = `${process.env.NEXT_PUBLIC_APP_URL}reset-password?token=${encodeURIComponent(token)}`;
  await transporter.sendMail({
    from: `"F1 Fantasy League" <${process.env.GMAIL_USER}>`,
    to,
    subject: "Réinitialisation de votre mot de passe",
    html: `
      <div style="font-family:sans-serif;max-width:480px;margin:auto">
        <h2 style="color:#ef4444">F1 Fantasy League</h2>
        <p>Vous avez demandé la réinitialisation de votre mot de passe.</p>
        <p>Ce lien est valable <strong>1 heure</strong>.</p>
        <a href="${url}" style="display:inline-block;margin:16px 0;padding:12px 24px;background:#ef4444;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold">
          Réinitialiser mon mot de passe
        </a>
        <p style="color:#888;font-size:12px">Si vous n'êtes pas à l'origine de cette demande, ignorez cet email.</p>
      </div>
    `,
  });
}
