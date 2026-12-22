// Coffre : tout est chiffré (AES-256-GCM) avant d'être écrit dans l'iPhone.
// Une clé maître aléatoire chiffre les données ; elle est elle-même enfermée par le code.
const TOURS = 600000, enc = new TextEncoder(), dec = new TextDecoder();
const alea = n => crypto.getRandomValues(new Uint8Array(n));
let db, cle = null, file = Promise.resolve();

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
async function enfermer(secret, brute) {
  const sel = alea(16), iv = alea(12), k = await cleDe(secret, sel, TOURS);
  return { sel: b64(sel), iv: b64(iv), tours: TOURS, ct: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, brute))) };
}
async function liberer(secret, e) {
  const k = await cleDe(secret, deb64(e.sel), e.tours);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deb64(e.iv) }, k, deb64(e.ct)));
}
const charger = async b => { cle = await crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt']); };

export const existe = async () => !!(await lireBrut('verrou'));
export const estOuvert = () => !!cle;
export async function creer(code) {
  if (await existe()) throw new Error('Un coffre existe déjà.');
  const b = alea(32), v = await enfermer(code, b); await charger(b); b.fill(0);
  await tx('readwrite', s => s.put(v, 'verrou')); await ouvrirSession();
}
export async function deverrouiller(code) {
  let b;
  try { b = await liberer(code, await lireBrut('verrou')); } catch { return false; }
  await charger(b); b.fill(0); await ouvrirSession(); return true;
}
export async function verrouiller() { await file.catch(() => {}); cle = null; await tx('readwrite', s => s.delete('session')); }

// Ouvert pour une heure, même si l'iPhone ferme l'appli. La clé gardée ici ne peut pas être extraite du navigateur.
export const DUREE = 60 * 60e3; let finSession = 0;
async function ouvrirSession() { finSession = Date.now() + DUREE; await tx('readwrite', s => s.put({ cle, fin: finSession }, 'session')); }
export const perimee = () => Date.now() >= finSession || finSession - Date.now() > DUREE;
export async function reprendre() {
  const x = await lireBrut('session'); if (!x) return false; finSession = x.fin;
  if (perimee()) { await tx('readwrite', s => s.delete('session')); return false; }
  cle = x.cle; return true;
}

// Face ID : une clé d'accès de l'iPhone fournit un secret qui enferme lui aussi la clé maître.
const PRF = enc.encode('transmissions-nuit/coffre/1');
export const facePossible = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; } };
export const faceActive = async () => !!(await lireBrut('face'));
const cleFace = async secret => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: PRF }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
async function secretFace(id) {
  const c = await navigator.credentials.get({ publicKey: { challenge: alea(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }], userVerification: 'required', extensions: { prf: { eval: { first: PRF } } } } });
  return c.getClientExtensionResults().prf?.results?.first;
}
export async function activerFace(code) {
  let b; try { b = await liberer(code, await lireBrut('verrou')); } catch { throw new Error('Code incorrect.'); }
  try {
    const c = await navigator.credentials.create({ publicKey: { challenge: alea(32), rp: { id: location.hostname, name: 'Transmissions' }, user: { id: alea(16), name: 'Transmissions', displayName: 'Transmissions' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' }, extensions: { prf: { eval: { first: PRF } } } } });
    const secret = c.getClientExtensionResults().prf?.results?.first || await secretFace(c.rawId);
    if (!secret) throw new Error('Cet iPhone ne permet pas Face ID ici. Le code reste actif.');
    const iv = alea(12), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cleFace(secret), b));
    await tx('readwrite', s => s.put({ id: new Uint8Array(c.rawId), iv, ct }, 'face'));
  } catch (e) { throw e.name === 'NotAllowedError' ? new Error('Face ID annulé. Le code reste actif.') : e; } finally { b.fill(0); }
}
export async function ouvrirFace() {
  const f = await lireBrut('face'), secret = await secretFace(f.id); if (!secret) throw new Error('Face ID indisponible. Utilise le code.');
  const b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: f.iv }, await cleFace(secret), f.ct)); await charger(b); b.fill(0); await ouvrirSession();
}
export async function changerCode(ancien, nouveau) {
  let b; try { b = await liberer(ancien, await lireBrut('verrou')); } catch { return false; }
  const v = await enfermer(nouveau, b); b.fill(0);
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
