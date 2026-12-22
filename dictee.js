// Dictée directe (un seul appui). Si l'iPhone la refuse, on se rabat sur le micro du clavier.
const R = window.SpeechRecognition || window.webkitSpeechRecognition;
export const possible = !!R;
let rec = null, voulu = false;
export const enCours = () => voulu;
export function arreter() { voulu = false; try { rec?.stop(); } catch { /* déjà arrêtée */ } }
export function demarrer(zone, { change, fin, echec }) {
  if (!R) return echec('absente');
  arreter(); voulu = true;
  const joint = (a, b) => !a ? b : !b ? a : a + (/\s$/.test(a) ? '' : ' ') + b.trimStart();
  const lancer = () => {
    const moi = rec = new R(), base = zone.value; let debut = Date.now(), erreur = '';
    moi.lang = 'fr-FR'; moi.continuous = true; moi.interimResults = true;
    moi.onresult = e => { if (rec !== moi) return; let s = ''; for (const r of e.results) s = joint(s, r[0].transcript); zone.value = joint(base, s); change(); };
    moi.onerror = e => { erreur = e.error; };
    moi.onend = () => {
      if (rec !== moi) return;
      if (erreur && !['no-speech', 'aborted'].includes(erreur)) { voulu = false; rec = null; return echec(erreur); }
      if (voulu && Date.now() - debut > 1000 && zone.isConnected) { try { return lancer(); } catch { /* on s'arrête */ } }
      voulu = false; rec = null; fin();
    };
    moi.start();
  };
  try { lancer(); } catch { voulu = false; rec = null; echec('refus'); }
}
