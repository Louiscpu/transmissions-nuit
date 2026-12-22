import * as C from './coffre.js';
import * as T from './tri.js';
import * as D from './dictee.js';

const app = document.getElementById('app'), avisEl = document.getElementById('avis');
const VERROU_MS = 10 * 60e3;
let reglages, nuit, brouillon = null, vue = 'nuit', pdf = null, dernier = Date.now();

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
const I = { micro: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', nuit: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z', bilans: 'M4 19V5M4 12h16v7M4 16h16M8 12V9h5a3 3 0 0 1 3 3', gerer: 'M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M4 20l1.5 1.5L8 19M12 6.5h8M12 13.5h8M12 20.5h8', pdf: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6', reg: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4' };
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
const courante = () => nuit.id === T.idNuit();
const aGerer = () => nuit.entrees.filter(e => e.aGerer);
const triees = () => [...nuit.entrees].sort((a, b) => T.rang(a.heure) - T.rang(b.heure));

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
  const nom = champ('Nom du cadre', { autocapitalize: 'words' }), c1 = secret('Code d’ouverture', '6 caractères ou plus. S’il est oublié, personne ne peut retrouver les données.'), c2 = secret('Répète le code');
  const p = champ('Mot de passe des PDF', { type: 'text' }, '8 caractères ou plus. À donner de vive voix à ceux qui reçoivent le PDF, jamais dans le mail.');
  montrer(formulaire('Transmissions de nuit', 'Tout reste chiffré dans ce téléphone.', [nom, c1, c2, p], 'Commencer', async () => {
    if (!nom.i.value.trim()) throw new Error('Indique le nom du cadre.');
    verifCode(c1.i.value, c2.i.value); verifPdf(p.i.value);
    await C.creer(c1.i.value); navigator.storage?.persist?.().catch(() => {});
    reglages = { cadre: nom.i.value.trim(), mdp: p.i.value, dictee: null, sauve: null, depuis: Date.now() };
    if (await garder('reglages', reglages)) await entrer();
  }, h('button.lien', { type: 'button', onclick: restauration }, 'J’ai déjà une sauvegarde')));
}
function restauration() {
  const f = champ('Fichier de sauvegarde', { type: 'file' }), ph = secret('Phrase de sauvegarde'), c1 = secret('Nouveau code d’ouverture'), c2 = secret('Répète le code');
  montrer(formulaire('Restaurer', '', [f, ph, c1, c2], 'Restaurer', async () => {
    if (!f.i.files[0]) throw new Error('Choisis le fichier de sauvegarde.');
    verifCode(c1.i.value, c2.i.value); await C.restaurer(await f.i.files[0].text(), ph.i.value, c1.i.value); await entrer();
  }, h('button.lien', { type: 'button', onclick: installation }, 'Retour')));
}
function codeOuverture() {
  const c = secret('Code d’ouverture', '', { autocomplete: 'current-password' }); let rates = 0;
  montrer(formulaire('Transmissions', '', [c], 'Ouvrir', async () => {
    if (rates > 3) await new Promise(r => setTimeout(r, Math.min(30, 2 ** (rates - 3)) * 1000));
    if (!await C.deverrouiller(c.i.value)) { rates++; c.i.value = ''; throw new Error('Code incorrect.'); }
    await entrer();
  }));
  c.i.focus();
}
async function entrer() {
  dernier = Date.now(); reglages = await C.lire('reglages'); brouillon = await C.lire('brouillon');
  await ouvrirNuit(brouillon?.nuit || T.idNuit()); vue = 'nuit';
  if (brouillon) { avis('Ta dernière dictée a été retrouvée.'); brouillon.fiche ? fiche() : dicter(); } else ecran();
}
async function verrouiller() {
  if (!C.estOuvert()) return;
  D.arreter(); clearTimeout(tN); await sauverNuit(); if (brouillon) await sauverBrouillon(true);
  clearTimeout(tB); await C.verrouiller(); nuit = reglages = brouillon = pdf = null; codeOuverture();
}

// ---------- Écrans ----------
function ecran() {
  const n = aGerer().filter(e => !e.fait).length;
  const onglet = (id, nom, ic) => h('button', { 'aria-current': vue === id ? 'page' : null, onclick: () => { vue = id; ecran(); } }, svg(I[ic]), nom, id === 'gerer' && n ? h('b', {}, String(n)) : null);
  montrer(h('header', {}, h('div', {}, h('h1', {}, T.dates(nuit.id).court), !courante() && h('button.lien', { onclick: async () => { await ouvrirNuit(T.idNuit()); vue = 'nuit'; ecran(); } }, 'Revenir à cette nuit')),
      h('button.rond', { 'aria-label': 'Réglages et anciennes nuits', onclick: pageReglages }, svg(I.reg))),
    h('main', {}, { nuit: vueNuit, bilans: vueBilans, gerer: vueGerer, pdf: vuePdf }[vue]()),
    h('nav', {}, onglet('nuit', 'Nuit', 'nuit'), onglet('bilans', 'Bilans', 'bilans'), onglet('gerer', 'À gérer', 'gerer'), onglet('pdf', 'PDF', 'pdf')));
  app.querySelectorAll('main textarea').forEach(auto);
}
const grosBouton = (texte, action) => h('div.centre', {}, h('button.gros', { onclick: action, 'aria-label': texte }, svg(I.micro)), h('p', {}, texte));

function carte(e) {
  return h('button.carte', { onclick: () => { brouillon = { nuit: nuit.id, but: 'evt', id: e.id, texte: '', fiche: { ...e } }; fiche(); } },
    h('span.quand', {}, hh(e.heure)), h('span.quoi', {}, h('strong', {}, e.service || 'Service à préciser'), h('span', {}, e.faits), e.actions && h('span.sec', {}, 'Actions : ' + e.actions), e.resultats && h('span.sec', {}, 'Résultats : ' + e.resultats),
      e.aGerer && h('em', { className: e.fait ? 'ok' : '' }, e.fait ? 'Réglé' : 'À gérer ce matin')));
}
function vueNuit() {
  const es = triees().reverse();
  return h('div', {}, grosBouton('Appuie et raconte', () => commencer({ but: 'evt', heure: maintenant() })),
    h('button.lien.centre', { onclick: () => { brouillon = { nuit: nuit.id, but: 'evt', texte: '', fiche: { heure: maintenant(), service: '', faits: '', actions: '', resultats: '', aGerer: false } }; fiche(); } }, 'Écrire sans dicter'),
    es.length ? h('section', {}, es.map(carte)) : h('p.vide', {}, 'Rien de noté pour l’instant.'));
}
let quel = null;
function vueBilans() {
  quel ??= T.rang(maintenant()) > 840 ? 'fin' : 'debut'; const b = nuit[quel];
  const seg = (id, t) => h('button', { 'aria-pressed': String(quel === id), onclick: () => { quel = id; ecran(); } }, t);
  return h('div', {}, h('div.choix', {}, seg('debut', 'Début de nuit'), seg('fin', 'Fin de nuit')),
    grosBouton('Dicte ton tour des lits', () => commencer({ but: quel, heure: b.heure })), h('p.aide', {}, 'Dis le nom du service puis les chiffres : « Urgences adultes, 17 patients. Pédiatrie, 11 enfants. »'),
    h('label.champ.court', {}, h('span', {}, 'Heure du bilan'), h('input', { type: 'time', value: b.heure, onchange: e => { if (e.target.value) { b.heure = e.target.value; sauverNuit(); } } })),
    T.RUBRIQUES.map(r => h('label.champ', {}, h('span', {}, r), h('textarea', { rows: 1, value: b.r[r] || '', oninput: e => { auto(e.target); b.r[r] = e.target.value; clearTimeout(tN); tN = setTimeout(sauverNuit, 400); }, onblur: () => { clearTimeout(tN); sauverNuit(); } }))));
}
let tN;
function vueGerer() {
  const es = aGerer().sort((a, b) => !!a.fait - !!b.fait || T.rang(a.heure) - T.rang(b.heure));
  if (!es.length) return h('p.vide', {}, 'Rien à gérer. Les absences annoncées dans la nuit arrivent ici.');
  return h('section', {}, es.map(e => h('div.groupe', {}, carte(e), !e.fait && h('div.duo', {},
    h('button.plein', { onclick: () => commencer({ but: 'solution', id: e.id, heure: maintenant() }) }, 'Dicter la solution'),
    h('button.creux', { onclick: async () => { e.fait = true; await sauverNuit(); ecran(); } }, 'C’est réglé')))));
}
function vuePdf() {
  const apercu = (nom, b) => { const r = T.RUBRIQUES.filter(k => b.r[k]?.trim()); return [h('h2', {}, nom), r.length ? h('dl', {}, r.map(k => [h('dt', {}, k), h('dd', {}, b.r[k])])) : h('p.vide', {}, 'Non renseigné'), h('button.lien', { onclick: () => { quel = b === nuit.debut ? 'debut' : 'fin'; vue = 'bilans'; ecran(); } }, 'Modifier ce bilan')]; };
  const part = (nom, s) => { const es = triees().filter(e => T.section(e.heure) === s); return [h('h2', {}, nom), es.length ? es.map(carte) : h('p.vide', {}, 'Aucun événement')]; };
  const reste = aGerer().filter(e => !e.fait).length, zone = h('div.envoi');
  const pret = () => zone.replaceChildren(h('button.plein', { onclick: envoyer }, 'Envoyer le PDF'), h('p.aide', {}, 'Protégé par le mot de passe des PDF.'));
  if (pdf) pret(); else zone.append(h('button.plein', { onclick: async ev => {
    const b = ev.target; b.disabled = true; b.textContent = 'Préparation…';
    try { const m = await import('./pdf.js'); const o = await m.creerPdf(nuit, reglages.cadre, reglages.mdp); pdf = new File([o], `Transmissions nuit du ${nuit.id}.pdf`, { type: 'application/pdf' }); pret(); } catch (e) { console.error(e); b.disabled = false; b.textContent = 'Préparer le PDF'; avis('Le PDF n’a pas pu être créé.', 1); }
  } }, 'J’ai relu, préparer le PDF'));
  return h('div.relire', {}, h('p.aide', {}, 'Relis. Touche une ligne pour la corriger.'), reste > 0 && h('p.alerte', {}, reste > 1 ? `${reste} points ne sont pas réglés. Ils seront marqués « En attente ».` : 'Un point n’est pas réglé. Il sera marqué « En attente ».'),
    h('label.champ', {}, h('span', {}, 'ADG de la nuit'), h('input', { value: nuit.adg, autocomplete: 'off', oninput: e => { nuit.adg = e.target.value; clearTimeout(tN); tN = setTimeout(sauverNuit, 400); if (pdf) { pdf = null; } }, onchange: () => { sauverNuit(); ecran(); } })),
    apercu('Bilan de début de nuit', nuit.debut), part('Astreinte, 16 h à 21 h', 'astreinte'), part('Nuit, 21 h à 7 h', 'nuit'), apercu('Bilan de fin de nuit', nuit.fin), zone);
}
async function partager(f) {
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const u = URL.createObjectURL(f), a = h('a', { href: u, download: f.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60e3); return true;
}
const envoyer = async () => { if (!pdf) return ecran(); await partager(pdf); };

// ---------- Dictée ----------
function commencer(b) {
  brouillon = { nuit: nuit.id, texte: '', ...b };
  if (D.possible && reglages.dictee == null) return choixDictee();
  dicter(true);
}
function choixDictee() {
  const choisir = v => { reglages.dictee = v; garder('reglages', reglages); dicter(true); };
  montrer(h('div.accueil', {}, h('h1', {}, 'Comment dicter ?'), h('p', {}, 'À choisir une fois. Modifiable dans les réglages.'),
    h('button.option', { onclick: () => choisir('directe') }, h('strong', {}, 'Un seul appui'), h('span', {}, 'Le gros bouton écoute tout de suite. La voix, noms compris, peut passer par les serveurs d’Apple.')),
    h('button.option', { onclick: () => choisir('clavier') }, h('strong', {}, 'Micro du clavier'), h('span', {}, 'Un appui de plus, sur le micro du clavier. La voix reste dans l’iPhone si le réglage Dictée l’indique.'))));
}
const TITRES = { evt: 'Que se passe-t-il ?', debut: 'Bilan de début de nuit', fin: 'Bilan de fin de nuit', solution: 'Quelle solution ?' };
function dicter(lancer) {
  const b = brouillon, direct = D.possible && reglages.dictee === 'directe';
  const etat = h('p.aide', { role: 'status' }), z = h('textarea.dictee', { value: b.texte, placeholder: 'Ta dictée s’écrit ici', oninput: () => { b.texte = z.value; sauverBrouillon(); } });
  const m = h('button.gros', { 'aria-label': 'Micro', onclick: () => D.enCours() ? D.arreter() : go() }, svg(I.micro));
  const maj = t => { m.classList.toggle('ecoute', D.enCours()); m.setAttribute('aria-pressed', String(D.enCours())); etat.textContent = t; };
  const clavier = t => { z.focus(); maj(t || 'Touche le micro du clavier, puis parle.'); };
  function go() {
    if (!direct) return clavier();
    D.demarrer(z, { change: () => { b.texte = z.value; z.scrollTop = z.scrollHeight; dernier = Date.now(); sauverBrouillon(); }, fin: () => maj('En pause. Appuie sur le micro pour continuer.'),
      echec: () => clavier('L’écoute directe n’est pas disponible ici. Touche le texte, puis le micro du clavier.') });
    if (D.enCours()) maj('J’écoute. Appuie pour arrêter.');
  }
  montrer(h('div.feuille', {}, h('h1', {}, TITRES[b.but]), z, h('div.centre', {}, m, etat), h('div.duo', {},
    h('button.creux', { onclick: async () => { if (z.value.trim() && !confirm('Abandonner cette dictée ?')) return; D.arreter(); brouillon = null; await sauverBrouillon(true); ecran(); } }, 'Annuler'),
    h('button.plein', { onclick: () => { b.texte = z.value; D.arreter(); if (!b.texte.trim()) return avis('Rien n’a été dicté.'); ranger(); } }, b.but === 'solution' ? 'Enregistrer' : 'Ranger'))));
  maj(direct ? 'Appuie sur le micro pour parler.' : 'Touche le texte, puis le micro du clavier.');
  if (lancer) go(); // dans le même geste, sinon l'iPhone n'ouvre ni le micro ni le clavier
}
async function finBrouillon(message) { if (!await sauverNuit()) return; brouillon = null; await sauverBrouillon(true); ecran(); avis(message); }
async function ranger() {
  const b = brouillon;
  if (b.but === 'evt') { b.fiche = T.ranger(b.texte, b.heure); sauverBrouillon(true); return fiche(); }
  if (b.but === 'solution') {
    const e = nuit.entrees.find(x => x.id === b.id); if (!e) { b.but = 'evt'; return ranger(); }
    e.resultats = [e.resultats, T.nettoyer(b.texte)].filter(Boolean).join(' '); e.fait = true; return finBrouillon('Solution ajoutée.');
  }
  const r = T.rangerBilan(b.texte), cible = nuit[b.but].r;
  for (const [k, v] of Object.entries(r)) cible[k] = [cible[k]?.trim(), v].filter(Boolean).join(' ');
  quel = b.but; vue = 'bilans'; finBrouillon('Bilan rangé. Vérifie les cases.');
}
function fiche() {
  const b = brouillon, f = b.fiche, maj = (k, v) => { f[k] = v; sauverBrouillon(); };
  const zone = (k, nom) => h('label.champ', {}, h('span', {}, nom), h('textarea', { rows: 1, value: f[k] || '', oninput: e => { auto(e.target); maj(k, e.target.value); } }));
  const heure = h('input', { type: 'time', value: f.heure, onchange: e => maj('heure', e.target.value) });
  montrer(h('div.feuille', {}, h('h1', {}, b.id ? 'Modifier' : 'Vérifie et enregistre'),
    h('div.ligne', {}, h('label.champ', {}, h('span', {}, 'Heure'), heure),
      h('label.champ', {}, h('span', {}, 'Service'), h('input', { value: f.service, list: 'services', autocomplete: 'off', oninput: e => maj('service', e.target.value) }), h('datalist', { id: 'services' }, T.NOMS_SERVICES.map(s => h('option', { value: s }))))),
    zone('faits', 'Faits'), zone('actions', 'Actions'), zone('resultats', 'Résultats'),
    h('label.coche', {}, h('input', { type: 'checkbox', checked: !!f.aGerer, onchange: e => maj('aGerer', e.target.checked) }), 'À gérer ce matin'),
    b.id && f.aGerer && h('label.coche', {}, h('input', { type: 'checkbox', checked: !!f.fait, onchange: e => maj('fait', e.target.checked) }), 'C’est réglé'),
    h('div.duo', {}, h('button.creux', { onclick: async () => { if (!b.id && b.texte) { delete b.fiche; return dicter(); } brouillon = null; await sauverBrouillon(true); ecran(); } }, b.id || !b.texte ? 'Annuler' : 'Retour'),
      h('button.plein', { onclick: () => {
        if (!f.heure) return avis('Indique l’heure.'); if (![f.faits, f.actions, f.resultats].some(x => x?.trim())) return avis('Écris au moins les faits.');
        if (!f.aGerer) f.fait = false;
        const i = nuit.entrees.findIndex(x => x.id === b.id); if (i >= 0) nuit.entrees[i] = { ...f }; else { b.id = f.id = crypto.randomUUID(); nuit.entrees.push({ ...f }); }
        finBrouillon('Enregistré.');
      } }, 'Enregistrer')),
    b.id && nuit.entrees.some(x => x.id === b.id) && h('button.lien.danger', { onclick: () => { if (!confirm('Supprimer cette ligne ? C’est définitif.')) return; nuit.entrees = nuit.entrees.filter(x => x.id !== b.id); finBrouillon('Ligne supprimée.'); } }, 'Supprimer cette ligne')));
  app.querySelectorAll('textarea').forEach(auto);
}

// ---------- Réglages ----------
async function pageReglages() {
  const ids = (await C.noms('nuit:')).map(k => k.slice(5)).sort().reverse();
  const jours = Math.floor((Date.now() - (reglages.sauve || reglages.depuis)) / 864e5);
  const nom = champ('Nom du cadre', { value: reglages.cadre, autocapitalize: 'words' }), mdp = champ('Mot de passe des PDF', { value: reglages.mdp, type: 'text' });
  const sel = h('select', {}, h('option', { value: 'clavier' }, 'Micro du clavier'), h('option', { value: 'directe', disabled: !D.possible }, 'Un seul appui (passe par Apple)')); sel.value = reglages.dictee || 'clavier';
  const a = secret('Code actuel'), c1 = secret('Nouveau code'), c2 = secret('Répète le nouveau code'), p1 = secret('Phrase de sauvegarde', '12 caractères ou plus. À garder ailleurs que dans le téléphone.'), p2 = secret('Répète la phrase');
  const bloc = (t, champs, bt, f, ...x) => { const e = formulaire('', '', champs, bt, f, ...x); e.className = 'bloc'; e.firstChild.replaceWith(h('h2', {}, t)); return e; };
  let copie = null;
  montrer(h('header', {}, h('h1', {}, 'Réglages'), h('button.creux.petit', { onclick: ecran }, 'Fermer')), h('main', {},
    h('h2', {}, 'Nuits enregistrées'), ids.length ? h('section', {}, ids.map(id => h('button.carte', { onclick: async () => { await ouvrirNuit(id); vue = 'pdf'; ecran(); } }, h('strong', {}, T.dates(id).long)))) : h('p.vide', {}, 'Aucune pour l’instant.'),
    bloc('Sauvegarde', [p1, p2], 'Préparer la sauvegarde', async () => {
      if (p1.i.value.length < 12) throw new Error('La phrase doit faire au moins 12 caractères.'); if (p1.i.value !== p2.i.value) throw new Error('Les deux phrases sont différentes.');
      copie = new File([await C.sauvegarde(p1.i.value)], `Sauvegarde transmissions ${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' }); okCopie.hidden = false; avis('Prête. Touche « Enregistrer le fichier ».');
    }), h('p.aide', {}, reglages.sauve ? `Dernière sauvegarde : ${jours ? 'il y a ' + jours + ' jour' + (jours > 1 ? 's' : '') : 'aujourd’hui'}.` : 'Aucune sauvegarde. Si le téléphone est perdu, tout est perdu.'),
    bloc('PDF et dictée', [nom, mdp, { e: h('label.champ', {}, h('span', {}, 'Dictée'), sel) }], 'Enregistrer', async () => { if (!nom.i.value.trim()) throw new Error('Indique le nom du cadre.'); verifPdf(mdp.i.value); Object.assign(reglages, { cadre: nom.i.value.trim(), mdp: mdp.i.value, dictee: sel.value }); pdf = null; if (await garder('reglages', reglages)) avis('Enregistré.'); }),
    bloc('Changer le code', [a, c1, c2], 'Changer le code', async () => { verifCode(c1.i.value, c2.i.value); if (!await C.changerCode(a.i.value, c1.i.value)) throw new Error('Code actuel incorrect.'); [a, c1, c2].forEach(x => x.i.value = ''); avis('Code changé.'); }),
    h('button.creux', { onclick: verrouiller }, 'Verrouiller maintenant')));
  const okCopie = h('button.plein', { hidden: true, onclick: async () => { if (await partager(copie)) { reglages.sauve = Date.now(); await garder('reglages', reglages); pageReglages(); } } }, 'Enregistrer le fichier');
  app.querySelector('form.bloc').append(okCopie);
}

// ---------- Vie de l'appli ----------
for (const e of ['pointerdown', 'keydown', 'input']) addEventListener(e, () => { dernier = Date.now(); }, true);
const surveiller = () => { if (C.estOuvert() && Date.now() - dernier > VERROU_MS && !D.enCours()) verrouiller(); };
setInterval(surveiller, 15e3);
document.addEventListener('visibilitychange', async () => {
  if (!C.estOuvert()) return;
  if (document.hidden) { clearTimeout(tN); if (nuit) garder('nuit:' + nuit.id, nuit); if (brouillon) sauverBrouillon(true); app.classList.add('cache'); return; }
  app.classList.remove('cache'); surveiller();
});
if (location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(console.error);
C.existe().then(x => x ? codeOuverture() : installation()).catch(() => montrer(h('div.accueil', {}, h('h1', {}, 'Stockage indisponible'), h('p', {}, 'Ouvre l’appli depuis son icône, hors navigation privée.'))));
