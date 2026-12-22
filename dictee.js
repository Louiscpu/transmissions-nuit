// Écoute directe : à l'essai seulement. Apple ne la garantit pas dans une appli de l'écran d'accueil,
// elle peut se figer sans erreur. Un chien de garde la coupe alors et rend la main au micro du clavier.
const R = window.SpeechRecognition || window.webkitSpeechRecognition;
export const possible = !!R;
let rec = null, garde = 0;
export const enCours = () => !!rec;
const lacher = () => { clearTimeout(garde); const r = rec; rec = null; if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort ? r.abort() : r.stop(); } catch { /* déjà finie */ } } };
export const annuler = lacher;
// Demande la fin et attend les derniers mots, 1,5 s au plus.
export function arreter() {
  const r = rec; if (!r) return Promise.resolve();
  return new Promise(ok => { const fin = () => { lacher(); ok(); }; r.onend = fin; r.onerror = () => {}; clearTimeout(garde); garde = setTimeout(fin, 1500); try { r.stop(); } catch { fin(); } });
}
export function demarrer(zone, { change, pause, echec }) {
  lacher(); if (!R) return echec();
  const joint = (a, b) => !a ? b : !b ? a : a + (/\s$/.test(a) ? '' : ' ') + b.trimStart();
  const base = zone.value, r = rec = new R(); let entendu = false, erreur = '';
  const veiller = ms => { clearTimeout(garde); garde = setTimeout(() => { if (rec === r) { lacher(); entendu ? pause() : echec(); } }, ms); };
  r.lang = 'fr-FR'; r.continuous = true; r.interimResults = true;
  r.onresult = e => { entendu = true; let s = ''; for (const x of e.results) s = joint(s, x[0].transcript); zone.value = joint(base, s); change(); veiller(20000); };
  r.onerror = e => { erreur = e.error; };
  r.onend = () => { lacher(); entendu || erreur === 'no-speech' ? pause() : echec(); };
  try { r.start(); veiller(6000); } catch { lacher(); echec(); }
}
