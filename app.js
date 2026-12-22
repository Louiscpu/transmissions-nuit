import * as C from './coffre.js';
import * as T from './tri.js';
import * as D from './dictee.js';
import { phrases, styler, extraireRappels } from './phrases.js';

const app = document.getElementById('app'), avisEl = document.getElementById('avis');
let reglages, nuit, rappels = [], brouillon = null, pdf = null, avant = null, partage = false, fermeture = null, jour = null; // jour : nuit choisie dans le calendrier, sinon celle en cours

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
const montrer = (...e) => { D.annuler(); document.body.classList.remove('parle', 'ecoute'); app.replaceChildren(...e.filter(Boolean)); window.scrollTo(0, 0); };
const maintenant = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const hh = t => t.replace(':', ' h ');
const auto = z => { z.style.height = 'auto'; z.style.height = z.scrollHeight + 2 + 'px'; };
const ascii = s => /^[\x21-\x7e]+$/.test(s);

const vide = id => ({ id, adg: '', debut: { heure: '21:00', r: {} }, fin: { heure: '06:30', r: {} }, entrees: [] });
const garder = async (nom, v) => { try { await C.ecrire(nom, v); return true; } catch (e) { console.error(e); avis('Enregistrement impossible. Ne ferme pas l’appli et réessaie.', 1); return false; } };
const sauverNuit = async () => { pdf = null; const ok = await garder('nuit:' + nuit.id, nuit); preparer(); return ok; };
let tB; const sauverBrouillon = (vite) => { clearTimeout(tB); const f = () => C.estOuvert() && garder('brouillon', brouillon); if (vite) return f(); tB = setTimeout(f, 400); };
const ouvrirNuit = async id => {
  nuit = await C.lire('nuit:' + id) || vide(id); pdf = null;
  // Fin oubliée : la nuit se ferme seule à 9 h, et c'est indiqué.
  const f = T.heureFin(id); if (nuit.hDebut && !nuit.hFin && Date.now() >= f && nuit.debutTs < f) { nuit.hFin = `${T.dates(id).au} à 09:00 (automatique)`; if (nuit.attend) nuit.attend = null; await garder('nuit:' + id, nuit); }
};
const triees = () => [...nuit.entrees].sort((a, b) => T.rang(a.heure) - T.rang(b.heure));
const plein = b => T.RUBRIQUES.some(k => b.r[k]?.trim());
const commencee = n => !!(n.commence || n.hDebut || n.hFin || n.entrees.length || plein(n.debut) || plein(n.fin));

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


function installation() {
  const nom = champ('Son nom', { autocapitalize: 'words' });
  const c1 = secret('Code d’ouverture', '6 chiffres ou plus. S’il est oublié, tout est perdu.', { inputMode: 'numeric' }), c2 = secret('Répète le code', '', { inputMode: 'numeric' });
  const p = champ('Mot de passe des PDF', { type: 'text' }, '8 caractères ou plus. Il sera demandé pour ouvrir le PDF sur l’ordinateur.');
  montrer(formulaire('Transmissions de nuit', 'À remplir une seule fois.', [nom, c1, c2, p], 'C’est prêt', async () => {
    if (!nom.i.value.trim()) throw new Error('Indique son nom.');
    verifCode(c1.i.value, c2.i.value); if (!/^\d+$/.test(c1.i.value)) throw new Error('Le code ne doit contenir que des chiffres.'); verifPdf(p.i.value);
    await C.creer(c1.i.value); clavierChiffres(c1.i.value.length); navigator.storage?.persist?.().catch(() => {});
    reglages = { cadre: nom.i.value.trim(), mdp: p.i.value, v: 7 };
    if (await garder('reglages', reglages)) await C.facePossible() ? proposerFace(c1.i.value) : await entrer();
  }));
}
// Seule information non chiffrée : le nombre de chiffres du code (clavier à chiffres, ouverture sans bouton).
const clavierChiffres = v => { try { if (v === undefined) return +localStorage.chiffres || 0; localStorage.chiffres = v; } catch { return false; } };
// Le code vient d'être tapé : on propose Face ID une seule fois.
function proposerFace(code) {
  const err = h('p.erreur', { role: 'alert' }), suite = async () => { reglages.face = true; await garder('reglages', reglages); await entrer(); };
  montrer(h('div.accueil', {}, h('h1', {}, 'Ouvrir avec Face ID ?'), h('p', {}, 'Le code reste utilisable à tout moment.'), err,
    h('button.plein.grand', { onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await C.activerFace(code); await suite(); } catch (x) { err.textContent = x.message; b.disabled = false; } } }, 'Activer Face ID'), h('button.lien.bas', { onclick: suite }, 'Garder seulement le code')));
}
async function codeOuverture() {
  const face = await C.faceActive(), c = secret('Code d’ouverture', '', { autocomplete: 'current-password', inputMode: clavierChiffres() ? 'numeric' : 'text' }); let rates = 0;
  const f = formulaire('Transmissions', '', [c], 'Ouvrir', async () => {
    const code = c.i.value; if (rates > 3) await new Promise(r => setTimeout(r, Math.min(30, 2 ** (rates - 3)) * 1000));
    if (!await C.deverrouiller(code)) { rates++; c.i.value = ''; throw new Error('Code incorrect.'); }
    clavierChiffres(/^\d+$/.test(code) ? code.length : 0); reglages = await C.lire('reglages');
    if (!face && !reglages.face && await C.facePossible()) proposerFace(code); else await entrer();
  });
  if (face) f.insertBefore(h('button.plein.grand', { type: 'button', onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await C.ouvrirFace(); await entrer(); } catch (x) { f.querySelector('.erreur').textContent = x.name === 'NotAllowedError' ? 'Face ID annulé. Réessaie ou tape le code.' : 'Face ID n’a pas marché. Tape le code.'; b.disabled = false; } } }, 'Ouvrir avec Face ID'), c.e);
  c.i.addEventListener('input', () => { const n = clavierChiffres(); if (n >= 6 && c.i.value.length === n) c.i.form.requestSubmit(); });
  montrer(f); if (!face) c.i.focus(); mettreAJour();
}
async function entrer() {
  reglages = await C.lire('reglages');
  if (reglages.v !== 7) { reglages.v = 7; for (const k of ['mail', 'lien', 'dictee', 'sauve', 'depuis']) delete reglages[k]; await garder('reglages', reglages); }
  rappels = await C.lire('rappels') || []; brouillon = await C.lire('brouillon');
  if (brouillon && !brouillon.texte?.trim()) brouillon = null;
  await ouvrirNuit(brouillon?.nuit || T.idNuit());
  if (brouillon) await ranger(brouillon); // dictée coupée : elle est rangée, rien n'est perdu
  if (nuit.id !== T.idNuit()) await ouvrirNuit(T.idNuit());
  jour = null; ecran();
}
function verrouiller() {
  if (!C.estOuvert()) return; app.classList.add('cache');
  return fermeture ??= (async () => {
    D.annuler(true); jour = null; clearTimeout(tB); if (tN) { clearTimeout(tN); tN = 0; await sauverNuit(); } if (brouillon) await sauverBrouillon(true);
    tour++; await C.verrouiller(); nuit = reglages = brouillon = pdf = avant = null; rappels = []; codeOuverture(); if (!document.hidden) app.classList.remove('cache');
  })().finally(() => { fermeture = null; });
}

// ---------- PDF toujours prêt ----------
let tour = 0;
const boutonEnvoyer = () => h('button.plein.envoyer', { disabled: true, onclick: confirmer }, 'Envoyer');
function majEnvoi() { app.querySelectorAll('.envoyer').forEach(b => { b.disabled = !pdf; }); }
async function preparer() {
  const moi = ++tour, n = nuit; majEnvoi(); if (!n || !app.querySelector('.envoyer')) return;
  try { const o = await (await import('./pdf.js')).creerPdf(n, reglages.cadre, reglages.mdp); if (moi !== tour || nuit !== n) return; pdf = new File([o], `Transmissions ${n.id}.pdf`, { type: 'application/pdf' }); majEnvoi(); }
  catch (e) { if (moi !== tour || !reglages) return; console.error(e); avis('Le PDF n’a pas pu être créé.', 1); }
}
// Toujours une deuxième question avant l'envoi.
function confirmer() {
  if (!pdf) return;
  const fond = h('div.voile', {}), oui = h('button.plein', { disabled: true }, 'Oui, envoyer'), fermer = () => fond.remove();
  fond.append(h('div.question', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Confirmer l’envoi' }, h('h2', {}, nuit.envoye ? 'Envoyer encore une fois ?' : 'Envoyer les transmissions ?'), h('p', {}, T.dates(nuit.id).long),
    nuit.envoye && h('p.aide', {}, `Déjà envoyées le ${new Date(nuit.envoye).toLocaleDateString('fr-FR')} à ${hh(heureDe(nuit.envoye))}.`), h('div.duo', {}, h('button.creux', { onclick: fermer }, 'Non'), oui)));
  app.append(fond); setTimeout(() => { oui.disabled = false; }, 700); // un double appui ne peut pas confirmer
  const n = nuit, f = pdf; oui.onclick = async () => { fermer(); if (await partager(f)) { n.envoye = Date.now(); if (C.estOuvert()) await garder('nuit:' + n.id, n); } };
}
async function partager(f) {
  if (navigator.canShare?.({ files: [f] })) { partage = true; try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } finally { partage = false; } }
  const u = URL.createObjectURL(f), a = h('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60e3); return true;
}

// ---------- La page ----------
let tN = 0; const sauverBientot = () => { pdf = null; majEnvoi(); clearTimeout(tN); tN = setTimeout(() => { tN = 0; sauverNuit(); }, 400); };
let zone, micro, etat, parle = false, attente = false;
const QUESTION = { debut: 'Raconte le bilan du début de nuit', fin: 'Raconte le bilan de fin de nuit' };
const invite = () => nuit.attend ? QUESTION[nuit.attend] : 'Appuie et parle';
// Mini calendrier : les 14 derniers jours, la nuit choisie est en couleur.
const idDe = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ouvrirCourante = () => ouvrirNuit(jour || T.idNuit());
function calendrier() {
  const j = new Date(); j.setHours(12, 0, 0, 0); const jours = Array.from({ length: 14 }, (_, i) => { const d = new Date(j); d.setDate(j.getDate() - 13 + i); return d; }), points = {};
  const e = h('nav.jours', { 'aria-label': 'Choisir la nuit' }, jours.map(d => { const id = idDe(d), ici = id === nuit.id; return h('button', { className: 'jour' + (ici ? ' ici' : ''), 'aria-label': d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), 'aria-pressed': String(ici), onclick: async () => { if (parle) return avis('Appuie d’abord sur le micro pour finir.'); jour = id === T.idNuit() ? null : id; await ouvrirCourante(); ecran(); } },
    h('span', {}, d.toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3)), h('strong', {}, String(d.getDate())), points[id] = h('i', {})); }));
  C.noms('nuit:').then(async l => { for (const k of l) { const p = points[k.slice(5)]; if (p) { const n = await C.lire(k); if (n && commencee(n)) p.className = 'oui'; } } }).catch(() => {});
  return e;
}
function ecran() {
  parle = attente = false;
  zone = h('textarea.parole', { 'aria-label': 'Ce que tu dis', rows: 1, hidden: true, onfocus: auClavier, oninput: () => { if (brouillon) { brouillon.texte = zone.value; auto(zone); sauverBrouillon(); } } });
  micro = h('button.gros', { 'aria-label': 'Parler', onclick: appui }, svg(I.micro)); etat = h('p.etat', { role: 'status' }, invite());
  const borne = (k, nom) => { const c = k === 'debut' ? 'hDebut' : 'hFin', v = nuit[c]; return h('button', { className: 'borne' + (v ? ' mis' : ''), onclick: () => marquer(k) }, h('strong', {}, nom), v && h('span', {}, v)); };
  const cal = calendrier();
  montrer(h('div.reglages', {}, h('p', { className: jour ? 'autre' : '' }, T.dates(nuit.id).court), h('button.rond', { 'aria-label': 'Réglages et anciennes nuits', onclick: pageReglages }, svg(I.reg))), cal,
    h('main.page', {}, h('div.duo', {}, borne('debut', 'Début de nuit'), borne('fin', 'Fin de nuit')), h('div.centre', {}, micro, etat, nuit.attend && h('button.lien', { onclick: passer }, 'Passer')), zone, h('div', { id: 'rappels' }), h('div', { id: 'oubli' }),
      h('button.creux.grand.actions', { onclick: () => { if (parle) return avis('Appuie d’abord sur le micro pour finir.'); apercu(); } }, 'Aperçu')));
  cal.scrollLeft = (cal.querySelector('.ici') || cal.lastChild).offsetLeft - cal.offsetLeft - cal.clientWidth / 2;
  dessinerRappels(); if (!jour) nuitOubliee();
}
// Début et Fin notent la date et l'heure, puis proposent le bilan.
async function marquer(k) {
  if (parle) return avis('Appuie d’abord sur le micro pour finir.');
  const c = k === 'debut' ? 'hDebut' : 'hFin', nom = k === 'debut' ? 'Le début' : 'La fin';
  if (nuit[c] && !confirm(`${nom} est déjà noté : ${nuit[c]}. Mettre l’heure de maintenant ?`)) return;
  // Une autre nuit que celle en cours : on garde sa date, avec l'heure de maintenant.
  const quand = new Date(); if (jour) { const [a, m, d] = jour.split('-').map(Number), t = quand.getHours(); if (idDe(quand) !== jour) quand.setFullYear(a, m - 1, d + (t < 12 ? 1 : 0)); }
  nuit[c] = `${quand.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })} à ${maintenant()}`;
  if (k === 'debut') nuit.debutTs = Date.now();
  nuit.attend = plein(nuit[k]) ? null : k; const fin = k === 'fin' && !nuit.attend;
  if (await sauverNuit()) fin ? apercu() : ecran();
}
async function passer() { if (parle) return avis('Appuie d’abord sur le micro pour finir.'); const k = nuit.attend; nuit.attend = null; if (await sauverNuit()) k === 'fin' ? apercu() : ecran(); }
async function nuitOubliee() {
  const n = nuit; if (commencee(n)) return;
  const id = (await C.noms('nuit:')).map(k => k.slice(5)).filter(k => k < n.id).sort().at(-1), v = id && await C.lire('nuit:' + id), o = document.getElementById('oubli');
  if (v && commencee(v) && !v.envoye && nuit === n && o) o.replaceChildren(h('button.lien.bas', { onclick: async () => { await ouvrirNuit(id); apercu(); } }, `${T.dates(id).court} : pas encore envoyée`));
}
let ratees = 0; const direct = () => D.possible && ratees < 3; // trois échecs de suite : clavier d'office jusqu'à la prochaine ouverture
function appui() {
  if (attente) return; if (parle) return finir();
  parle = true; brouillon = { nuit: nuit.id, texte: '', heure: maintenant(), attend: nuit.attend };
  zone.value = ''; zone.hidden = false; zone.placeholder = nuit.attend ? QUESTION[nuit.attend] : 'Ta voix s’écrit ici'; micro.setAttribute('aria-label', 'J’ai fini');
  if (!direct()) { zone.focus({ preventScroll: true }); auClavier(); etat.textContent = 'Touche le micro du clavier et parle'; return; }
  const z = zone, si = f => (...a) => { if (z.isConnected && parle && !attente) f(...a); };
  zone.placeholder = ''; document.body.classList.add('ecoute');
  D.demarrer(z, {
    attends: si(() => { micro.classList.remove('ecoute'); etat.textContent = z.value ? 'Un instant…' : 'Je t’écoute…'; }),
    ecoute: si(() => { micro.classList.add('ecoute'); etat.textContent = 'Parle. Appuie quand tu as fini.'; }),
    change: () => { ratees = 0; if (brouillon) { brouillon.texte = z.value; auto(z); z.scrollTop = z.scrollHeight; sauverBrouillon(); } },
    silence: si(() => { if (!z.value.trim()) ratees++; finir(); }),
    encore: si(() => { ecran(); etat.textContent = 'Appuie encore une fois sur le micro'; }),
    echec: si(raison => { ratees++; micro.classList.remove('ecoute'); z.placeholder = 'Touche ici, puis le micro du clavier'; etat.textContent = `Le micro direct ne répond pas (${raison}). Touche le texte ci-dessous.`; }) });
}
// Toucher le texte passe au clavier : la dictée directe n'écrit plus par-dessus.
function auClavier() { if (!parle || attente) return; D.annuler(!zone.value); micro.classList.remove('ecoute'); document.body.classList.remove('ecoute'); document.body.classList.add('parle'); micro.replaceChildren('J’ai fini'); etat.textContent = 'Écris, ou touche le micro du clavier'; }
// Fermer le clavier fait écrire les derniers mots dictés : on attend que le texte ne bouge plus.
async function finir() {
  attente = true; etat.textContent = 'Je range…'; micro.classList.remove('ecoute'); const z = zone, clavier = document.activeElement === z; await D.terminer(); z.blur();
  if (clavier) for (let v, stable = 0, i = 0; stable < 6 && i < 24; i++) { v = z.value; await new Promise(r => setTimeout(r, 150)); stable = z.value === v ? stable + 1 : 0; }
  if (!z.isConnected || !brouillon) return; await traiter();
}
async function traiter() {
  attente = false; parle = false; const b = brouillon; b.texte = zone.value; let mot = 'Je n’ai rien entendu. Réessaie.';
  if (b.texte.trim()) { mot = await ranger(b); if (!mot) { parle = true; etat.textContent = 'Pas enregistré. Appuie pour réessayer.'; return; } } else { brouillon = null; await sauverBrouillon(true); }
  if (b.attend === 'fin' && !nuit.attend && b.texte.trim()) return apercu(); // bilan de fin raconté : on relit, puis on envoie
  ecran(); etat.textContent = mot; const e = etat; setTimeout(() => { if (e.isConnected && !parle) e.textContent = invite(); }, 4000);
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
      const t = T.trier(phrases(ex.reste), h0, nuit.entrees, b.attend);
      if (t.type === 'adg') { nuit.adg = t.adg; mots.unshift('ADG noté'); }
      else if (t.type === 'bilan') { if (nuit.attend === t.quel) nuit.attend = null; const c = nuit[t.quel]; if (!plein(c)) c.heure = h0; for (const [k, v] of Object.entries(t.r)) c.r[k] = [c.r[k]?.trim(), v].filter(Boolean).join(' '); mots.unshift(t.quel === 'debut' ? 'Bilan de début noté' : 'Bilan de fin noté'); }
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

// ---------- Aperçu : on touche n'importe où et on écrit ----------
function apercu() {
  const txt = (o, k, cl, ok, indice) => { const e = h('span', { className: cl || '', contentEditable: 'plaintext-only', spellcheck: false, 'data-i': indice || 'Écrire ici', oninput: () => { const v = e.textContent.replace(/\s+/g, ' ').trim(); if (!v) e.textContent = ''; if (!ok || ok(v)) { o[k] = v; sauverBientot(); } }, onblur: () => { if (ok && !ok(e.textContent.trim())) e.textContent = o[k]; } }, o[k] || ''); return e; };
  const heureOk = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const bilan = (t, b) => { const r = T.RUBRIQUES.filter(k => b.r[k]?.trim()); return [h('h2', {}, t), r.map(k => h('p', {}, h('b', {}, k + ' : '), txt(b.r, k))), !r.includes('Autre') && h('p', {}, txt(b.r, 'Autre', '', null, r.length ? 'Ajouter' : 'Écrire le bilan'))]; };
  const ligne = e => h('div.fait', {}, h('p', {}, txt(e, 'heure', 'h', heureOk), ' ', txt(e, 'service', 'sv', null, 'Service')), h('p', {}, txt(e, 'faits', '', null, 'Faits')), h('p', {}, h('b', {}, 'Actions : '), txt(e, 'actions')), h('p', {}, h('b', {}, 'Résultats : '), txt(e, 'resultats', '', null, e.aGerer && !e.fait ? 'En attente' : 'Écrire ici')));
  const part = (t, s) => { const es = triees().filter(e => T.section(e.heure) === s); return [h('h2', {}, t), es.length ? es.map(ligne) : h('p.rien', {}, 'Rien')]; };
  const plus = h('button.ajout', { onclick: () => { const e = { id: crypto.randomUUID(), heure: maintenant(), service: '', faits: '', actions: '', resultats: '', aGerer: false, fait: false }; nuit.entrees.push(e); const l = ligne(e); plus.before(l); l.querySelectorAll('span')[2].focus(); } }, 'Ajouter une ligne');
  const retour = async () => { clearTimeout(tN); tN = 0; nuit.entrees = nuit.entrees.filter(e => e.faits || e.actions || e.resultats); await sauverNuit(); await ouvrirCourante(); ecran(); };
  // Toucher à côté d'un texte place le curseur dans le plus proche.
  const viser = ev => { if (ev.target.closest('[contenteditable],button')) return; let m, d = 1e9; for (const e of f.querySelectorAll('[contenteditable]')) { const b = e.getBoundingClientRect(), x = Math.max(b.left - ev.clientX, 0, ev.clientX - b.right), y = Math.max(b.top - ev.clientY, 0, ev.clientY - b.bottom), q = y * 4 + x; if (q < d) { d = q; m = e; } } if (m) { m.focus(); const s = getSelection(); s.selectAllChildren(m); s.collapseToEnd(); } };
  const f = h('article.papier', { onclick: viser }, h('h1', {}, T.dates(nuit.id).long), h('p', {}, h('b', {}, 'Début : '), txt(nuit, 'hDebut')), h('p', {}, h('b', {}, 'Fin : '), txt(nuit, 'hFin')), h('p', {}, h('b', {}, 'ADG : '), txt(nuit, 'adg')),
    bilan('Bilan de début de nuit', nuit.debut), part('Astreinte', 'astreinte'), part('Nuit', 'nuit'), plus, bilan('Bilan de fin de nuit', nuit.fin));
  montrer(f, h('div.duo.fixe', {}, h('button.creux', { onclick: retour }, 'Retour'), boutonEnvoyer()));
  pdf ? majEnvoi() : preparer();
}

// ---------- Réglages ----------
async function pageReglages() {
  const ids = (await C.noms('nuit:')).map(k => k.slice(5)).sort().reverse();
  const nom = champ('Nom du cadre', { value: reglages.cadre, autocapitalize: 'words' }), mdp = champ('Mot de passe des PDF', { value: reglages.mdp, type: 'text' });
  const a = secret('Code actuel'), c1 = secret('Nouveau code'), c2 = secret('Répète le nouveau code'), cf = secret('Code d’ouverture'), faceOk = await C.facePossible(), face = await C.faceActive();
  const bloc = (t, champs, bt, f, ...x) => { const e = formulaire('', '', champs, bt, f, ...x); e.className = 'bloc'; e.firstChild.remove(); return e; };
  const plier = (t, ...x) => h('details', {}, h('summary', {}, t), ...x);
  montrer(h('header', {}, h('h1', {}, 'Réglages'), h('button.creux.petit', { onclick: async () => { await ouvrirCourante(); ecran(); } }, 'Fermer')), h('main', {},
    plier('Anciennes nuits', ids.length ? h('section', {}, ids.map(id => h('button.carte', { onclick: async () => { await ouvrirNuit(id); apercu(); } }, h('strong', {}, T.dates(id).long)))) : h('p.vide', {}, 'Aucune pour l’instant.')),
    plier('Nom et mot de passe des PDF', bloc('', [nom, mdp], 'Enregistrer', async () => { if (!nom.i.value.trim()) throw new Error('Indique le nom du cadre.'); verifPdf(mdp.i.value); Object.assign(reglages, { cadre: nom.i.value.trim(), mdp: mdp.i.value }); pdf = null; if (await garder('reglages', reglages)) avis('Enregistré.'); preparer(); })),
    faceOk && plier('Face ID', face ? h('p.aide', {}, 'Activé. Le code marche toujours.') : bloc('', [cf], 'Activer Face ID', async () => { await C.activerFace(cf.i.value); reglages.face = true; await garder('reglages', reglages); avis('Face ID activé.'); pageReglages(); })),
    plier('Changer le code', bloc('', [a, c1, c2], 'Changer le code', async () => { verifCode(c1.i.value, c2.i.value); if (!await C.changerCode(a.i.value, c1.i.value)) throw new Error('Code actuel incorrect.'); clavierChiffres(/^\d+$/.test(c1.i.value) ? c1.i.value.length : 0); [a, c1, c2].forEach(x => x.i.value = ''); avis('Code changé.'); }))));
}

// ---------- Vie de l'appli ----------
// Une nouvelle version ne s'installe que sur l'écran du code, jamais pendant une dictée.
let enreg; function mettreAJour() { if (enreg?.waiting && !C.estOuvert() && app.querySelector('input[autocomplete=current-password]')) { navigator.serviceWorker.addEventListener('controllerchange', () => { if (!C.estOuvert()) location.reload(); }, { once: true }); enreg.waiting.postMessage('installer'); } }
// Le code (ou Face ID) est redemandé une heure après la dernière ouverture, jamais au milieu d'une phrase.
const surveiller = () => { if (C.estOuvert() && C.perimee() && !parle && !partage && !app.querySelector('.voile')) return verrouiller(); };
setInterval(() => { surveiller(); if (C.estOuvert()) dessinerRappels(); }, 10e3);
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) { app.classList.add('cache'); if (!C.estOuvert()) return; if (tN) { clearTimeout(tN); tN = 0; garder('nuit:' + nuit.id, nuit); } if (brouillon) sauverBrouillon(true); return; }
  if (C.estOuvert() && C.perimee() && !partage) { parle = false; await verrouiller(); }
  app.classList.remove('cache');
  if (C.estOuvert() && !parle && !jour && nuit && app.querySelector('.gros') && nuit.id !== T.idNuit()) { await ouvrirNuit(T.idNuit()); ecran(); }
});
if (location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').then(r => { enreg = r; r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', mettreAJour)); mettreAJour(); }).catch(console.error);
C.existe().then(async x => !x ? installation() : await C.reprendre() ? entrer() : codeOuverture()).catch(() => montrer(h('div.accueil', {}, h('h1', {}, 'Stockage indisponible'), h('p', {}, 'Ouvre l’appli depuis son icône, hors navigation privée.'))));
