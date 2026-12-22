// Envoi du PDF, déjà chiffré, par le relais Google du propriétaire. Le relais n'accepte que des adresses prévues.
const FORME = /^(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)#([\w-]{24,})$/;
export const lienValide = l => FORME.test(l || '');
export async function envoyerPdf({ lien, a, fichier, id }) {
  const [, url, cle] = FORME.exec(lien), u = new Uint8Array(await fichier.arrayBuffer()); let s = ''; for (const x of u) s += String.fromCharCode(x);
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
  try {
    // text/plain : pas de requête préalable, que le relais ne sait pas traiter.
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ cle, a, id, nom: fichier.name, pdf: btoa(s) }), signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    const j = await r.json(); if (!j.ok) throw new Error(j.erreur || 'Le relais a refusé l’envoi.');
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Pas de réponse. Réessaie : il ne partira pas en double.');
    if (e instanceof TypeError) throw new Error('Pas de connexion. Rien n’est parti, réessaie.');
    if (e instanceof SyntaxError) throw new Error('Réponse inattendue du relais. Vérifie le lien d’envoi.');
    throw e;
  } finally { clearTimeout(t); }
}
