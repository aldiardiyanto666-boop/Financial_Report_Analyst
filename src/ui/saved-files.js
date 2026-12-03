// Simpan angka laporan yang sudah dibaca (bukan file aslinya) di IndexedDB browser ini,
// supaya refresh atau membuka ulang tab tidak mengharuskan unggah ulang. Tidak dikirim ke mana pun.
// Tombol "Kosongkan" menghapusnya. Bila IndexedDB tidak tersedia (mode privat tertentu), semua fungsi diam saja.

const DB = 'finance-advisor';
const STORE = 'kv';
const KEY = 'uploaded-companies';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Map ticker -> { name, files: [{ name, kind, doc }] } menjadi data yang bisa disimpan. */
export function serializeCompanies(companies, active) {
  return { version: 1, savedAt: new Date().toISOString(), active, companies: [...companies.entries()].map(([t, c]) => [t, { name: c.name, files: c.files.map(({ name, kind, doc }) => ({ name, kind, doc })) }]) };
}

/** Kebalikan serializeCompanies; data rusak atau versi lain diabaikan. */
export function deserializeCompanies(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.companies)) return null;
  const companies = new Map();
  for (const [t, c] of data.companies) {
    if (typeof t !== 'string' || !c || !Array.isArray(c.files)) continue;
    const files = c.files.filter((f) => f && typeof f.name === 'string' && f.doc && typeof f.doc === 'object');
    if (files.length) companies.set(t, { name: c.name || t, files });
  }
  if (!companies.size) return null;
  return { companies, active: companies.has(data.active) ? data.active : [...companies.keys()][0], savedAt: data.savedAt || null };
}

export async function saveCompanies(companies, active) {
  try {
    if (!companies.size) await tx('readwrite', (s) => s.delete(KEY));
    else await tx('readwrite', (s) => s.put(serializeCompanies(companies, active), KEY));
    return true;
  } catch {
    return false;
  }
}

export async function loadCompanies() {
  try {
    return deserializeCompanies(await tx('readonly', (s) => s.get(KEY)));
  } catch {
    return null;
  }
}
