// Coffre : tout est chiffré (AES-256-GCM) avant d'être écrit dans l'iPhone.
// Une clé maître aléatoire chiffre les données ; elle est elle-même enfermée par le code.
const TOURS = 600000, enc = new TextEncoder(), dec = new TextDecoder();
const alea = n => crypto.getRandomValues(new Uint8Array(n));
let db, cle = null, brute = null, file = Promise.resolve();

const b64 = u => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
const deb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

function ouvrir() {
  return db ??= new Promise((ok, ko) => {
    const r = indexedDB.open('transmissions', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; ko(r.error); };
  });
}
async function tx(mode, fn) {
  const d = await ouvrir();
  return new Promise((ok, ko) => {
    const t = d.transaction('kv', mode), r = fn(t.objectStore('kv'));
    t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => ko(t.error);
  });
}
const lireBrut = k => tx('readonly', s => s.get(k));

async function cleDe(secret, sel, tours) {
  const m = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sel, iterations: tours }, m, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function enfermer(secret) {
  const sel = alea(16), iv = alea(12), k = await cleDe(secret, sel, TOURS);
  return { sel: b64(sel), iv: b64(iv), tours: TOURS, ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, brute))) };
}
async function liberer(secret, e) {
  const k = await cleDe(secret, deb64(e.sel), e.tours);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deb64(e.iv) }, k, deb64(e.ct)));
}
const charger = async b => { brute = b; cle = await crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt']); };

export const existe = async () => !!(await lireBrut('verrou'));
export const estOuvert = () => !!cle;
export async function creer(code) {
  if (await existe()) throw new Error('Un coffre existe déjà.');
  await charger(alea(32));
  const v = await enfermer(code);
  await tx('readwrite', s => s.put(v, 'verrou'));
}
export async function deverrouiller(code) {
  let b;
  try { b = await liberer(code, await lireBrut('verrou')); } catch { return false; }
  await charger(b); return true;
}
export async function verrouiller() { await file.catch(() => {}); cle = null; brute?.fill(0); brute = null; }
export async function changerCode(ancien, nouveau) {
  try { await liberer(ancien, await lireBrut('verrou')); } catch { return false; }
  const v = await enfermer(nouveau);
  await tx('readwrite', s => s.put(v, 'verrou')); return true;
}

// Les écritures passent une par une, dans l'ordre.
export function ecrire(nom, valeur) {
  const k = cle, clair = enc.encode(JSON.stringify(valeur));
  if (!k) return Promise.reject(new Error('Coffre verrouillé'));
  const p = file.catch(() => {}).then(async () => {
    const iv = alea(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(nom) }, k, clair));
    await tx('readwrite', s => s.put({ iv, ct }, 'd:' + nom));
  });
  file = p; return p;
}
export async function lire(nom) {
  const e = await lireBrut('d:' + nom); if (!e) return null;
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.iv, additionalData: enc.encode(nom) }, cle, e.ct)));
}
export const effacer = nom => file = file.catch(() => {}).then(() => tx('readwrite', s => s.delete('d:' + nom)));
export async function noms(prefixe) {
  return (await tx('readonly', s => s.getAllKeys())).filter(k => k.startsWith('d:' + prefixe)).map(k => k.slice(2));
}

export async function sauvegarde(phrase) {
  await file;
  const donnees = {};
  for (const n of await noms('')) { const e = await lireBrut('d:' + n); donnees[n] = [b64(e.iv), b64(e.ct)]; }
  return JSON.stringify({ format: 'transmissions-nuit', v: 1, verrou: await enfermer(phrase), donnees });
}
export async function restaurer(texte, phrase, code) {
  if (await existe()) throw new Error('Un coffre existe déjà.');
  let s; try { s = JSON.parse(texte); } catch { throw new Error('Ce fichier n’est pas une sauvegarde.'); }
  if (s.format !== 'transmissions-nuit' || s.v !== 1) throw new Error('Ce fichier n’est pas une sauvegarde.');
  if (!(s.verrou.tours > 0 && s.verrou.tours <= 5e6)) throw new Error('Sauvegarde abîmée.');
  let b; try { b = await liberer(phrase, s.verrou); } catch { throw new Error('Phrase de sauvegarde incorrecte.'); }
  await charger(b);
  try {
    // Tout vérifier avant d'écrire quoi que ce soit.
    const lignes = [];
    for (const [n, [iv, ct]] of Object.entries(s.donnees)) {
      const e = { iv: deb64(iv), ct: deb64(ct) };
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.iv, additionalData: enc.encode(n) }, cle, e.ct);
      lignes.push([n, e]);
    }
    const v = await enfermer(code);
    await tx('readwrite', st => { for (const [n, e] of lignes) st.put(e, 'd:' + n); st.put(v, 'verrou'); });
  } catch { cle = brute = null; throw new Error('Sauvegarde abîmée, rien n’a été restauré.'); }
}
