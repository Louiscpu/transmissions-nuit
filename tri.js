// Tri des dictées : heure, service, faits / actions / résultats, absences.
// Aucune reformulation : on range ce qui a été dit, avec un nettoyage minimal.

// Retire accents et majuscules sans changer la longueur (les positions restent valables).
export function norm(s) {
  return [...s.normalize('NFC')].map(c => {
    const d = c.normalize('NFD')[0].toLowerCase();
    return d.length === c.length ? d : c;
  }).join('').replace(/[\u2019\u02bc]/g, "'");
}

const SERVICES = [
  ['Urgences pédiatriques', /\burgences? (?:pediatriques?|pediatrie|pedia|enfants?)\b/],
  ['Urgences adultes', /\burgences? adultes?\b/],
  ['Urgences', /\burgences\b/],
  ['SMUR', /\bsmur\b/],
  ['Réanimation', /\brea(?:nimation)?\b/],
  ['USIP', /\busip\b/],
  ['UHCD', /\buhcd\b/],
  ['Chirurgie', /\bchirurgies?\b/],
  ['Médecine', /\bmedecines?\b/],
  ['Cardiologie', /\bcardio(?:logie)?\b/],
  ['Neurologie', /\bneuro(?:logie)?\b/],
  ['Gynécologie / Maternité', /\b(?:gyneco(?:logie)?|maternite)\b/],
  ['Salle de naissance', /\bsalles? (?:de|d') ?(?:naissances?|accouchements?)\b/],
  ['Néonatologie', /\bneonat(?:ologie)?\b/],
  ['Pédiatrie', /\bpediatrie\b/],
  ['Gériatrie', /\bgeriatrie\b/],
  ['Psychiatrie', /\bpsychiatrie\b/],
  ['EHPAD', /\behpad\b/],
  ['SSR', /\bssr\b/],
  ['Bloc opératoire', /\bbloc\b/],
  ['Imagerie', /\b(?:imagerie|radiologie|scanner|irm)\b/],
  ['Laboratoire', /\blabo(?:ratoire)?\b/],
  ['Pharmacie', /\bpharmacie\b/],
  ['Sécurité', /\b(?:agents? de securite|service de securite|vigiles?)\b/],
  ['Technique', /\b(?:service technique|astreinte technique|technicien)\b/],
];
export const NOMS_SERVICES = SERVICES.map(s => s[0]);

export function trouverService(texte) {
  const n = norm(texte);
  let mieux = null;
  for (const [nom, re] of SERVICES) {
    const m = re.exec(n);
    if (m && (!mieux || m.index < mieux.i)) mieux = { nom, i: m.index };
  }
  return mieux ? mieux.nom : '';
}

// Heure dite en tête de dictée uniquement : « à 2h15, ... ». Ailleurs, elle fait partie du récit.
export function trouverHeure(texte) {
  const m = /^\s*(?:(?:a|vers|il est)\s+)?(?:(\d{1,2})\s*(?:h|:|heures?)\s*(\d{2}|et demie|et quart)?|(minuit)(?:\s+(\d{1,2}|et demie|et quart))?)(?![\da-z])[\s,.:;-]*/.exec(norm(texte));
  if (!m) return null;
  const h = m[3] ? 0 : +m[1];
  const mm = m[2] ?? m[4];
  const min = !mm ? 0 : mm === 'et demie' ? 30 : mm === 'et quart' ? 15 : +mm;
  if (h > 23 || min > 59) return null;
  return { heure: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`, reste: texte.normalize('NFC').slice(m[0].length) };
}

export function nettoyer(t) {
  let s = t.normalize('NFC').replace(/(^|[\s,])(?:euh+|heu+)(?=[\s,.!?]|$)[,]?/gi, '$1')
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ +([,.])/g, '$1').replace(/^[\s,.;:-]+/, '').replace(/[\s,;:]+$/, '').trim();
  if (!s) return '';
  s = s[0].toUpperCase() + s.slice(1);
  return /[.!?…)]$/.test(s) ? s : s + '.';
}

const ABSENCE = /\b(?:arrets? (?:de travail|maladie)|en arret(?! (?:cardi|respi))|sera absente?|est absente?|(?:ne |n')?(?:viendra|pourra) pas (?:venir|travailler|assurer|prendre)|ne viendra pas)\b/;
export const estAbsence = t => ABSENCE.test(norm(t));

// « action » / « résultat » ne sont des repères que s'ils ne sont pas dans une phrase (« les résultats du scanner »).
const PAS_REPERE = /(?:\b(?:les?|la|des?|du|un|une|ses|son|aux?|sans|avec|en|cette|ces|leurs?|bons?|mauvais|pas|aucune?)|\b[ldn]')\s*$/;
export function decouper(texte) {
  const t = texte.normalize('NFC'), n = norm(t);
  const reperes = [{ col: 'faits', i: 0, fin: 0 }];
  for (const m of n.matchAll(/\b(faits?|actions?|resultats?)\b\s*[:,.]?\s*/g)) {
    const avant = n.slice(0, m.index);
    const debutPhrase = /(?:^|[.!?\n,;:])\s*$/.test(avant);
    const mot = m[1][0] === 'f' ? 'faits' : m[1][0] === 'a' ? 'actions' : 'resultats';
    if (mot === 'faits' ? !(avant.trim() === '') : (PAS_REPERE.test(avant) && !debutPhrase)) continue;
    if (mot !== 'faits' && /^(?:de|du|des|d'|en attente)\b/.test(n.slice(m.index + m[0].length))) continue;
    reperes.push({ col: mot, i: m.index, fin: m.index + m[0].length });
  }
  const out = { faits: [], actions: [], resultats: [] };
  const explicite = reperes.some(r => r.col !== 'faits');
  reperes.forEach((r, k) => {
    const bout = t.slice(r.fin, reperes[k + 1]?.i ?? t.length);
    if (explicite || r.col !== 'faits') { out[r.col].push(bout); return; }
    let col = 'faits';
    (bout.match(/[^.!?\n]+[.!?\n]*/g) || []).forEach((ph, j) => {
      const p = norm(ph).trim();
      if (j > 0) {
        if (/^(?:finalement|au final|resolu|probleme (?:resolu|regle)|c'est regle)\b/.test(p)) col = 'resultats';
        else if (/^(?:j'ai|je |on a |nous avons|accord (?:donne|refuse))/.test(p)) col = 'actions';
      }
      out[col].push(ph.trim());
    });
  });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, nettoyer(v.map(x => x.trim()).filter(Boolean).join(' '))]));
}

export function ranger(texte, heureParDefaut) {
  const h = trouverHeure(texte);
  const corps = h ? h.reste : texte;
  return { heure: h ? h.heure : heureParDefaut, service: trouverService(corps), ...decouper(corps), aGerer: estAbsence(corps) };
}

// ---- Bilans ----
const L = [
  ['Urgences adultes', /\burgences? adultes?\b/],
  ['Urgences pédiatriques', /\burgences? (?:pediatriques?|pediatrie|enfants?)\b/],
  ['Urgences adultes', /\burgences\b/],
  ['Lits disponibles', /\b(?:tension (?:des |de |en )?lits?|lits? disponibles?)\b/],
  ['Gynécologie / Maternité', /\b(?:gyneco(?:logie)?|maternite)(?: ?(?:\/|et|-)? ?(?:gyneco(?:logie)?|maternite))?\b/],
  ['Salle de naissance', /\bsalles? (?:de|d') ?(?:naissances?|accouchements?)\b/],
  ['Néonatologie', /\bneonat(?:ologie)?\b/],
  ['Pédiatrie', /\bpediatrie\b/],
  ['Réanimation / USIP', /\b(?:rea(?:nimation)?|usip)(?: ?(?:\/|et) ?usip)?\b/],
  ['Chirurgie', /\bchirurgies?\b/],
  ['Médecine', /\bmedecines?\b/],
  ['UHCD', /\buhcd\b/],
];
export const RUBRIQUES = [...new Set(L.map(x => x[0])), 'Autre'];

export function rangerBilan(texte) {
  const t = texte.normalize('NFC'), n = norm(t), trouves = [];
  for (const [nom, re] of L) {
    for (const m of n.matchAll(new RegExp(re.source, 'g'))) {
      const avant = n.slice(0, m.index);
      const phrase = avant.slice(Math.max(...['.', '\n', ';', '!', '?', ','].map(c => avant.lastIndexOf(c))) + 1);
      const debut = /^\s*(?:(?:et|puis|en|aux?|a|pour) )?(?:(?:les?|la) )?$/.test(phrase);
      // « hébergement en chirurgie », « 4 lits de médecine » : c'est du récit, pas une nouvelle rubrique.
      const libre = nom !== 'Lits disponibles' && !/(?:\b(?:en|de|du|des|pour|la|les?|aux?|a|vers|et|une?|lits?|par|service|\d+)|\bd'|\/)\s*$/.test(phrase);
      if (debut || libre || /^tension/.test(m[0])) trouves.push({ nom, i: m.index - (debut ? phrase.trimStart().length : 0), fin: m.index + m[0].length });
    }
  }
  trouves.sort((a, b) => a.i - b.i || b.fin - a.fin);
  const nets = [];
  for (const x of trouves) if (!nets.length || x.i >= nets.at(-1).fin) nets.push(x);
  const out = {}, ajout = (nom, s) => { const c = nettoyer(s); if (c) out[nom] = out[nom] ? out[nom] + ' ' + c : c; };
  ajout('Autre', t.slice(0, nets[0]?.i ?? t.length));
  nets.forEach((x, k) => ajout(x.nom, t.slice(x.fin, nets[k + 1]?.i ?? t.length)));
  return out;
}

// ---- Temps : la nuit va de midi à midi ----
export const rang = h => { const [a, b] = h.split(':').map(Number); return (a * 60 + b + 720) % 1440; };
export const section = h => rang(h) < 540 ? 'astreinte' : 'nuit'; // avant 21 h
export function idNuit(d = new Date()) {
  const x = new Date(d); if (x.getHours() < 12) x.setDate(x.getDate() - 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function dates(id) {
  const [a, m, j] = id.split('-').map(Number), d = new Date(a, m - 1, j), e = new Date(a, m - 1, j + 1);
  const f = (x, o) => x.toLocaleDateString('fr-FR', o), num = { day: '2-digit', month: '2-digit', year: 'numeric' };
  return { long: `Nuit du ${f(d, { weekday: 'long', day: 'numeric', month: 'long' })} au ${f(e, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`,
    court: `Nuit du ${f(d, { day: 'numeric', month: 'short' })} au ${f(e, { day: 'numeric', month: 'short' })}`, du: f(d, num), au: f(e, num) };
}
