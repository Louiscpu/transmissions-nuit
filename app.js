import * as C from './coffre.js';
import * as T from './tri.js';
import * as D from './dictee.js';
import { phrases, styler, extraireRappels } from './phrases.js';

const app = document.getElementById('app'), avisEl = document.getElementById('avis');
const VERROU_MS = 30 * 60e3;
let reglages, nuit, rappels = [], brouillon = null, pdf = null, dernier = Date.now(), sansDirect = false, avant = null;

// Construit des éléments sans jamais interpréter le texte dicté comme du code.
function h(tag, props = {}, ...enfants) {
  const [t, ...cl] = tag.split('.'), e = document.createElement(t);
  if (cl.length) e.className = cl.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !['list', 'form'].includes(k)) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...enfants.flat(Infinity).filter(x => x != null && x !== false)); return e;
}
const svg = (d, cl = '') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', cl); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const I = { micro: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', reg: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4' };
let tAvis; function avis(m, long) { avisEl.textContent = m; avisEl.className = 'vu'; clearTimeout(tAvis); tAvis = setTimeout(() => avisEl.className = '', long ? 7000 : 2600); }
const montrer = (...e) => { D.arreter(); app.replaceChildren(...e.filter(Boolean)); window.scrollTo(0, 0); };
const maintenant = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const hh = t => t.replace(':', ' h ');
const auto = z => { z.style.height = 'auto'; z.style.height = z.scrollHeight + 2 + 'px'; };
const ascii = s => /^[\x21-\x7e]+$/.test(s);

const vide = id => ({ id, adg: '', debut: { heure: '21:00', r: {} }, fin: { heure: '06:30', r: {} }, entrees: [] });
const garder = async (nom, v) => { try { await C.ecrire(nom, v); return true; } catch (e) { console.error(e); avis('Enregistrement impossible. Ne ferme pas l’appli et réessaie.', 1); return false; } };
const sauverNuit = async () => { pdf = null; const ok = await garder('nuit:' + nuit.id, nuit); preparer(); return ok; };
let tB; const sauverBrouillon = (vite) => { clearTimeout(tB); const f = () => C.estOuvert() && garder('brouillon', brouillon); if (vite) return f(); tB = setTimeout(f, 400); };
const ouvrirNuit = async id => { nuit = await C.lire('nuit:' + id) || vide(id); pdf = null; };
const triees = () => [...nuit.entrees].sort((a, b) => T.rang(a.heure) - T.rang(b.heure));
const plein = b => T.RUBRIQUES.some(k => b.r[k]?.trim());
const commencee = n => !!(n.commence || n.entrees.length || plein(n.debut) || plein(n.fin));

// ---------- Entrée ----------
function champ(nom, props, aide) { const i = h('input', { autocomplete: 'off', autocapitalize: 'off', spellcheck: false, ...props }); return { i, e: h('label.champ', {}, h('span', {}, nom), i, aide && h('small', {}, aide)) }; }
const secret = (nom, aide, p = {}) => champ(nom, { type: 'password', ...p }, aide);
const formulaire = (titre, texte, champs, bouton, action, ...plus) => {
  const err = h('p.erreur', { role: 'alert' }), b = h('button.plein', { type: 'submit' }, bouton);
  return h('form.accueil', { onsubmit: async e => { e.preventDefault(); if (b.disabled) return; err.textContent = ''; b.disabled = true; try { await action(); } catch (x) { err.textContent = x.message; } b.disabled = false; } },
    h('h1', {}, titre), texte && h('p', {}, texte), champs.map(c => c.e), err, b, ...plus);
};
const verifCode = (a, b) => { if (a.length < 6) throw new Error('Le code doit faire au moins 6 caractères.'); if (a !== b) throw new Error('Les deux codes sont différents.'); };
const verifPdf = p => { if (p.length < 8) throw new Error('Le mot de passe du PDF doit faire au moins 8 caractères.'); if (!ascii(p)) throw new Error('Mot de passe du PDF : sans accent ni espace, pour s’ouvrir sur tous les ordinateurs.'); };

const verifMail = m => { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) throw new Error('Vérifie l’adresse mail.'); };
const caseDirecte = v => { const i = h('input', { type: 'checkbox', checked: v }); return { i, e: h('label.coche', {}, i, h('span', {}, 'Écouter dès le premier appui', h('small', {}, 'La voix, noms compris, peut passer par Apple. Sans cette case, elle touche aussi le micro du clavier.'))) }; };

function installation() {
  const nom = champ('Son nom', { autocapitalize: 'words' }), mail = champ('Son mail de travail', { type: 'email', inputMode: 'email' });
  const c1 = secret('Code d’ouverture', '6 chiffres ou plus. S’il est oublié, tout est perdu.', { inputMode: 'numeric' }), c2 = secret('Répète le code', '', { inputMode: 'numeric' });
  const p = champ('Mot de passe des PDF', { type: 'text' }, '8 caractères ou plus. Il sera demandé pour ouvrir le PDF sur l’ordinateur.'), d = caseDirecte(true);
  montrer(formulaire('Transmissions de nuit', 'À remplir une seule fois.', [nom, mail, c1, c2, p, ...(D.possible ? [d] : [])], 'C’est prêt', async () => {
    if (!nom.i.value.trim()) throw new Error('Indique son nom.');
    verifMail(mail.i.value.trim()); verifCode(c1.i.value, c2.i.value); if (!/^\d+$/.test(c1.i.value)) throw new Error('Le code ne doit contenir que des chiffres.'); verifPdf(p.i.value);
    await C.creer(c1.i.value); clavierChiffres(true); navigator.storage?.persist?.().catch(() => {});
    reglages = { cadre: nom.i.value.trim(), mail: mail.i.value.trim(), mdp: p.i.value, dictee: d.i.checked ? 'directe' : 'clavier', sauve: null, depuis: Date.now() };
    if (await garder('reglages', reglages)) await entrer();
  }, h('button.lien', { type: 'button', onclick: restauration }, 'J’ai déjà une sauvegarde')));
}
// Seule information non chiffrée : afficher ou non le clavier à chiffres.
const clavierChiffres = v => { try { if (v === undefined) return localStorage.chiffres === '1'; localStorage.chiffres = v ? '1' : '0'; } catch { return false; } };
function restauration() {
  const f = champ('Fichier de sauvegarde', { type: 'file' }), ph = secret('Phrase de sauvegarde'), c1 = secret('Nouveau code d’ouverture'), c2 = secret('Répète le code');
  montrer(formulaire('Restaurer', '', [f, ph, c1, c2], 'Restaurer', async () => {
    if (!f.i.files[0]) throw new Error('Choisis le fichier de sauvegarde.');
    verifCode(c1.i.value, c2.i.value); await C.restaurer(await f.i.files[0].text(), ph.i.value, c1.i.value); clavierChiffres(/^\d+$/.test(c1.i.value)); await entrer();
  }, h('button.lien', { type: 'button', onclick: installation }, 'Retour')));
}
function codeOuverture() {
  const c = secret('Code d’ouverture', '', { autocomplete: 'current-password', inputMode: clavierChiffres() ? 'numeric' : 'text' }); let rates = 0;
  montrer(formulaire('Transmissions', '', [c], 'Ouvrir', async () => {
    if (rates > 3) await new Promise(r => setTimeout(r, Math.min(30, 2 ** (rates - 3)) * 1000));
    if (!await C.deverrouiller(c.i.value)) { rates++; c.i.value = ''; throw new Error('Code incorrect.'); }
    await entrer();
  }));
  c.i.focus(); mettreAJour();
}
async function entrer() {
  dernier = Date.now(); reglages = await C.lire('reglages'); rappels = await C.lire('rappels') || []; brouillon = await C.lire('brouillon');
  if (brouillon && !brouillon.texte?.trim()) brouillon = null;
  await ouvrirNuit(brouillon?.nuit || T.idNuit());
  if (brouillon) await ranger(brouillon); // dictée coupée : elle est rangée, rien n'est perdu
  if (nuit.id !== T.idNuit()) await ouvrirNuit(T.idNuit());
  ecran();
}
async function verrouiller() {
  if (!C.estOuvert()) return;
  D.arreter(); clearTimeout(tB); if (tN) { clearTimeout(tN); tN = 0; await sauverNuit(); } if (brouillon) await sauverBrouillon(true);
  await C.verrouiller(); nuit = reglages = brouillon = pdf = avant = null; rappels = []; codeOuverture();
}

// ---------- PDF toujours prêt ----------
let tour = 0;
const boutonEnvoyer = () => h('button.plein.envoyer', { disabled: true, onclick: envoyer }, 'Envoyer');
function majEnvoi() { app.querySelectorAll('.envoyer').forEach(b => { b.disabled = !pdf; }); }
async function preparer() {
  const moi = ++tour, n = nuit; majEnvoi(); if (!n || !commencee(n)) return;
  try { const o = await (await import('./pdf.js')).creerPdf(n, reglages.cadre, reglages.mdp); if (moi !== tour || nuit !== n) return; pdf = new File([o], `Transmissions ${n.id}.pdf`, { type: 'application/pdf' }); majEnvoi(); }
  catch (e) { console.error(e); avis('Le PDF n’a pas pu être créé.', 1); }
}
async function envoyer() {
  const f = pdf, n = nuit; if (!f) return;
  if (!reglages.mail) avis('Ajoute son mail de travail dans les réglages.', 1); else navigator.clipboard?.writeText(reglages.mail).then(() => avis('Adresse copiée : colle-la dans « À ».', 1)).catch(() => {});
  if (await partager(f)) { n.envoye = Date.now(); await garder('nuit:' + n.id, n); }
}
async function partager(f) {
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const u = URL.createObjectURL(f), a = h('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60e3); return true;
}

// ---------- La page ----------
let tN = 0; const sauverBientot = () => { pdf = null; majEnvoi(); clearTimeout(tN); tN = setTimeout(() => { tN = 0; sauverNuit(); }, 400); };
let zone, micro, etat, parle = false, attente = false;
function ecran() {
  parle = attente = false;
  zone = h('textarea.parole', { 'aria-label': 'Ce que tu dis', rows: 1, hidden: true, oninput: () => { if (brouillon) { brouillon.texte = zone.value; auto(zone); sauverBrouillon(); } } });
  micro = h('button.gros', { 'aria-label': 'Parler', onclick: appui }, svg(I.micro)); etat = h('p', { role: 'status' }, 'Appuie et parle');
  montrer(h('div.reglages', {}, h('button.rond', { 'aria-label': 'Réglages et anciennes nuits', onclick: pageReglages }, svg(I.reg))),
    h('main.page', {}, h('div.centre', {}, micro, etat), zone, h('div', { id: 'rappels' }), h('div', { id: 'oubli' }),
      h('div.duo.actions', {}, h('button.creux', { onclick: () => commencee(nuit) ? apercu() : avis('Rien n’a encore été dit.') }, 'Aperçu'), boutonEnvoyer())));
  dessinerRappels(); pdf ? majEnvoi() : preparer(); nuitOubliee();
}
async function nuitOubliee() {
  const n = nuit; if (commencee(n)) return;
  const id = (await C.noms('nuit:')).map(k => k.slice(5)).filter(k => k < n.id).sort().at(-1), v = id && await C.lire('nuit:' + id), o = document.getElementById('oubli');
  if (v && commencee(v) && !v.envoye && nuit === n && o) o.replaceChildren(h('button.lien.bas', { onclick: async () => { await ouvrirNuit(id); apercu(); } }, `${T.dates(id).court} : pas encore envoyée`));
}
function direct() { return D.possible && reglages.dictee === 'directe' && !sansDirect; }
function appui() {
  if (attente) return;
  if (parle) return finir();
  parle = true; brouillon = { nuit: nuit.id, texte: '', heure: maintenant() }; zone.value = ''; zone.hidden = false; zone.readOnly = direct(); auto(zone);
  micro.classList.add('ecoute'); micro.setAttribute('aria-label', 'J’ai fini');
  if (direct()) ecouter(); else { etat.textContent = 'Parle avec le micro du clavier, puis appuie ici'; zone.focus({ preventScroll: true }); }
}
function ecouter() {
  etat.textContent = 'J’écoute. Appuie quand tu as fini.'; const z = zone;
  D.demarrer(z, { change: () => { if (!brouillon) return; brouillon.texte = z.value; auto(z); dernier = Date.now(); sauverBrouillon(); },
    fin: () => { if (z.isConnected && parle) attente ? traiter() : finir(); },
    echec: () => { if (!z.isConnected || !parle) return; sansDirect = true; z.readOnly = false; etat.textContent = 'Touche le texte, parle avec le micro du clavier, puis appuie ici'; } });
}
function finir() {
  attente = true; etat.textContent = 'Je range…';
  if (!D.enCours()) return traiter();
  D.arreter(); const z = zone; setTimeout(() => { if (z.isConnected && attente) traiter(); }, 1500);
}
async function traiter() {
  if (!attente) return; attente = false; parle = false; zone.blur();
  const b = brouillon; b.texte = zone.value; let mot = 'Je n’ai rien entendu';
  if (b.texte.trim()) { mot = await ranger(b); if (!mot) { zone.readOnly = false; micro.classList.remove('ecoute'); parle = true; etat.textContent = 'Pas enregistré. Appuie pour réessayer.'; return; } } else { brouillon = null; await sauverBrouillon(true); }
  ecran(); etat.textContent = mot; const e = etat; setTimeout(() => { if (e.isConnected && !parle) e.textContent = 'Appuie et parle'; }, 5000);
}

// Range une dictée entière. Renvoie le message à afficher, ou rien si l'enregistrement a échoué.
async function ranger(b) {
  const copie = structuredClone(nuit), copieR = structuredClone(rappels), h0 = b.heure || maintenant(), mots = [];
  if (/^\s*(?:annule|efface|supprime)[sr]?(?: (?:ca|tout ca|la derniere(?: phrase)?|ce que (?:je viens de|j'ai) (?:dire|dit)))?[\s.!]*$/.test(T.norm(b.texte))) {
    if (!avant || avant.nuit.id !== nuit.id) mots.push('Rien à annuler'); else { nuit = avant.nuit; rappels = avant.rappels; avant = null; mots.push('Dernière phrase annulée'); }
  } else {
    const ex = extraireRappels(b.texte, new Date());
    for (const x of ex.rappels) { rappels.push({ id: crypto.randomUUID(), ...x, fait: false }); mots.push(`Rappel à ${hh(heureDe(x.quand))}`); }
    if (ex.reste.trim()) {
      const t = T.trier(phrases(ex.reste), h0, nuit.entrees);
      if (t.type === 'adg') { nuit.adg = t.adg; mots.unshift('ADG noté'); }
      else if (t.type === 'bilan') { const c = nuit[t.quel]; if (!plein(c)) c.heure = h0; for (const [k, v] of Object.entries(t.r)) c.r[k] = [c.r[k]?.trim(), v].filter(Boolean).join(' '); mots.unshift(t.quel === 'debut' ? 'Bilan de début noté' : 'Bilan de fin noté'); }
      else if (t.type === 'solution') { const e = nuit.entrees.find(x => x.id === t.id); e.resultats = [e.resultats, styler(t.texte)].filter(Boolean).join(' '); e.fait = true; rappels.forEach(x => { if (x.evt === e.id) x.fait = true; }); mots.unshift('Ajouté à l’absence'); }
      else for (const e of t.evts) {
        const n = { id: crypto.randomUUID(), ...e, faits: styler(e.faits), actions: styler(e.actions), resultats: styler(e.resultats) }; nuit.entrees.push(n); mots.unshift(`Noté${n.service ? ' : ' + n.service : ''}`);
        for (const x of rappels.slice(-ex.rappels.length || rappels.length)) if (/^(?:l'|le |la |les |lui )(?:\S+(?:er|ir|re))\b/i.test(x.texte) && !x.texte.includes(' : ')) x.texte += ' : ' + n.faits; // « l'appeler » : on dit qui
        if (n.aGerer && !ex.rappels.length) rappels.push({ id: crypto.randomUUID(), evt: n.id, quand: extraireRappels('rappelle-moi', new Date()).rappels[0].quand, texte: n.faits, fait: false });
        else if (n.aGerer) rappels.at(-1).evt = n.id;
      }
    }
    avant = { nuit: copie, rappels: copieR };
  }
  const ok = await sauverNuit() && await garder('rappels', rappels);
  if (!ok) { nuit = copie; rappels = copieR; return ''; }
  brouillon = null; await sauverBrouillon(true); return [...new Set(mots)].join('. ') || 'Noté';
}

// ---------- Rappels ----------
const heureDe = q => { const d = new Date(q); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function dessinerRappels() {
  const z = document.getElementById('rappels'); if (!z) return; const now = Date.now(), l = rappels.filter(r => !r.fait).sort((a, b) => a.quand - b.quand);
  z.replaceChildren(...l.map(r => h('button', { className: 'rappel' + (r.quand <= now ? ' du' : ''), 'aria-label': `C’est fait : ${r.texte}`, onclick: async () => {
    r.fait = true; const e = r.evt && nuit.entrees.find(x => x.id === r.evt); if (e) { e.fait = true; await sauverNuit(); } await garder('rappels', rappels); dessinerRappels(); } }, h('i', {}), h('span', {}, h('b', {}, hh(heureDe(r.quand))), ' ', r.texte))));
}

// ---------- Aperçu : la feuille elle-même se corrige au doigt ----------
function apercu() {
  const txt = (o, k, cl, ok) => { const e = h('span', { className: cl || '', contentEditable: 'plaintext-only', spellcheck: false, oninput: () => { const v = e.textContent.replace(/\s+/g, ' ').trim(); if (!ok || ok(v)) { o[k] = v; sauverBientot(); } }, onblur: () => { if (ok && !ok(e.textContent.trim())) e.textContent = o[k]; } }, o[k] || ''); return e; };
  const heureOk = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v), vide = t => h('p.rien', {}, t);
  const bilan = (t, b) => { const r = T.RUBRIQUES.filter(k => b.r[k]?.trim()); return [h('h2', {}, t), r.length ? r.map(k => h('p', {}, h('b', {}, k + ' : '), txt(b.r, k))) : vide('Non renseigné')]; };
  const part = (t, s) => { const es = triees().filter(e => T.section(e.heure) === s); return [h('h2', {}, t), es.length ? es.map(e => h('div.fait', {}, h('p', {}, txt(e, 'heure', 'h', heureOk), ' ', txt(e, 'service', 'sv')), h('p', {}, txt(e, 'faits')), e.actions && h('p', {}, h('b', {}, 'Actions : '), txt(e, 'actions')), e.resultats ? h('p', {}, h('b', {}, 'Résultats : '), txt(e, 'resultats')) : e.aGerer && !e.fait && h('p.att', {}, 'En attente'))) : vide('Rien')]; };
  const retour = async () => { clearTimeout(tN); tN = 0; nuit.entrees = nuit.entrees.filter(e => e.faits || e.actions || e.resultats); await sauverNuit(); if (nuit.id !== T.idNuit()) await ouvrirNuit(T.idNuit()); ecran(); };
  montrer(h('article.papier', {}, h('h1', {}, T.dates(nuit.id).long), h('p.rien', {}, 'Touche un texte pour le corriger. Efface-le pour le supprimer.'), nuit.adg && h('p', {}, h('b', {}, 'ADG : '), txt(nuit, 'adg')),
    bilan('Bilan de début de nuit', nuit.debut), part('Astreinte', 'astreinte'), part('Nuit', 'nuit'), bilan('Bilan de fin de nuit', nuit.fin)),
    h('div.duo.fixe', {}, h('button.creux', { onclick: retour }, 'Retour'), boutonEnvoyer()));
  pdf ? majEnvoi() : preparer();
}

// ---------- Réglages ----------
async function pageReglages() {
  const ids = (await C.noms('nuit:')).map(k => k.slice(5)).sort().reverse();
  const jours = Math.floor((Date.now() - (reglages.sauve || reglages.depuis)) / 864e5);
  const nom = champ('Nom du cadre', { value: reglages.cadre, autocapitalize: 'words' }), mdp = champ('Mot de passe des PDF', { value: reglages.mdp, type: 'text' }), mail = champ('Mail de travail', { value: reglages.mail || '', type: 'email', inputMode: 'email' }), dir = caseDirecte(reglages.dictee === 'directe');
  const a = secret('Code actuel'), c1 = secret('Nouveau code'), c2 = secret('Répète le nouveau code'), p1 = secret('Phrase de sauvegarde', '12 caractères ou plus. À garder ailleurs que dans le téléphone.'), p2 = secret('Répète la phrase');
  const bloc = (t, champs, bt, f, ...x) => { const e = formulaire('', '', champs, bt, f, ...x); e.className = 'bloc'; e.firstChild.remove(); return e; };
  let copie = null;
  const plier = (t, ...x) => h('details', {}, h('summary', {}, t), ...x);
  montrer(h('header', {}, h('h1', {}, 'Réglages'), h('button.creux.petit', { onclick: async () => { await ouvrirNuit(T.idNuit()); ecran(); } }, 'Fermer')), h('main', {},
    plier('Anciennes nuits', ids.length ? h('section', {}, ids.map(id => h('button.carte', { onclick: async () => { await ouvrirNuit(id); apercu(); } }, h('strong', {}, T.dates(id).long)))) : h('p.vide', {}, 'Aucune pour l’instant.')),
    plier('Sauvegarde', bloc('', [p1, p2], 'Préparer la sauvegarde', async () => {
      if (p1.i.value.length < 12) throw new Error('La phrase doit faire au moins 12 caractères.'); if (p1.i.value !== p2.i.value) throw new Error('Les deux phrases sont différentes.');
      copie = new File([await C.sauvegarde(p1.i.value)], `Sauvegarde transmissions ${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }); okCopie.hidden = false; avis('Prête. Touche « Enregistrer le fichier ».');
    }), h('p.aide', {}, reglages.sauve ? `Dernière sauvegarde : ${jours ? 'il y a ' + jours + ' jour' + (jours > 1 ? 's' : '') : 'aujourd’hui'}.` : 'Aucune sauvegarde. Si le téléphone est perdu, tout est perdu.')),
    plier('Nom, mail et PDF', bloc('', [nom, mail, mdp, ...(D.possible ? [dir] : [])], 'Enregistrer', async () => { if (!nom.i.value.trim()) throw new Error('Indique le nom du cadre.'); verifMail(mail.i.value.trim()); verifPdf(mdp.i.value); sansDirect = false; Object.assign(reglages, { cadre: nom.i.value.trim(), mail: mail.i.value.trim(), mdp: mdp.i.value, dictee: dir.i.checked ? 'directe' : 'clavier' }); pdf = null; if (await garder('reglages', reglages)) avis('Enregistré.'); preparer(); })),
    plier('Changer le code', bloc('', [a, c1, c2], 'Changer le code', async () => { verifCode(c1.i.value, c2.i.value); if (!await C.changerCode(a.i.value, c1.i.value)) throw new Error('Code actuel incorrect.'); clavierChiffres(/^\d+$/.test(c1.i.value)); [a, c1, c2].forEach(x => x.i.value = ''); avis('Code changé.'); })),
    h('button.creux.bas', { onclick: verrouiller }, 'Verrouiller maintenant')));
  const okCopie = h('button.plein', { hidden: true, onclick: async () => { if (await partager(copie)) { reglages.sauve = Date.now(); await garder('reglages', reglages); pageReglages(); } } }, 'Enregistrer le fichier');
  app.querySelector('form.bloc').append(okCopie);
}

// ---------- Vie de l'appli ----------
// Une nouvelle version ne s'installe que sur l'écran du code, jamais pendant une dictée.
let enreg; function mettreAJour() { if (enreg?.waiting && !C.estOuvert() && app.querySelector('input[autocomplete=current-password]')) { navigator.serviceWorker.addEventListener('controllerchange', () => { if (!C.estOuvert()) location.reload(); }, { once: true }); enreg.waiting.postMessage('installer'); } }
for (const e of ['pointerdown', 'keydown', 'input']) addEventListener(e, () => { dernier = Date.now(); }, true);
const surveiller = () => { if (C.estOuvert() && Date.now() - dernier > VERROU_MS && !D.enCours()) verrouiller(); };
setInterval(() => { surveiller(); if (C.estOuvert()) dessinerRappels(); }, 10e3);
document.addEventListener('visibilitychange', async () => {
  if (!C.estOuvert()) return;
  if (document.hidden) { if (tN) { clearTimeout(tN); tN = 0; garder('nuit:' + nuit.id, nuit); } if (brouillon) sauverBrouillon(true); app.classList.add('cache'); return; }
  app.classList.remove('cache'); surveiller(); if (C.estOuvert() && !parle && nuit && app.querySelector('.gros')) { if (nuit.id !== T.idNuit()) await ouvrirNuit(T.idNuit()); ecran(); }
});
if (location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').then(r => { enreg = r; r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', mettreAJour)); mettreAJour(); }).catch(console.error);
C.existe().then(x => x ? codeOuverture() : installation()).catch(() => montrer(h('div.accueil', {}, h('h1', {}, 'Stockage indisponible'), h('p', {}, 'Ouvre l’appli depuis son icône, hors navigation privée.'))));
