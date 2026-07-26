// Katzenparadies — Miez-Momente.
//
// Aus einem Handyvideo wird eine kleine Bildfolge, die im Fotobuch in Schleife
// läuft. Kein Umkodieren, keine Fremdbibliothek: Wir springen im Video von
// Zeitpunkt zu Zeitpunkt und zeichnen jedes Bild auf eine Leinwand. Das ist der
// einzige Weg, der auch in Safari auf dem iPhone verlässlich funktioniert.

const MOMENT_SEKUNDEN = 3;
const BILDER = 36;                 // 12 Bilder pro Sekunde
const MOMENT_BREITE = 640;
const TAKT = 1000 / 12;

export const momentDauer = MOMENT_SEKUNDEN;

// ---------------------------------------------------------------------------
// Video öffnen
// ---------------------------------------------------------------------------

export function videoLaden(datei) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(datei);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;

    const aufgeben = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Dieses Video konnte ich nicht öffnen.'));
    };

    video.addEventListener('error', aufgeben, { once: true });
    video.addEventListener('loadeddata', () => {
      if (!video.videoWidth) { aufgeben(); return; }
      resolve({
        video,
        url,
        dauer: isFinite(video.duration) ? video.duration : 0,
        breite: video.videoWidth,
        hoehe: video.videoHeight,
        schliessen() { URL.revokeObjectURL(url); video.removeAttribute('src'); video.load(); },
      });
    }, { once: true });
  });
}

function springeZu(video, zeit) {
  return new Promise(fertig => {
    // Schon an der richtigen Stelle? Dann kommt kein seeked-Ereignis mehr.
    if (Math.abs(video.currentTime - zeit) < 0.001) { fertig(); return; }
    const weiter = () => { clearTimeout(notbremse); fertig(); };
    video.addEventListener('seeked', weiter, { once: true });
    // Falls das Gerät hängen bleibt, nicht ewig warten.
    const notbremse = setTimeout(() => {
      video.removeEventListener('seeked', weiter);
      fertig();
    }, 1500);
    video.currentTime = zeit;
  });
}

function leinwandZuBlob(leinwand, guete) {
  return new Promise((resolve, reject) => {
    leinwand.toBlob(b => (b ? resolve(b) : reject(new Error('Bild ging schief.'))), 'image/jpeg', guete);
  });
}

function leinwandFuer(video, maxBreite) {
  const faktor = Math.min(1, maxBreite / video.videoWidth);
  const leinwand = document.createElement('canvas');
  leinwand.width = Math.max(1, Math.round(video.videoWidth * faktor));
  leinwand.height = Math.max(1, Math.round(video.videoHeight * faktor));
  return leinwand;
}

// Einzelnes Standbild — für Vorschau und als Titelbild der Sichtung.
export async function standbild(video, zeit, maxBreite = 1600, guete = 0.85) {
  await springeZu(video, zeit);
  const leinwand = leinwandFuer(video, maxBreite);
  leinwand.getContext('2d').drawImage(video, 0, 0, leinwand.width, leinwand.height);
  return leinwandZuBlob(leinwand, guete);
}

// ---------------------------------------------------------------------------
// Die 3 Sekunden herausschneiden
// ---------------------------------------------------------------------------

export async function momentSchneiden(video, startSekunde, beiFortschritt) {
  const leinwand = leinwandFuer(video, MOMENT_BREITE);
  const stift = leinwand.getContext('2d');
  const ende = Math.min(video.duration || MOMENT_SEKUNDEN, startSekunde + MOMENT_SEKUNDEN);
  const spanne = Math.max(0.1, ende - startSekunde);

  const bilder = [];
  for (let i = 0; i < BILDER; i++) {
    const zeit = startSekunde + (spanne * i) / BILDER;
    await springeZu(video, zeit);
    stift.drawImage(video, 0, 0, leinwand.width, leinwand.height);
    bilder.push(await leinwandZuBlob(leinwand, 0.7));
    if (beiFortschritt) beiFortschritt((i + 1) / BILDER);
  }
  return bilder;
}

// ---------------------------------------------------------------------------
// Abspielen — ein Takt für die ganze App
// ---------------------------------------------------------------------------

const laufende = new Set();
let taktLaeuft = false;
let letzterTakt = 0;

function takt(jetzt) {
  if (laufende.size === 0) { taktLaeuft = false; return; }
  if (jetzt - letzterTakt >= TAKT) {
    letzterTakt = jetzt;
    for (const abspieler of laufende) abspieler._weiter();
  }
  requestAnimationFrame(takt);
}

function taktStarten() {
  if (taktLaeuft) return;
  taktLaeuft = true;
  letzterTakt = 0;
  requestAnimationFrame(takt);
}

// Erwartet ein <img> und eine Liste Blobs. Die Objekt-URLs gehören dem
// Abspieler und werden beim Wegräumen wieder freigegeben.
export function momentAbspieler(bildElement, bilder) {
  const urls = bilder.map(b => URL.createObjectURL(b));
  const vorgeladen = urls.map(u => { const i = new Image(); i.src = u; return i; });
  let stelle = 0;

  const abspieler = {
    laeuft: false,
    _weiter() {
      stelle = (stelle + 1) % urls.length;
      bildElement.src = urls[stelle];
    },
    start() {
      if (this.laeuft || urls.length < 2) return;
      this.laeuft = true;
      laufende.add(this);
      taktStarten();
    },
    stop(aufAnfang = true) {
      if (!this.laeuft) return;
      this.laeuft = false;
      laufende.delete(this);
      if (aufAnfang) { stelle = 0; bildElement.src = urls[0]; }
    },
    wegraeumen() {
      this.stop(false);
      for (const u of urls) URL.revokeObjectURL(u);
      urls.length = 0;
      vorgeladen.length = 0;
    },
  };
  return abspieler;
}
