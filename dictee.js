// Dictée en un appui. Sur les iPhone récents, une écoute coupée de force rend les suivantes sourdes (WebKit 321436).
// Deux précautions connues : l'iPhone dit un mot juste avant d'écouter, et une écoute n'est jamais coupée : elle finit seule au silence.
const R = window.SpeechRecognition || window.webkitSpeechRecognition;
export const possible = !!R;
let s = null, vivante = null, sansVoix = false; // s : dictée en cours ; vivante : écoute pas encore finie côté iPhone
const W = ms => new Promise(r => setTimeout(r, ms));
export const enCours = () => !!s;
// Oublie la dictée sans couper l'écoute. couper : seulement si elle est déjà sourde ou si l'appli se verrouille.
export function annuler(couper) { if (s) { clearTimeout(s.garde); s = null; } if (couper && vivante) { try { vivante.r.abort(); } catch { /* finie */ } } }
const joint = (a, b) => !a ? b : !b ? a : a + (/\s$/.test(a) ? '' : ' ') + b.trimStart();

function dire(mot) {
  const v = window.speechSynthesis; if (sansVoix || !v || !window.SpeechSynthesisUtterance) return null;
  return new Promise(ok => { const u = new SpeechSynthesisUtterance(mot); u.lang = 'fr-FR'; u.rate = 1.15; u.onend = u.onerror = ok; setTimeout(ok, 2500); v.cancel(); v.speak(u); dire.u = u; }); // u gardé : sinon « end » peut se perdre
}
// Doit être appelé dans le geste. ecoute : le micro est ouvert ; silence : elle ne parle plus ; echec(raison) : passer au clavier.
export function demarrer(zone, suivi) {
  annuler(); s = { zone, suivi, garde: 0, entendu: false }; lancer(s, 'Je t’écoute');
}
async function lancer(moi, mot) {
  const voix = dire(mot); moi.suivi.attends();
  if (voix || vivante) { await voix; if (vivante) await Promise.race([vivante.fin, W(5000)]); if (s !== moi) return; }
  let r, fini, entendu = false, erreur = ''; const base = moi.zone.value;
  const rater = raison => { if (s === moi) { annuler(); moi.suivi.echec(raison); } };
  try { r = new R(); } catch { return rater('absent'); }
  const v = vivante = { r, fin: new Promise(ok => fini = ok) };
  const veiller = () => { clearTimeout(moi.garde); moi.garde = setTimeout(() => { if (s === moi && !entendu) moi.entendu ? moi.suivi.silence() : rater('muet'); }, 10000); };
  r.lang = 'fr-FR'; r.continuous = false; r.interimResults = true;
  r.onaudiostart = r.onstart = () => { if (s === moi && !entendu) { moi.suivi.ecoute(); veiller(); } };
  r.onresult = e => { if (s !== moi) return; entendu = moi.entendu = true; clearTimeout(moi.garde); let t = ''; for (const x of e.results) t = joint(t, x[0].transcript); moi.zone.value = joint(base, t); moi.dernier = Date.now(); moi.suivi.change(); };
  r.onerror = e => { erreur = e.error; };
  r.onend = () => {
    if (vivante === v) vivante = null; fini(); if (s !== moi) return; clearTimeout(moi.garde);
    if (entendu) return moi.finir ? moi.finir() : lancer(moi, 'Oui ?'); // simple pause : on reprend l'écoute
    if (moi.finir) return moi.finir();
    if (['not-allowed', 'service-not-allowed'].includes(erreur) && voix && !moi.entendu) { sansVoix = true; annuler(); return moi.suivi.encore(); } // l'iPhone exige un appui juste avant
    if (moi.entendu || !erreur || erreur === 'no-speech' || erreur === 'aborted') return moi.suivi.silence();
    rater(erreur);
  };
  try { r.start(); veiller(); } catch (e) { vivante = null; fini(); rater(e.name); }
}
// Elle a fini : on attend les derniers mots, sans couper l'écoute.
export async function terminer() {
  const moi = s; if (!moi) return; window.speechSynthesis?.cancel();
  const t0 = Date.now(), fin = new Promise(ok => { moi.finir = ok; }); if (!vivante) moi.finir();
  const calme = (async () => { while (Date.now() - Math.max(t0, moi.dernier || 0) < 1300 && Date.now() - t0 < 6000) await W(100); })();
  await Promise.race([fin, calme]); if (s === moi) annuler();
}
