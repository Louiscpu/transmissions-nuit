// Remet la parole en phrases courtes, par règles fixes. Rien n'est inventé :
// noms, chiffres et négations ne sont jamais modifiés.
import { norm, rang } from './tri.js';

// Langage parlé ou grossier → formulation professionnelle. Le sens est gardé, le ton change.
const L = '(?<![\\p{L}])', F = '(?![\\p{L}])';
// Quand un mot a plusieurs sens (bosse, merde, foutu), il n'est changé que dans un contexte sûr.
const INSULTE = "(?:connard|connasse|enfoirée?|salopard|salope|pétasse|abrutie?)";
const HS = (m, av) => /(?:patiente?s?|homme|femme|enfant|il|elle|je|on|madame|monsieur|infirmière?|docteur|médecin)\s*$/i.test(av) ? m : 'est hors service';
const MOTS = [
  ["c'(?:est|était) (?:vraiment |un peu |complètement )?(?:de )?la (?:grosse )?merde", "la situation est difficile"], ["c'(?:est|était) (?:vraiment |un peu |complètement )?(?:le |un )(?:gros )?(?:bordel|foutoir|boxon|souk|bazar)", "l'organisation est difficile"],
  ["c'(?:est|était) (?:vraiment )?n'importe quoi", "ce n'est pas adapté"], ["de la merde(?= (?:partout|par terre|sur|dans (?:le|son|les) (?:lit|draps?)))", "des selles"], ["de la merde", "des difficultés"], ["(?:dans|en) la merde", "en difficulté"],
  ["(?:a|ont) (?:mis|foutu) (?:le |la )(?:bordel|merde|bazar)", "a perturbé le service"], ["(?:fout|foutent|met|mettent) (?:le |la )(?:bordel|merde|bazar)", "perturbe le service"], ["(?:un|du) (?:gros )?bordel", "de la désorganisation"],
  ["(?:fait|font|faisait) (?:vraiment )?chier(?= (?:les?|la|tout|l'|mon|ma|mes))", "gêne"], ["(?:nous |me |m'|te |lui |leur )?(?:fait|font|faisait) (?:vraiment )?chier", "pose problème"], ["(?:nous |me |m'|te )?(?:casse|cassent) les (?:couilles|pieds)", "pose problème"],
  ["j'en ai (?:vraiment )?(?:plein le cul|marre|ras le bol)", "je signale une lassitude"], ["en a (?:vraiment )?(?:plein le cul|marre|ras le bol)", "signale une lassitude"],
  ["s'est barré", "est parti"], ["s'est barrée", "est partie"], ["se sont engueulée?s", "se sont disputés"], ["a (?:gueulé sur|engueulé)(?= )", "a haussé le ton contre"], ["a gueulé", "a haussé le ton"], ["gueule sur", "hausse le ton contre"], ["(?<=(?:il|elle|patiente?|homme|femme) )gueule", "hausse le ton"],
  ["a pété (?:un câble|les plombs|un plomb)", "s'est énervé"], ["pète (?:un câble|les plombs)", "s'énerve"], ["(?:est|était) (?:complètement )?(?:bourré|torché|saoul)", "est alcoolisé"], ["(?:est|était) (?:complètement )?(?:bourrée|torchée|saoule)", "est alcoolisée"],
  ["est (?:complètement )?(?:nase|naze|pourrie?|foutue?|niquée?|pétée?)", HS], ["chiante?", "difficile"], ["chiante?s", "difficiles"],
  ["(ce|cet|cette) " + INSULTE + " de", "$1"], ["(?:ce|cet|cette|un|une|le|la) " + INSULTE, "cette personne"],
  ["le mec", "l'homme"], ["ce mec", "cet homme"], ["mec", "homme"], ["mecs", "hommes"], ["meuf", "femme"], ["meufs", "femmes"], ["le (?:gosse|gamin)", "l'enfant"], ["ce (?:gosse|gamin)", "cet enfant"], ["(?:gosse|gamin)", "enfant"], ["(?:gosses|gamins)", "enfants"], ["toubib", "médecin"], ["toubibs", "médecins"], ["les flics", "la police"], ["flics", "policiers"],
  ["bouffer", "manger"], ["chuis", "je suis"], ["(je|il|elle|on) bosse", "$1 travaille"], ["bosser", "travailler"], ["(suis|est) crevé", "$1 fatigué"], ["(suis|est) crevée", "$1 fatiguée"],
].map(([a, b]) => [new RegExp(L + a + F, 'giu'), b]);
const JURONS = new RegExp('[\\s,]*' + L + "(?:putain(?: de (?:merde|bordel))?|bordel(?: de merde)?|merde|nom de dieu|de merde|à la con|vas-y|tu vois ce que je veux dire|et tout(?: et tout)?|machin|nanana|et cetera et cetera)" + F + ',?', 'giu');
// « j'ai pas » → « je n'ai pas » : la négation est complétée, jamais retirée.
const NEG = '(?:pas|jamais|rien|aucune?)'; // « plus » reste tel quel : il peut vouloir dire « davantage »
export function langage(t) {
  let s = t; for (const [a, b] of MOTS) s = typeof b === 'function' ? s.replace(a, (m, i, tout) => b(m, tout.slice(0, i))) : s.replace(a, b); s = s.replace(JURONS, '');
  s = s.replace(new RegExp(L + "(?<!n')(?:il )?y a (?=" + NEG + F + ')', 'giu'), "il n'y a ").replace(new RegExp(L + "(j')((?:ai|avais|aurai|arrive|étais) )(?=" + NEG + F + ')', 'giu'), "je n'$2").replace(new RegExp(L + "c'(est|était) (?=" + NEG + F + ')', 'giu'), (m, v) => v === 'est' ? "ce n'est " : "ce n'était ");
  s = s.replace(new RegExp(L + '(je|il|elle|on|ils|elles|nous|vous) (?!ne |n\')([\\p{L}]+) (?=' + NEG + F + ')', 'giu'), (m, p, v) => /^(?:nous|vous|me|te|se|le|la|les|lui|leur|y|en)$/i.test(v) ? m : `${p} ${/^[aeiouyéèêh]/i.test(v) ? "n'" : 'ne '}${v} `);
  // « la patiente elle est » → « la patiente est »
  s = s.replace(new RegExp(L + "((?:le|la|un|une|madame|monsieur) [\\p{L}-]+|l'[\\p{L}-]+),? (?:il|elle) (?=(?:est|a|était|avait|sera|va|n'est|n'a|ne|s'est|se) )", 'giu'), '$1 ');
  return s.replace(/\s+([,.])/g, '$1').replace(/^[\s,]+/, '').replace(/ {2,}/g, ' ');
}

const APRES_LIEN = /(?:^|[\s'])(?:que?|qu'|qui|quand|si|car|comme|dont|ou|mais|pour|lorsque|puisque|la|ce|et|puis|donc|alors|apres|ensuite)\s*$/;
export function phrases(texte) {
  let s = texte.normalize('NFC').replace(/[\u2019\u02bc]/g, "'").replace(/\s+/g, ' ').trim();
  s = langage(s);
  // Mots de remplissage
  s = s.replace(/(^|[\s,.])(?:euh+|heu+|hein|donc voilà|et voilà|voilà|en fait|du coup|tu vois|si tu veux|on va dire)(?=[\s,.!?]|$),?/gi, '$1')
    .replace(/(^|[.!?]\s*)(?:(?:alors|donc|bon|ben|bah|bref|et donc|et alors|ok|oui)[\s,]+)+/gi, '$1').replace(/[\s,]+quoi(?=\s*(?:[.!?]|$))/gi, '')
    .replace(/(^|\s)(le|la|les|un|une|de|des|du|je|il|elle|on|et|en|à|au|j'ai|l')(?:\s+\2)+(?=\s)/gi, '$1$2')
    .replace(/(^|[\s,])y (?=a\b)(?<!il y )/gi, '$1il y ');
  s = langage(s);
  // Coupures quand la dictée arrive sans ponctuation
  s = s.replace(/[\s,]+(?:et |puis |et puis )?(?:ensuite|après ça|et après|et puis)[\s,]+(?=(?:j'|je |on |nous |il |elle |ils |elles |le |la |les |l'|un |une ))/gi, '. ');
  s = s.replace(/[\s,]+(?:et |puis |et puis |donc |alors )(?=(?:j'ai|je|on a|nous avons)\s)/gi, '. ');
  s = s.replace(/[\s,]+et (?=(?:il|elle|(?:le|la) (?:patiente?|famille|médecin|cadre|fille|fils|mari|femme)) (?:est|a|n'est|n'a|était|refuse|demande|veut|ne) )/gi, '. ');
  s = s.replace(/\s+(?=(?:j'ai|on a|nous avons)\s)/gi, (m, i) => /[.!?:,;]$/.test(s.slice(0, i)) || APRES_LIEN.test(norm(s.slice(0, i))) || s.slice(0, i).split(/[.!?]/).at(-1).trim().split(' ').length < 3 ? ' ' : '. ');
  s = s.replace(/\s+([,.])/g, '$1').replace(/([,.])[\s,.]*(?=[,.])/g, '').replace(/\s{2,}/g, ' ').trim();
  return s.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase());
}

const DE = { le: 'du ', la: 'de la ', "l'": "de l'", les: 'des ', un: "d'un ", une: "d'une ", des: 'de ' };
const NOMS = { appele: 'Appel', transfere: 'Transfert', installe: 'Installation', verifie: 'Vérification', organise: 'Organisation', annule: 'Annulation', deplace: 'Déplacement', commande: 'Commande' };
const maj = s => s && s[0].toUpperCase() + s.slice(1);
function une(p) {
  const n = norm(p); let m;
  if ((m = /^il y a (?:eu )?(une?|des) ((?:\S+ ){1,3}?)qui (?=est|a|sont|ont|s'est|se|fait|demande)/.exec(n))) return maj(p.slice(p.toLowerCase().indexOf(m[1], 5), m[0].length - 4)) + p.slice(m[0].length);
  if ((m = /^il y a eu (?:une?|des) (?=\S)/.exec(n))) return maj(p.slice(m[0].length));
  const s = /^(?:j'ai|on a|nous avons) /.exec(n); if (!s) return p;
  const r = n.slice(s[0].length), o = p.slice(s[0].length);
  if ((m = /^(?:donne|accepte) (?:mon |notre |l')accord\b/.exec(r))) return 'Accord donné' + o.slice(m[0].length);
  if ((m = /^(?:eu|recu) (?:un |l')?appel /.exec(r))) return 'Appel ' + o.slice(m[0].length);
  if ((m = /^trouve (?:un|une) (remplacante?) ?/.exec(r))) return (maj(m[1]).replace('c', 'ç') + (/e$/.test(m[1]) ? ' trouvée ' : ' trouvé ') + o.slice(m[0].length)).replace(/ (?=[.,]|$)/g, '');
  if ((m = /^prevenu (le|la) ((?:[^\s.,]+)(?: (?:de|du|des|d')\s?[^\s.,]+)?)([.!?]?)$/.exec(r))) { const k = 'prevenu '.length + m[1].length + 1; return maj(o.slice(k, k + m[2].length)) + (m[1] === 'la' ? ' prévenue' : ' prévenu') + m[3]; }
  if ((m = /^(\w+) (?:(le|la|les|une?|des) |(l'))/.exec(r)) && NOMS[m[1]]) return `${NOMS[m[1]]} ${DE[m[2] || m[3]]}${o.slice(m[0].length)}`;
  if ((m = /^appele (?=pour )/.exec(r))) return 'Appel ' + o.slice(m[0].length);
  return p;
}
export const styler = t => (t.match(/[^.!?\n]+[.!?\n]*\s*/g) || []).map(p => une(p.trim())).filter(Boolean).join(' ');

// ---- « Rappelle-moi… » ----
const CHIFFRES = { une: 1, un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, dix: 10, quinze: 15, vingt: 20, trente: 30 };
export function extraireRappels(texte, date) {
  let reste = texte.normalize('NFC').replace(/[\u2019\u02bc]/g, "'"); const rappels = [];
  const re = /(?:[\s,]*\b(?:et|puis|donc|aussi))?[\s,]*\b(?:rappelles?[- ](?:le[- ])?(?:moi|toi)|rappelez[- ]moi|(?:fais|fait)[- ]moi penser|(?:mets|met)[- ]moi un rappel|(?:case )?rappel ?:)[\s,:]*([^.!?\n]*)[.!?]*/;
  for (let m; (m = re.exec(norm(reste)));) {
    const deb = m.index + m[0].indexOf(m[1], m[0].length - m[1].length - (/[.!?]*$/.exec(m[0])[0].length)), brut = reste.slice(deb, deb + m[1].length);
    reste = (reste.slice(0, m.index) + (reste.slice(0, m.index).trim() && !/[.!?]\s*$/.test(reste.slice(0, m.index)) ? '. ' : ' ') + reste.slice(m.index + m[0].length)).trim();
    const { quand, texte: t } = echeance(brut, date);
    rappels.push({ quand, texte: maj(t.replace(/^[\s,]*(?:que |qu'|de |d'|à |a )?(?:il faut |je dois )?(?:que |de |d')?/i, '').replace(/[\s,]+$/, '')) || 'Rappel' });
  }
  return { reste, rappels };
}
function echeance(t, date) {
  const n = norm(t); let m; const sans = m => (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  if ((m = /\bdans (\d+|une?|deux|trois|quatre|cinq|dix|quinze|vingt|trente) ?(minutes?|min|heures?|h)\b(?: et demie)?|\bdans une demi[- ]heure\b/.exec(n))) {
    const q = m[1] ? (+m[1] || CHIFFRES[m[1]]) * (/^h/.test(m[2]) ? 60 : 1) + (/demie/.test(m[0]) ? 30 : 0) : 30;
    return { quand: +date + q * 60e3, texte: sans(m) };
  }
  let h = 6, mn = 0, texte = t; // sans heure dite : 6 h du matin
  if ((m = /\b(?:a|vers|pour) (?:(\d{1,2}) ?(?:h|:|heures?)(?: ?(\d{2})| et (demie|quart))?|(minuit))(?![\da-z])(?: du matin)?/.exec(n)) && (m[4] || +m[1] < 24)) { h = m[4] ? 0 : +m[1]; mn = m[2] ? Math.min(59, +m[2]) : m[3] === 'demie' ? 30 : m[3] ? 15 : 0; texte = sans(m); }
  else if ((m = /\b(?:demain matin|ce matin|demain|au matin)\b/.exec(n))) texte = sans(m);
  const d = new Date(date); d.setHours(h, mn, 0, 0); if (d <= date) d.setDate(d.getDate() + 1);
  return { quand: +d, texte };
}
