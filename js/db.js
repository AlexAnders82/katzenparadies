// Katzenparadies — Datenhaltung in IndexedDB.
// Alles bleibt auf dem Gerät. Kein Server, kein Account.

const DB_NAME = 'katzenparadies';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('katzen')) {
        db.createObjectStore('katzen', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('sichtungen')) {
        const store = db.createObjectStore('sichtungen', { keyPath: 'id' });
        store.createIndex('katzeId', 'katzeId', { unique: false });
      }
      if (!db.objectStoreNames.contains('einstellungen')) {
        db.createObjectStore('einstellungen', { keyPath: 'schluessel' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeName, mode, arbeit) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const transaktion = db.transaction(storeName, mode);
    const store = transaktion.objectStore(storeName);
    let ergebnis;
    try {
      ergebnis = arbeit(store);
    } catch (fehler) {
      transaktion.abort();
      reject(fehler);
      return;
    }
    // Achtung: Bei einem `get` ohne Treffer ist `result` undefined. Früher hat
    // die Abfrage dann das Anfrage-Objekt selbst zurückgegeben — und damit sah
    // ein leerer Eintrag aus wie ein gefüllter. Deshalb hier am Typ entscheiden,
    // nicht am Wert.
    transaktion.oncomplete = () => resolve(
      ergebnis instanceof IDBRequest ? ergebnis.result : ergebnis,
    );
    transaktion.onerror = () => reject(transaktion.error);
    transaktion.onabort = () => reject(transaktion.error);
  }));
}

// Mehrere Stores in EINER Transaktion. IndexedDB bricht die ganze Transaktion
// ab, sobald eine einzelne Anfrage scheitert — genau das brauchen wir, wenn
// alles oder nichts gelten soll.
function txMehrere(storeNamen, mode, arbeit) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const transaktion = db.transaction(storeNamen, mode);
    const stores = {};
    for (const name of storeNamen) stores[name] = transaktion.objectStore(name);
    try {
      arbeit(stores);
    } catch (fehler) {
      transaktion.abort();
      reject(fehler);
      return;
    }
    transaktion.oncomplete = () => resolve();
    transaktion.onerror = () => reject(transaktion.error);
    transaktion.onabort = () => reject(transaktion.error);
  }));
}

export function neueId() {
  // crypto.randomUUID gibt es in Safari seit iOS 15.4 — Fallback für alles Ältere.
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export const katzen = {
  alle: () => tx('katzen', 'readonly', s => s.getAll()),
  speichern: katze => tx('katzen', 'readwrite', s => s.put(katze)).then(() => katze),
  loeschen: id => tx('katzen', 'readwrite', s => s.delete(id)),
};

export const sichtungen = {
  alle: () => tx('sichtungen', 'readonly', s => s.getAll()),
  zuKatze: katzeId => tx('sichtungen', 'readonly', s => s.index('katzeId').getAll(katzeId)),
  speichern: sichtung => tx('sichtungen', 'readwrite', s => s.put(sichtung)).then(() => sichtung),
  loeschen: id => tx('sichtungen', 'readwrite', s => s.delete(id)),
};

export const einstellungen = {
  async holen(schluessel, standard = null) {
    const eintrag = await tx('einstellungen', 'readonly', s => s.get(schluessel));
    return eintrag ? eintrag.wert : standard;
  },
  setzen: (schluessel, wert) =>
    tx('einstellungen', 'readwrite', s => s.put({ schluessel, wert })),
};

// Katze samt aller Sichtungen entfernen — Sichtungen hängen sonst als Waisen im
// Speicher. In einem Zug, sonst bliebe bei einem Abbruch die halbe Katze zurück.
export async function katzeKomplettLoeschen(katzeId) {
  await txMehrere(['katzen', 'sichtungen'], 'readwrite', stores => {
    // Über den Index laufen und unterwegs löschen — so liegt auch das Suchen in
    // derselben Transaktion, und zwischen Finden und Löschen klafft keine Lücke.
    const anfrage = stores.sichtungen.index('katzeId').openCursor(katzeId);
    anfrage.onsuccess = () => {
      const zeiger = anfrage.result;
      if (!zeiger) return;
      zeiger.delete();
      zeiger.continue();
    };
    stores.katzen.delete(katzeId);
  });
}

// Alles ersetzen — für das Zurückholen einer Sicherung. Beide Sammlungen in
// EINER Transaktion: Das ist der einzige Weg, der bestehende Daten vernichtet,
// also darf es hier keinen Halbstand geben. Scheitert irgendetwas (typisch: der
// Speicher ist voll), rollt IndexedDB alles zurück und die alte Sammlung steht
// unversehrt da.
export async function alleErsetzen(neueKatzen, neueSichtungen) {
  await txMehrere(['katzen', 'sichtungen'], 'readwrite', stores => {
    stores.katzen.clear();
    for (const katze of neueKatzen) stores.katzen.put(katze);
    stores.sichtungen.clear();
    for (const sichtung of neueSichtungen) stores.sichtungen.put(sichtung);
  });
}

// Fragt den Browser, den Speicher nicht bei Platznot wegzuräumen.
export async function speicherSichern() {
  if (!navigator.storage || !navigator.storage.persist) return false;
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function speicherBelegung() {
  if (!navigator.storage || !navigator.storage.estimate) return null;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return { belegt: usage || 0, gesamt: quota || 0 };
  } catch {
    return null;
  }
}
