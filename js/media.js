// Katzenparadies — Bilder aufbereiten.
// iPhone-Fotos sind 3–5 MB groß. So viel braucht ein Fotobuch nicht:
// wir rechnen sie auf eine sinnvolle Kantenlänge herunter, bevor sie gespeichert werden.

const GROSS_MAX = 1600;   // Foto im Steckbrief
const MINI_MAX = 600;     // Kachel im Katzenbuch

export function bildLaden(datei) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(datei);
    const bild = new Image();
    bild.onload = () => { URL.revokeObjectURL(url); resolve(bild); };
    bild.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Dieses Bild konnte nicht geöffnet werden.'));
    };
    // Browser drehen das Bild anhand der EXIF-Ausrichtung von selbst,
    // solange wir es über ein <img> laden — genau deshalb dieser Weg.
    bild.src = url;
  });
}

function aufLeinwand(bild, maxKante) {
  const faktor = Math.min(1, maxKante / Math.max(bild.naturalWidth, bild.naturalHeight));
  const breite = Math.max(1, Math.round(bild.naturalWidth * faktor));
  const hoehe = Math.max(1, Math.round(bild.naturalHeight * faktor));
  const leinwand = document.createElement('canvas');
  leinwand.width = breite;
  leinwand.height = hoehe;
  const stift = leinwand.getContext('2d');
  stift.imageSmoothingQuality = 'high';
  stift.drawImage(bild, 0, 0, breite, hoehe);
  return leinwand;
}

function leinwandZuBlob(leinwand, guete = 0.82) {
  return new Promise((resolve, reject) => {
    leinwand.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Bild konnte nicht gespeichert werden.'))),
      'image/jpeg',
      guete,
    );
  });
}

// Liefert das verkleinerte Foto und die Kachel dazu.
export async function fotoAufbereiten(datei) {
  const bild = await bildLaden(datei);
  const gross = await leinwandZuBlob(aufLeinwand(bild, GROSS_MAX));
  const mini = await leinwandZuBlob(aufLeinwand(bild, MINI_MAX), 0.75);
  return {
    fotoBlob: gross,
    miniaturBlob: mini,
    breite: bild.naturalWidth,
    hoehe: bild.naturalHeight,
  };
}

// Ein einzelnes Bild verkleinern — für das eigene Hintergrundbild.
export async function bildVerkleinern(datei, maxKante = 1200, guete = 0.8) {
  const bild = await bildLaden(datei);
  return leinwandZuBlob(aufLeinwand(bild, maxKante), guete);
}

// Merkt sich erzeugte Objekt-URLs, damit sie beim Neuaufbau der Liste
// wieder freigegeben werden können (sonst wächst der Speicher still an).
const offeneUrls = new Set();

// Gibt bei fehlendem Blob null zurück statt zu werfen. Sonst reißt eine einzige
// Sichtung ohne Bild — die kommt aus einer unvollständigen Sicherung — den
// ganzen Aufbau der Liste mit sich. Die Aufrufer setzen `src` nur bei einer
// echten Adresse; ein `src="null"` würde der Browser als Datei zu laden versuchen.
export function blobUrl(blob) {
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  offeneUrls.add(url);
  return url;
}

export function urlsFreigeben() {
  for (const url of offeneUrls) URL.revokeObjectURL(url);
  offeneUrls.clear();
}

export function groesseText(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}
