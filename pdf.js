// PDF A4 écrit sans aucune bibliothèque, chiffré en AES-256 (PDF 2.0, révision 6).
import { rang, section, dates, RUBRIQUES } from './tri.js';

const cp = { '€': 128, '‚': 130, '„': 132, '…': 133, '‹': 139, 'Œ': 140, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, '›': 155, 'œ': 156, 'Ÿ': 159 };
const N = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const B = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const SPECIAL = { '’': 278, '‘': 278, '…': 1000, '—': 1000, 'œ': 944, 'Œ': 1000, '°': 400, '•': 350, '\u00a0': 278, '·': 278 };
const propre = s => [...String(s).normalize('NFC').replace(/[\u202f\u2009\t]/g, ' ')].map(c => {
  const k = c.codePointAt(0);
  if (c === '\n' || (k >= 32 && k < 127) || (k >= 160 && k < 256) || cp[c]) return c;
  const d = c.normalize('NFKD')[0]; return d.charCodeAt(0) < 127 && d >= ' ' ? d : '?';
}).join('');
const largeur = (s, gras, t) => { let w = 0; for (const c of s) { const k = c.normalize('NFD').charCodeAt(0); w += SPECIAL[c] ?? (gras ? B : N)[k - 32] ?? 556; } return w * t / 1000; };
const chaine = s => '<' + [...s].map(c => (cp[c] ?? c.charCodeAt(0)).toString(16).padStart(2, '0')).join('') + '>';

function lignes(texte, gras, t, max) {
  const out = [];
  for (const par of propre(texte).split('\n')) {
    let l = '';
    for (let mot of par.split(' ')) {
      while (largeur(mot, gras, t) > max) { // mot plus large que la colonne
        let i = mot.length; while (i > 1 && largeur(mot.slice(0, i), gras, t) > max) i--;
        if (l) { out.push(l); l = ''; }
        out.push(mot.slice(0, i)); mot = mot.slice(i);
      }
      const e = l ? l + ' ' + mot : mot;
      if (largeur(e, gras, t) > max) { out.push(l); l = mot; } else l = e;
    }
    out.push(l);
  }
  while (out.length > 1 && !out.at(-1)) out.pop();
  return out;
}

const ENCRE = '0.10 0.13 0.20', GRIS = '0.40 0.44 0.52', BLEU = '0.11 0.25 0.45', PALE = '0.93 0.95 0.98', FILET = '0.80 0.84 0.90', ALERTE = '0.70 0.28 0.05';
const G = 36, W = 523, BAS = 48, HAUT = 806;

export function pages(nuit, cadre) {
  const ps = []; let p, y;
  const nouvelle = () => { p = []; ps.push(p); y = HAUT; };
  const txt = (s, x, yy, t, { gras, c = ENCRE } = {}) => p.push(`BT /F${gras ? 2 : 1} ${t} Tf ${c} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${chaine(propre(s))} Tj ET`);
  const rect = (x, yy, w, h, c) => p.push(`${c} rg ${x} ${yy.toFixed(2)} ${w} ${h.toFixed(2)} re f`);
  const place = h => { if (y - h < BAS) { nouvelle(); return true; } return false; };
  nouvelle();
  const d = dates(nuit.id);
  rect(0, 758, 595, 84, BLEU);
  txt('TRANSMISSIONS CADRES DE NUIT', G, 806, 16, { gras: 1, c: '1 1 1' });
  txt('Direction des soins', G, 789, 10, { c: '0.85 0.90 0.97' });
  txt(`Nuit du ${d.du} au ${d.au}`, G, 770, 11, { gras: 1, c: '1 1 1' });
  y = 738;
  txt('Cadre : ', G, y, 10, { c: GRIS }); txt(cadre || '-', G + 38, y, 10, { gras: 1 });
  if (nuit.adg) { txt('ADG : ', G + 260, y, 10, { c: GRIS }); txt(nuit.adg, G + 293, y, 10, { gras: 1 }); }
  if (nuit.hDebut || nuit.hFin) {
    y -= 16; if (nuit.hDebut) { txt('Début : ', G, y, 10, { c: GRIS }); txt(nuit.hDebut, G + 38, y, 10, { gras: 1 }); }
    if (nuit.hFin) { txt('Fin : ', G + 260, y, 10, { c: GRIS }); txt(nuit.hFin, G + 293, y, 10, { gras: 1 }); }
  }
  y -= 26;

  const titre = (s, h) => { place(64); txt(s, G, y, 12.5, { gras: 1, c: BLEU }); if (h) txt(h, G + W - largeur(h, 0, 9.5), y, 9.5, { c: GRIS }); y -= 8; rect(G, y, W, 1.2, BLEU); y -= 4; };

  // Une ligne de tableau, coupée proprement si elle dépasse la page.
  const rangee = (cells, cols, entete) => {
    const T = 9.5, I = 12.2, ls = cells.map((c, i) => c.t ? lignes(c.t, c.gras, T, cols[i] - 10) : []);
    const n = Math.max(1, ...ls.map(l => l.length)); let k = 0;
    while (k < n) {
      let libre = Math.floor((y - BAS - 10) / I);
      if (libre < Math.min(n - k, 3)) { nouvelle(); entete?.(); libre = Math.floor((y - BAS - 10) / I); }
      const m = Math.min(libre, n - k); let x = G;
      ls.forEach((l, i) => { l.slice(k, k + m).forEach((s, j) => s && txt(s, x + 5, y - 11.5 - j * I, T, cells[i])); x += cols[i]; });
      y -= m * I + 7; rect(G, y, W, 0.6, FILET); k += m;
    }
  };
  const bilan = (nom, b) => {
    titre(nom, b?.heure ? b.heure.replace(':', ' h ') : '');
    const r = RUBRIQUES.filter(k => b?.r?.[k]?.trim());
    if (!r.length) { txt('Non renseigné.', G + 5, y - 12, 9.5, { c: GRIS }); y -= 20; }
    r.forEach(k => rangee([{ t: k, gras: 1 }, { t: b.r[k] }], [140, W - 140]));
    y -= 22;
  };
  const cols = [42, 88, 180, 108, 105];
  const entete = () => { rect(G, y - 17, W, 17, PALE); let x = G; ['Heure', 'Service', 'Faits', 'Actions', 'Résultats'].forEach((s, i) => { txt(s, x + 5, y - 12, 9, { gras: 1, c: BLEU }); x += cols[i]; }); y -= 17; };
  const table = (nom, h, sec) => {
    const es = nuit.entrees.filter(e => section(e.heure) === sec).sort((a, b) => rang(a.heure) - rang(b.heure));
    titre(nom, h);
    if (!es.length) { txt('Aucun événement noté.', G + 5, y - 12, 9.5, { c: GRIS }); y -= 20; }
    else { entete(); es.forEach(e => {
      const att = e.aGerer && !e.fait;
      rangee([{ t: e.heure.replace(':', 'h'), gras: 1 }, { t: e.service }, { t: e.faits }, { t: e.actions }, { t: att ? (e.resultats ? e.resultats + '\n' : '') + 'En attente' : e.resultats, c: att ? ALERTE : ENCRE }], cols, entete);
    }); }
    y -= 22;
  };
  bilan('Bilan de début de nuit', nuit.debut);
  table('Astreinte', '16 h - 21 h', 'astreinte');
  table('Nuit', '21 h - 7 h', 'nuit');
  bilan('Bilan de fin de nuit', nuit.fin);
  ps.forEach((q, i) => { p = q; txt('Document confidentiel - ne pas diffuser hors du service', G, 26, 8, { c: GRIS }); const s = `Page ${i + 1} / ${ps.length}`; txt(s, G + W - largeur(s, 0, 8), 26, 8, { c: GRIS }); });
  return ps.map(q => q.join('\n'));
}

// ---- Chiffrement ----
const S = crypto.subtle, alea = n => crypto.getRandomValues(new Uint8Array(n));
const colle = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { r.set(x, i); i += x.length; } return r; };
const hex = u => '<' + [...u].map(x => x.toString(16).padStart(2, '0')).join('') + '>';
async function cbc(k, iv, d) { return new Uint8Array(await S.encrypt({ name: 'AES-CBC', iv }, await S.importKey('raw', k, 'AES-CBC', false, ['encrypt']), d)); }
const cbcSans = async (k, iv, d) => (await cbc(k, iv, d)).slice(0, d.length); // sans bourrage
const sha = async (n, d) => new Uint8Array(await S.digest('SHA-' + n, d));
async function hachage(mdp, sel, u = new Uint8Array()) {
  let K = await sha(256, colle(mdp, sel, u));
  for (let i = 1; ; i++) {
    const un = colle(mdp, K, u), K1 = new Uint8Array(un.length * 64);
    for (let j = 0; j < 64; j++) K1.set(un, j * un.length);
    const E = await cbcSans(K.slice(0, 16), K.slice(16, 32), K1);
    K = await sha([256, 384, 512][E.slice(0, 16).reduce((a, b) => a + b, 0) % 3], E);
    if (i >= 64 && E.at(-1) <= i - 32) return K.slice(0, 32);
  }
}
async function protection(mdp) {
  const zero = new Uint8Array(16), cle = alea(32), pw = new TextEncoder().encode(mdp), maitre = alea(32);
  const uv = alea(8), uk = alea(8), U = colle(await hachage(pw, uv), uv, uk), UE = await cbcSans(await hachage(pw, uk), zero, cle);
  const ov = alea(8), ok = alea(8), O = colle(await hachage(maitre, ov, U), ov, ok), OE = await cbcSans(await hachage(maitre, ok, U), zero, cle);
  const perms = await cbcSans(cle, zero, colle(new Uint8Array([252, 255, 255, 255, 255, 255, 255, 255, 84, 97, 100, 98]), alea(4)));
  return { cle, dict: `<</Filter/Standard/V 5/R 6/Length 256/P -4/O${hex(O)}/U${hex(U)}/OE${hex(OE)}/UE${hex(UE)}/Perms${hex(perms)}/CF<</StdCF<</CFM/AESV3/AuthEvent/DocOpen/Length 32>>>>/StmF/StdCF/StrF/StdCF/EncryptMetadata true>>` };
}

export async function creerPdf(nuit, cadre, mdp) {
  if (!mdp) throw new Error('Mot de passe du PDF manquant');
  const prot = await protection(mdp), ps = pages(nuit, cadre), e = new TextEncoder(), morceaux = [], pos = []; let taille = 0;
  const met = x => { const u = typeof x === 'string' ? e.encode(x) : x; morceaux.push(u); taille += u.length; };
  const obj = (n, ...c) => { pos[n] = taille; met(`${n} 0 obj\n`); c.forEach(met); met('\nendobj\n'); };
  met('%PDF-2.0\n'); met(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${ps.length}/Kids[${ps.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}]>>`);
  obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>');
  obj(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
  obj(5, prot.dict);
  for (let i = 0; i < ps.length; i++) {
    obj(6 + 2 * i, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${7 + 2 * i} 0 R>>`);
    const iv = alea(16), c = colle(iv, await cbc(prot.cle, iv, e.encode(ps[i])));
    obj(7 + 2 * i, `<</Length ${c.length}>>stream\n`, c, '\nendstream');
  }
  const x = taille, id = hex(alea(16));
  met(`xref\n0 ${pos.length}\n0000000000 65535 f \n` + pos.slice(1).map(p => String(p).padStart(10, '0') + ' 00000 n \n').join(''));
  met(`trailer\n<</Size ${pos.length}/Root 1 0 R/Encrypt 5 0 R/ID[${id}${id}]>>\nstartxref\n${x}\n%%EOF\n`);
  return colle(...morceaux);
}
