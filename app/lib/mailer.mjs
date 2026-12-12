// E-mails transactionnels (vérification d'adresse, mot de passe oublié).
// Production : Resend (RESEND_API_KEY, EMAIL_FROM). Tests : boîte d'envoi sur fichier, interdite en production.
// Le journal garde le résultat de l'envoi, jamais le lien ni le jeton.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function createMailer({ env, dataDir, db, log = console.log }) {
  const production = env.NODE_ENV === 'production';
  const transport = env.RESEND_API_KEY ? 'resend' : (env.EMAIL_TRANSPORT === 'file' && !production ? 'file' : 'none');
  const from = env.EMAIL_FROM || '3abd <onboarding@resend.dev>';
  const outbox = join(dataDir, 'outbox');
  if (transport === 'file') mkdirSync(outbox, { recursive: true });

  async function send({ to, subject, text, html, purpose, userId }) {
    let ok = false; let error = null;
    try {
      if (transport === 'resend') {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST', signal: AbortSignal.timeout(15000),
          headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
          body: JSON.stringify({ from, to: [to], subject, text, html }),
        });
        ok = response.ok;
        if (!ok) error = `HTTP ${response.status} ${(await response.text()).slice(0, 200)}`;
      } else if (transport === 'file') {
        writeFileSync(join(outbox, `${Date.now()}-${purpose}-${Math.random().toString(36).slice(2)}.json`), JSON.stringify({ to, subject, text }));
        ok = true;
      } else {
        error = "Service d'e-mail non configuré (RESEND_API_KEY manquant).";
      }
    } catch (e) { error = e.message; }
    await db.emailLog({ userId, purpose, ok, error });
    if (!ok) log(`[3abd] e-mail « ${purpose} » non envoyé : ${error}`);
    return { ok, error };
  }

  const layout = (title, body, link, cta) => ({
    text: `${title}\n\n${body}\n\n${cta} : ${link}\n\nSi tu n'es pas à l'origine de cette demande, ignore cet e-mail.\n— 3abd`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1b3035"><h2 style="color:#183138">${title}</h2><p>${body}</p><p><a href="${link}" style="display:inline-block;background:#235a53;color:#fff;padding:12px 18px;border-radius:9px;text-decoration:none;font-weight:bold">${cta}</a></p><p style="font-size:12px;color:#71827d">Si le bouton ne marche pas, copie ce lien : ${link}</p><p style="font-size:12px;color:#71827d">Si tu n'es pas à l'origine de cette demande, ignore cet e-mail.</p></div>`,
  });

  return {
    transport,
    configured: transport !== 'none',
    sendVerification: (to, link, userId) => send({ to, subject: 'Confirme ton adresse e-mail · 3abd', purpose: 'verify', userId, ...layout('Bienvenue sur 3abd', 'Confirme ton adresse pour activer ton compte et recevoir tes crédits de bienvenue. Ce lien est valable 24 heures et ne sert qu’une fois.', link, 'Confirmer mon adresse') }),
    sendReset: (to, link, userId) => send({ to, subject: 'Réinitialise ton mot de passe · 3abd', purpose: 'reset', userId, ...layout('Mot de passe oublié', 'Ce lien permet de choisir un nouveau mot de passe. Il est valable 1 heure et ne sert qu’une fois. Tes autres sessions seront fermées.', link, 'Choisir un nouveau mot de passe') }),
  };
}
