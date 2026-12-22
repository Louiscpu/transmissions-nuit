import * as C from './coffre.js';
import * as T from './tri.js';
import * as D from './dictee.js';

const app = document.getElementById('app'), avisEl = document.getElementById('avis');
const VERROU_MS = 30 * 60e3;
let reglages, nuit, brouillon = null, pdf = null, dernier = Date.now(), sansDirect = false;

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
const I = { micro: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', lune: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z', reg: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4' };
let tAvis; function avis(m, long) { avisEl.textContent = m; avisEl.className = 'vu'; clearTimeout(tAvis); tAvis = setTimeout(() => avisEl.className = '', long ? 7000 : 2600); }
const montrer = (...e) => { D.arreter(); app.replaceChildren(...e.filter(Boolean)); window.scrollTo(0, 0); };
const maintenant = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const hh = t => t.replace(':', ' h ');
const auto = z => { z.style.height = 'auto'; z.style.height = z.scrollHeight + 2 + 'px'; };
const ascii = s => /^[\x21-\x7e]+$/.test(s);

const vide = id => ({ id, adg: '', debut: { heure: '21:00', r: {} }, fin: { heure: '06:30', r: {} }, entrees: [] });
const garder = async (nom, v) => { try { await C.ecrire(nom, v); return true; } catch (e) { console.error(e); avis('Enregistrement impossible. Ne ferme pas l’appli et réessaie.', 1); return false; } };
const sauverNuit = () => { pdf = null; return garder('nuit:' + nuit.id, nuit); };
let tB; const sauverBrouillon = (vite) => { clearTimeout(tB); const f = () => C.estOuvert() && garder('brouillon', brouillon); if (vite) return f(); tB = setTimeout(f, 400); };
const ouvrirNuit = async id => { nuit = await C.lire('nuit:' + id) || vide(id); pdf = null; };
const triees = () => [...nuit.entrees].sort((a, b) => T.rang(a.heure) - T.rang(b.heure));
const plein = b => T.RUBRIQUES.some(k => b.r[k]?.trim());
const commencee = n => !!(n.commence || n.entrees.length || plein(n.debut) || plein(n.fin));
const terminee = n => commencee(n) && !!(n.finie || n.id < T.idNuit() || (!n.rouverte && Date.now() >= T.heureFin(n.id)));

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
  dernier = Date.now(); reglages = await C.lire('reglages'); brouillon = await C.lire('brouillon');
  if (brouillon && !brouillon.texte?.trim()) brouillon = null;
  await ouvrirNuit(brouillon?.nuit || T.idNuit());
  if (brouillon) { dicter(); avis('Ta dernière phrase a été gardée.'); } else ecran();
}
async function verrouiller() {
  if (!C.estOuvert()) return;
  D.arreter(); clearTimeout(tN); clearTimeout(tB); if (tN) { tN = 0; await sauverNuit(); } if (brouillon) await sauverBrouillon(true);
  await C.verrouiller(); nuit = reglages = brouillon = pdf = null; codeOuverture();
}

// ---------- L'écran ----------
let tN = 0; const sauverBientot = () => { clearTimeout(tN); tN = setTimeout(() => { tN = 0; sauverNuit(); }, 400); };
const tete = () => h('header', {}, h('h1', {}, T.dates(nuit.id).court), h('button.rond', { 'aria-label': 'Réglages et anciennes nuits', onclick: pageReglages }, svg(I.reg)));
function ecran() {
  if (terminee(nuit)) return ecranFin();
  if (!commencee(nuit)) return ecranDebut();
  const es = triees().reverse(), ouverts = es.filter(e => e.aGerer && !e.fait), autres = es.filter(e => !ouverts.includes(e));
  montrer(tete(), h('main', {},
    h('div.centre', {}, h('button.gros', { 'aria-label': 'Parler', onclick: () => { brouillon = { nuit: nuit.id, texte: '', heure: maintenant() }; dicter(true); } }, svg(I.micro)), h('p', {}, 'Appuie et raconte'), h('p.aide', {}, 'Le service, ce qui s’est passé, ce que tu as fait.')),
    ouverts.length > 0 && [h('h2', {}, 'À gérer ce matin'), h('section', {}, ouverts.map(carte))],
    (autres.length > 0 || plein(nuit.debut) || plein(nuit.fin)) && [h('h2', {}, 'Déjà noté'), h('section', {}, carteBilan('fin'), autres.map(carte), carteBilan('debut'))],
    h('button.creux.bas', { onclick: async () => { nuit.finie = Date.now(); if (await sauverNuit()) ecran(); } }, 'Terminer la nuit')));
}
async function ecranDebut() {
  const n = nuit; montrer(tete(), h('main', {}, h('div.centre.haut', {}, h('button.gros', { 'aria-label': 'Commencer la nuit', onclick: async () => {
    nuit.commence = Date.now(); if (Date.now() >= T.heureFin(nuit.id)) nuit.rouverte = true; if (await sauverNuit()) ecran(); } }, svg(I.lune)), h('p', {}, 'Commencer la nuit'))));
  // Une nuit précédente jamais envoyée est rappelée ici.
  const id = (await C.noms('nuit:')).map(k => k.slice(5)).filter(k => k < n.id).sort().at(-1), v = id && await C.lire('nuit:' + id);
  const zone = app.querySelector('main'); if (v && commencee(v) && !v.envoye && nuit === n && zone) zone.append(h('button.creux.bas', { onclick: async () => { await ouvrirNuit(id); ecran(); } }, `Envoyer la ${T.dates(id).court.toLowerCase()}`));
}
function ecranFin() {
  const b = h('button.plein.grand', { disabled: true }, 'Préparation du PDF…'), n = nuit, adresse = reglages.mail, ouverts = nuit.entrees.filter(e => e.aGerer && !e.fait).length;
  montrer(tete(), h('main', {}, h('p.aide', {}, 'Nuit terminée. Touche une ligne pour la corriger, puis envoie.'), b,
    adresse ? h('p.aide', {}, `Choisis Mail, puis colle l’adresse : ${adresse}`) : h('button.lien', { onclick: pageReglages }, 'Ajouter son mail de travail'),
    ouverts > 0 && h('p.alerte', {}, ouverts > 1 ? `${ouverts} points restent « En attente ».` : 'Un point reste « En attente ».'),
    h('section', {}, nuit.adg && h('button.carte', { onclick: changerAdg }, h('span.quand', {}, 'ADG'), h('span', {}, nuit.adg)), carteBilan('debut'), triees().map(carte), carteBilan('fin')),
    nuit.id === T.idNuit() && h('button.lien.bas', { onclick: async () => { nuit.finie = null; nuit.rouverte = true; if (await sauverNuit()) ecran(); } }, 'J’ai oublié quelque chose')));
  (async () => {
    try { if (!pdf) { const o = await (await import('./pdf.js')).creerPdf(n, reglages.cadre, reglages.mdp); if (nuit !== n) return; pdf = new File([o], `Transmissions ${n.id}.pdf`, { type: 'application/pdf' }); } } catch (e) { console.error(e); b.textContent = 'Le PDF n’a pas pu être créé'; return; }
    const pret = () => { b.disabled = false; b.textContent = n.envoye ? 'Envoyer encore' : 'Envoyer à mon travail'; }; pret();
    b.addEventListener('click', async () => {
      const f = pdf; if (!f) return ecran();
      if (adresse) navigator.clipboard?.writeText(adresse).catch(() => {}); // prête à coller dans « À »
      if (await partager(f)) { n.envoye = Date.now(); await garder('nuit:' + n.id, n); if (nuit === n) pret(); }
    });
  })();
}
async function changerAdg() { const v = prompt('ADG de la nuit', nuit.adg); if (v != null) { nuit.adg = v.trim(); await sauverNuit(); ecran(); } }
function carte(e) {
  return h('button.carte', { onclick: () => corriger(e) }, h('span.quand', {}, hh(e.heure)), h('span.quoi', {}, e.service && h('strong', {}, e.service), e.faits && h('span', {}, e.faits), e.actions && h('span.sec', {}, e.actions), e.resultats && h('span.sec', {}, e.resultats), e.aGerer && e.fait && h('em.ok', {}, 'Réglé')));
}
function carteBilan(q) {
  const b = nuit[q]; if (!plein(b)) return null;
  return h('button.carte', { onclick: () => corrigerBilan(q) }, h('span.quand', {}, hh(b.heure)), h('span.quoi', {}, h('strong', {}, q === 'debut' ? 'Bilan de début de nuit' : 'Bilan de fin de nuit'), T.RUBRIQUES.filter(k => b.r[k]?.trim()).map(k => h('span', {}, h('span.sec', {}, k + ' : '), b.r[k]))));
}
async function partager(f) {
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const u = URL.createObjectURL(f), a = h('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60e3); return true;
}

// ---------- Parler ----------
function dicter(lancer) {
  const b = brouillon, direct = D.possible && reglages.dictee === 'directe' && !sansDirect; let finir = false, range = false;
  const etat = h('p.aide', { role: 'status' }), z = h('textarea.dictee', { value: b.texte, 'aria-label': 'Ce que tu dis', placeholder: 'Ex. : « En chirurgie, une patiente a chuté. J’ai prévenu le médecin. »', oninput: () => { b.texte = z.value; if (m && !D.enCours()) ok.hidden = !z.value.trim(); sauverBrouillon(); } });
  const ok = h('button.plein.grand', { onclick: () => terminer() }, 'C’est dit');
  const m = direct && h('button.gros', { 'aria-label': 'Micro', onclick: () => D.enCours() ? terminer() : go() }, svg(I.micro));
  const maj = t => { m && m.classList.toggle('ecoute', D.enCours()); ok.hidden = !!m && (D.enCours() || !z.value.trim()); etat.textContent = t; };
  const enregistrer = () => { if (range) return; b.texte = z.value; if (!b.texte.trim()) { finir = false; return maj('Je n’ai rien entendu. Réessaie.'); } range = true; ranger(b); };
  function terminer() { if (!D.enCours()) return enregistrer(); finir = true; maj('Je range…'); D.arreter(); setTimeout(() => { if (z.isConnected && finir) enregistrer(); }, 1500); }
  function go() {
    D.demarrer(z, { change: () => { b.texte = z.value; z.scrollTop = z.scrollHeight; dernier = Date.now(); sauverBrouillon(); },
      fin: () => { if (!z.isConnected) return; finir ? enregistrer() : maj('En pause. Appuie sur le micro pour continuer.'); },
      echec: () => { if (!z.isConnected) return; sansDirect = true; dicter(); } });
    if (D.enCours()) maj('J’écoute. Appuie quand tu as fini.');
  }
  montrer(h('div.feuille', {}, z, m ? h('div.centre', {}, m, etat) : h('div', {}, etat), ok,
    h('button.lien.bas', { onclick: async () => { if (z.value.trim() && !confirm('Effacer ce que tu viens de dire ?')) return; finir = false; range = true; D.arreter(); brouillon = null; await sauverBrouillon(true); ecran(); } }, 'Annuler')));
  if (m) { maj('Appuie sur le micro pour parler.'); if (lancer) go(); } else { maj('Touche le micro du clavier et parle.'); if (lancer) z.focus(); }
}
async function ranger(b) {
  const copie = structuredClone(nuit), t = T.trier(b.texte, b.heure || maintenant(), nuit.entrees); let mot = 'C’est noté.';
  if (t.type === 'adg') { nuit.adg = t.adg; mot = 'ADG noté.'; }
  else if (t.type === 'bilan') {
    const c = nuit[t.quel]; if (!plein(c)) c.heure = b.heure || maintenant();
    for (const [k, v] of Object.entries(t.r)) c.r[k] = [c.r[k]?.trim(), v].filter(Boolean).join(' ');
    mot = t.quel === 'debut' ? 'Bilan de début de nuit noté.' : 'Bilan de fin de nuit noté.';
  } else if (t.type === 'solution') { const e = nuit.entrees.find(x => x.id === t.id); e.resultats = [e.resultats, t.texte].filter(Boolean).join(' '); e.fait = true; mot = `Ajouté à l’absence de ${hh(e.heure)}.`; }
  else { t.evts.forEach(e => nuit.entrees.push({ id: crypto.randomUUID(), ...e })); if (t.evts.length > 1) mot = `${t.evts.length} événements notés.`; else if (t.evts[0]?.aGerer) mot = 'Noté. À gérer ce matin.'; }
  if (!commencee(nuit)) nuit.commence = Date.now();
  if (!await sauverNuit()) { nuit = copie; return dicter(); } // rien n'est perdu : la phrase reste à l'écran
  brouillon = null; await sauverBrouillon(true); ecran(); avis(mot);
}

// ---------- Corriger ----------
function corriger(e) {
  const f = { ...e }, zone = (k, nom) => h('label.champ', {}, h('span', {}, nom), h('textarea', { rows: 1, value: f[k] || '', oninput: x => { auto(x.target); f[k] = x.target.value; } }));
  montrer(h('div.feuille', {}, h('h1', {}, 'Corriger'), h('div.ligne', {}, h('label.champ', {}, h('span', {}, 'Heure'), h('input', { type: 'time', value: f.heure, onchange: x => f.heure = x.target.value })),
      h('label.champ', {}, h('span', {}, 'Service'), h('input', { value: f.service, list: 'services', autocomplete: 'off', oninput: x => f.service = x.target.value }), h('datalist', { id: 'services' }, T.NOMS_SERVICES.map(s => h('option', { value: s }))))),
    zone('faits', 'Faits'), zone('actions', 'Actions'), zone('resultats', 'Résultats'),
    h('label.coche', {}, h('input', { type: 'checkbox', checked: !!(f.aGerer && !f.fait), onchange: x => { if (x.target.checked) { f.aGerer = true; f.fait = false; } else f.fait = true; } }), 'Encore à gérer ce matin'),
    h('div.duo', {}, h('button.creux', { onclick: ecran }, 'Annuler'), h('button.plein', { onclick: async () => { if (!f.heure) return avis('Indique l’heure.'); if (![f.faits, f.actions, f.resultats].some(x => x?.trim())) return avis('La ligne est vide.'); nuit.entrees[nuit.entrees.findIndex(x => x.id === e.id)] = f; if (await sauverNuit()) ecran(); } }, 'Enregistrer')),
    h('button.lien.danger', { onclick: async () => { if (!confirm('Supprimer cette ligne ? C’est définitif.')) return; nuit.entrees = nuit.entrees.filter(x => x.id !== e.id); if (await sauverNuit()) ecran(); } }, 'Supprimer')));
  app.querySelectorAll('textarea').forEach(auto);
}
function corrigerBilan(q) {
  const b = nuit[q];
  montrer(h('div.feuille', {}, h('h1', {}, q === 'debut' ? 'Bilan de début de nuit' : 'Bilan de fin de nuit'),
    h('label.champ.court', {}, h('span', {}, 'Heure'), h('input', { type: 'time', value: b.heure, onchange: e => { if (e.target.value) { b.heure = e.target.value; sauverBientot(); } } })),
    [...T.RUBRIQUES].sort((x, y) => !b.r[x]?.trim() - !b.r[y]?.trim()).map(r => h('label.champ', {}, h('span', {}, r), h('textarea', { rows: 1, value: b.r[r] || '', oninput: e => { auto(e.target); b.r[r] = e.target.value; sauverBientot(); } }))),
    h('button.plein.grand', { onclick: async () => { clearTimeout(tN); tN = 0; if (await sauverNuit()) ecran(); } }, 'C’est bon')));
  app.querySelectorAll('textarea').forEach(auto);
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
    plier('Anciennes nuits', ids.length ? h('section', {}, ids.map(id => h('button.carte', { onclick: async () => { await ouvrirNuit(id); ecran(); } }, h('strong', {}, T.dates(id).long)))) : h('p.vide', {}, 'Aucune pour l’instant.')),
    plier('Sauvegarde', bloc('', [p1, p2], 'Préparer la sauvegarde', async () => {
      if (p1.i.value.length < 12) throw new Error('La phrase doit faire au moins 12 caractères.'); if (p1.i.value !== p2.i.value) throw new Error('Les deux phrases sont différentes.');
      copie = new File([await C.sauvegarde(p1.i.value)], `Sauvegarde transmissions ${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }); okCopie.hidden = false; avis('Prête. Touche « Enregistrer le fichier ».');
    }), h('p.aide', {}, reglages.sauve ? `Dernière sauvegarde : ${jours ? 'il y a ' + jours + ' jour' + (jours > 1 ? 's' : '') : 'aujourd’hui'}.` : 'Aucune sauvegarde. Si le téléphone est perdu, tout est perdu.')),
    plier('Nom, mail et PDF', bloc('', [nom, mail, mdp, ...(D.possible ? [dir] : [])], 'Enregistrer', async () => { if (!nom.i.value.trim()) throw new Error('Indique le nom du cadre.'); verifMail(mail.i.value.trim()); verifPdf(mdp.i.value); sansDirect = false; Object.assign(reglages, { cadre: nom.i.value.trim(), mail: mail.i.value.trim(), mdp: mdp.i.value, dictee: dir.i.checked ? 'directe' : 'clavier' }); pdf = null; if (await garder('reglages', reglages)) avis('Enregistré.'); })),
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
setInterval(surveiller, 15e3);
document.addEventListener('visibilitychange', async () => {
  if (!C.estOuvert()) return;
  if (document.hidden) { if (tN) { clearTimeout(tN); tN = 0; garder('nuit:' + nuit.id, nuit); } if (brouillon) sauverBrouillon(true); app.classList.add('cache'); return; }
  app.classList.remove('cache'); surveiller(); if (C.estOuvert() && !brouillon && nuit && app.querySelector('.gros') && (nuit.id !== T.idNuit() && !commencee(nuit) || terminee(nuit))) { await ouvrirNuit(T.idNuit()); ecran(); }
});
if (location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').then(r => { enreg = r; r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', mettreAJour)); mettreAJour(); }).catch(console.error);
C.existe().then(x => x ? codeOuverture() : installation()).catch(() => montrer(h('div.accueil', {}, h('h1', {}, 'Stockage indisponible'), h('p', {}, 'Ouvre l’appli depuis son icône, hors navigation privée.'))));
