// Fichiers à joindre : copie du PDF dans le Chrome de l'agent (service « browser »)
// puis dépôt dans le champ fichier de la page, via le protocole DevTools (CDP).
// Le dépôt passe par 3abd, pas par le modèle : le fichier déposé est exactement celui du dossier.
import { basename } from 'node:path';

export function isBasicGoogleConsent(url, text = '') {
  if (!/^https:\/\/accounts\.google\.com\/signin\/oauth\//i.test(url)) return false;
  const body = String(text).slice(0, 3000);
  const section = body.match(/Google autorisera[\s\S]*?ces informations sur vous([\s\S]*?)(?:Consultez|Pour apporter|En savoir plus|Annuler|Continuer)/i)?.[1];
  if (!section) return false;
  const lines = section.split('\n').map(line => line.trim()).filter(Boolean);
  if (!lines.some(line => /^(?:Nom et photo de profil|Name and profile picture)$/i.test(line)) || !lines.some(line => /^(?:Adresse e-mail|Email address)$/i.test(line))) return false;
  const other = lines.filter(line => !/^(?:Nom et photo de profil|Name and profile picture|Adresse e-mail|Email address)$/i.test(line) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(line));
  return other.length <= 1; // le nom du compte ; toute permission supplémentaire reste à valider
}

export function googleInterventionFromPage(url, text = '') {
  if (!/^https:\/\/accounts\.google\.com\//i.test(url)) return null;
  const body = String(text).slice(0, 3000);
  if (/\/challenge(?:\/|\?|$)/i.test(url) || /confirmez qu.il s.agit bien de vous|vérifiez votre (?:google|téléphone)|confirm it.s you|check your (?:phone|device)/i.test(body)) {
    const number = body.match(/(?:appuyez sur|tap|press|choisissez|select)\s+(\d{2})\b/i)?.[1];
    return { type: 'prise_de_main', message: number
      ? `Google attend ta confirmation sur ton téléphone : appuie sur ${number}, puis reviens ici et rends la main à l’agent.`
      : 'Google attend une confirmation sur ton téléphone. Valide-la, puis reviens ici et rends la main à l’agent.' };
  }
  if (/\/signin\/oauth\//i.test(url) && /Google autorisera[\s\S]*?ces informations sur vous/i.test(body)) {
    if (isBasicGoogleConsent(url, body)) return null;
    return { type: 'prise_de_main', message: 'Google demande ton accord pour connecter le portail. Lis les informations affichées, puis clique sur « Continuer » si tu es d’accord. Reviens ensuite ici et rends la main à l’agent.' };
  }
  return null;
}

export function createBrowserFiles({ filesUrl, token, cdpUrl, filesDir = '/data/files', fetchImpl = fetch, WebSocketImpl = globalThis.WebSocket }) {
  const enabled = Boolean(filesUrl && token && cdpUrl);

  async function upload(name, buffer) {
    const response = await fetchImpl(`${filesUrl.replace(/\/$/, '')}/files/${encodeURIComponent(name)}`, {
      method: 'PUT', body: buffer, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/pdf' },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`copie du fichier refusée (HTTP ${response.status} ${await response.text()})`);
    return `${filesDir}/${name}`;
  }

  function cdpSession(wsUrl) {
    const socket = new WebSocketImpl(wsUrl);
    let id = 0; const pending = new Map();
    const opened = new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('connexion CDP impossible')); });
    socket.onmessage = message => {
      const data = JSON.parse(typeof message.data === 'string' ? message.data : Buffer.from(message.data).toString());
      if (data.id && pending.has(data.id)) {
        const { resolve, reject, timer } = pending.get(data.id); pending.delete(data.id); clearTimeout(timer);
        data.error ? reject(new Error(data.error.message)) : resolve(data.result);
      }
    };
    return {
      async send(method, params = {}, sessionId) {
        await opened;
        return new Promise((resolve, reject) => {
          const callId = ++id;
          const timer = setTimeout(() => { if (pending.delete(callId)) reject(new Error(`CDP ${method} : délai dépassé`)); }, 15000);
          pending.set(callId, { resolve, reject, timer });
          socket.send(JSON.stringify({ id: callId, method, params, ...(sessionId ? { sessionId } : {}) }));
        });
      },
      close: () => socket.close(),
    };
  }

  async function browserSession() {
    if (!enabled) throw new Error('Navigateur de la machine indisponible.');
    const response = await fetchImpl(`${cdpUrl.replace(/\/$/, '')}/json/version`, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Connexion au navigateur impossible.');
    const info = await response.json();
    if (!info.webSocketDebuggerUrl) throw new Error('Navigateur non prêt.');
    return cdpSession(info.webSocketDebuggerUrl);
  }

  // Ouvre la page Google dans le Chrome persistant de l'étudiant. Aucun identifiant ne passe par 3abd.
  async function openGoogle() {
    const cdp = await browserSession();
    try {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'https://accounts.google.com/ServiceLogin' });
      await cdp.send('Target.activateTarget', { targetId });
    } finally { cdp.close(); }
  }

  // Lecture limitée aux écrans Google ; seul le type d'action et le nombre à confirmer sortent de cette fonction.
  async function readGooglePages() {
    if (!enabled) return [];
    const cdp = await browserSession();
    try {
      const { targetInfos = [] } = await cdp.send('Target.getTargets');
      const pages = [];
      for (const target of targetInfos.filter(t => t.type === 'page' && /^https:\/\/accounts\.google\.com\//i.test(t.url || '')).reverse()) {
        if (!/\/challenge(?:\/|\?|$)|\/signin\/oauth\//i.test(target.url)) continue;
        let sessionId;
        try {
          ({ sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true }));
          const result = await cdp.send('Runtime.evaluate', { expression: 'document.body?.innerText || ""', returnByValue: true }, sessionId);
          pages.push({ url: target.url, text: result?.result?.value || '' });
        } finally { if (sessionId) await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {}); }
      }
      return pages;
    } finally { cdp.close(); }
  }
  async function googleIntervention() {
    for (const page of await readGooglePages()) {
      const action = googleInterventionFromPage(page.url, page.text);
      if (action) return action;
    }
    return null;
  }
  // Empreinte des onglets ouverts (adresse et titre, sans lire le contenu) : sert à voir qu'une page a changé.
  async function pagesSignature() {
    if (!enabled) return null;
    const cdp = await browserSession();
    try {
      const { targetInfos = [] } = await cdp.send('Target.getTargets');
      return targetInfos.filter(t => t.type === 'page' && !/^(?:devtools|chrome|about):/i.test(t.url || '')).map(t => `${t.url}\u0000${t.title || ''}`).sort().join('\n');
    } finally { cdp.close(); }
  }
  // Lecture d'une page dans un onglet en arrière-plan du navigateur de l'étudiant (sites interactifs ou
  // réservés aux membres connectés). L'onglet est fermé ensuite ; rien n'est cliqué ni saisi.
  async function readPage(url) {
    if (!enabled) throw new Error('Navigateur de l’étudiant indisponible.');
    const cdp = await browserSession();
    let targetId; let sessionId;
    try {
      ({ targetId } = await cdp.send('Target.createTarget', { url, background: true }));
      ({ sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true }));
      for (let i = 0; i < 40; i++) {
        await new Promise(resolve => setTimeout(resolve, 500));
        const state = await cdp.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true }, sessionId).catch(() => null);
        if (state?.result?.value === 'complete') break;
      }
      await new Promise(resolve => setTimeout(resolve, 1500)); // contenu chargé après coup (listes d'offres)
      const expression = `(() => ({ url: location.href, titre: document.title, texte: document.body ? document.body.innerText.slice(0, 20000) : '',
        liens: [...document.querySelectorAll('a[href]')].slice(0, 600).map(a => ({ texte: (a.innerText || a.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 120), url: a.href })).filter(l => l.texte && /^https?:/.test(l.url)).slice(0, 150),
        jsonld: [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0, 10).map(s => s.textContent) }))()`;
      const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
      return result?.result?.value || null;
    } finally {
      if (sessionId) await cdp.send('Target.detachFromTarget', { sessionId }).catch(() => {});
      if (targetId) await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
      cdp.close();
    }
  }
  async function basicGoogleConsent() { return (await readGooglePages()).some(page => isBasicGoogleConsent(page.url, page.text)); }

  // Vérifie seulement la destination d'un onglet temporaire ; ne lit ni cookies, ni page, ni adresse du compte.
  async function checkGoogle() {
    const cdp = await browserSession();
    let targetId;
    try {
      ({ targetId } = await cdp.send('Target.createTarget', { url: 'https://myaccount.google.com/' }));
      let previous = '';
      let stable = 0;
      for (let attempt = 0; attempt < 10; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const targets = await cdp.send('Target.getTargets');
        const current = targets.targetInfos?.find(target => target.targetId === targetId)?.url || '';
        stable = current && current === previous ? stable + 1 : 0;
        if (current.startsWith('https://myaccount.google.com/') && stable >= 2) return { ready: true };
        if (/^https:\/\/accounts\.google\.com\/(?:v\d+\/)?(?:signin|ServiceLogin)/i.test(current) && stable >= 2) return { ready: false };
        previous = current;
      }
      return { ready: false, uncertain: true };
    } finally {
      if (targetId) await cdp.send('Target.closeTarget', { targetId }).catch(() => {});
      cdp.close();
    }
  }

  // Trouve le champ fichier le plus probable pour un CV, y compris dans les cadres de même origine.
  const FIND_INPUT = `(() => {
    const docs = [document];
    for (const frame of document.querySelectorAll('iframe')) { try { if (frame.contentDocument) docs.push(frame.contentDocument); } catch {} }
    const inputs = docs.flatMap(d => [...d.querySelectorAll('input[type=file]')]).filter(i => !i.disabled);
    const hint = (__HINT__ || '').toLowerCase();
    const describe = i => [i.name, i.id, i.accept, i.getAttribute('aria-label'), i.closest('label')?.textContent,
      i.labels && [...i.labels].map(l => l.textContent).join(' '), i.parentElement?.textContent?.slice(0, 200)].join(' ').toLowerCase();
    const score = i => { const t = describe(i); let s = 0;
      if (/cv|resume|résumé|curriculum/.test(t)) s += 5; if (/pdf/.test(t)) s += 1; if (/lettre|cover|motivation|photo/.test(t)) s -= 4;
      if (hint && t.includes(hint)) s += 3; return s; };
    inputs.sort((a, b) => score(b) - score(a));
    return inputs[0] || null;
  })()`;

  async function pickPage(pageUrl) {
    const list = await (await fetchImpl(`${cdpUrl.replace(/\/$/, '')}/json/list`, { signal: AbortSignal.timeout(10000) })).json();
    const pages = list.filter(t => t.type === 'page' && !/^(devtools|chrome|about):/.test(t.url));
    return pages.find(t => pageUrl && t.url === pageUrl) || pages[0] || null;
  }
  async function hasPage(pageUrl) { return Boolean(pageUrl && (await pickPage(pageUrl))?.url === pageUrl); }

  // Dépose le fichier (chemin sur la machine du Chrome) dans le meilleur champ fichier de la page.
  async function attach({ path, pageUrl, hint }) {
    const target = await pickPage(pageUrl);
    if (!target) throw new Error('aucune page ouverte dans le navigateur de l’agent');
    const cdp = cdpSession(target.webSocketDebuggerUrl);
    try {
      const found = await cdp.send('Runtime.evaluate', { expression: FIND_INPUT.replace('__HINT__', JSON.stringify(hint || '')) });
      const objectId = found?.result?.objectId;
      if (!objectId) throw new Error('aucun champ de dépôt de fichier sur la page');
      try { await cdp.send('DOM.setFileInputFiles', { files: [path], objectId }); }
      catch (cause) {
        // Une réponse CDP perdue n'indique pas si l'événement change a été traité.
        const error = new Error(`sélection du fichier non confirmée (${cause.message})`);
        error.code = 'FILE_SELECTION_UNCERTAIN'; error.fileName = basename(path); error.pageUrl = target.url;
        throw error;
      }
      // Le site peut remplacer le champ dès son événement "change". L'ancien
      // objectId devient alors invalide, même si la sélection a abouti.
      try {
        const check = await cdp.send('Runtime.callFunctionOn', { objectId, functionDeclaration: 'function () { return this.files && this.files[0] ? this.files[0].name : null; }', returnByValue: true });
        if (check?.result?.value) return { name: check.result.value, pageUrl: target.url, verified: true };
      } catch { /* sélection faite, état du nouveau formulaire à vérifier par l'agent */ }
      return { name: basename(path), pageUrl: target.url, verified: false };
    } finally { cdp.close(); }
  }

  // Le mot de passe reste côté serveur : il n'entre jamais dans le prompt du modèle.
  async function fillPassword({ pageUrl, password, index = 0 }) {
    if (!Number.isSafeInteger(index) || index < 0 || index > 2) throw new Error('Champ de mot de passe invalide.');
    const target = await pickPage(pageUrl);
    if (!target || target.url !== pageUrl) throw new Error('La page du portail a changé. Observe-la à nouveau.');
    const cdp = cdpSession(target.webSocketDebuggerUrl);
    try {
      const expression = `(() => { const fields = [...document.querySelectorAll('input[type=password]')].filter(x => !x.disabled && x.getClientRects().length); const field = fields[${index}]; if (!field) return false; field.focus(); field.select(); return document.activeElement === field; })()`;
      const focused = await cdp.send('Runtime.evaluate', { expression, returnByValue: true });
      if (focused?.result?.value !== true) throw new Error('Champ de mot de passe introuvable.');
      await cdp.send('Input.insertText', { text: password });
      const count = await cdp.send('Runtime.evaluate', { expression: `document.activeElement?.type === 'password' ? document.activeElement.value.length : -1`, returnByValue: true });
      if (count?.result?.value !== password.length) throw new Error('Le mot de passe n’a pas été confirmé dans le champ.');
      return { filled: true, pageUrl, index };
    } finally { cdp.close(); }
  }

  return { enabled, upload, attach, fillPassword, hasPage, openGoogle, checkGoogle, googleIntervention, basicGoogleConsent, pagesSignature, readPage };
}
