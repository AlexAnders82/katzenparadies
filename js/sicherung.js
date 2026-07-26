// Katzenparadies — Sicherung.
//
// Michelles Sammlung liegt in einem Browser-Speicher. Der ist zäh, aber nicht
// unsterblich: Safari darf ihn im Notfall leeren, ein neues iPhone kennt ihn
// nicht. Deshalb muss sich alles in EINE Datei packen lassen, die sie in
// „Dateien" oder iCloud legen kann — und aus der alles zurückkommt.
//
// Format: ein echtes ZIP, von Hand geschrieben. Keine Fremdbibliothek, und die
// Datei lässt sich auch am Computer öffnen — man sieht die Fotos einzeln drin.
// Gepackt wird nicht (Fotos und Videos sind längst komprimiert), das macht das
// Schreiben schnell und den Code klein.

// ---------------------------------------------------------------------------
// CRC32 — im ZIP-Format Pflicht
// ---------------------------------------------------------------------------

const CRC_TABELLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABELLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------
// ZIP schreiben
// ---------------------------------------------------------------------------

// ZIP speichert Zeit und Datum im Format von MS-DOS: zwei 16-Bit-Zahlen, die
// Sekunde nur in Zwei-Sekunden-Schritten, das Jahr ab 1980. Ohne diese Angaben
// zeigt der Finder „1980-00-00" an, und die Datei sieht beschädigt aus.
function dosZeit(d) {
  return (d.getHours() << 11) | (d.getMinutes() << 5) | (Math.floor(d.getSeconds() / 2));
}

function dosDatum(d) {
  const jahr = Math.max(1980, d.getFullYear());
  return ((jahr - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
}

function schreibe(view, offset, werte) {
  let o = offset;
  for (const [groesse, wert] of werte) {
    if (groesse === 2) { view.setUint16(o, wert, true); o += 2; }
    else { view.setUint32(o, wert, true); o += 4; }
  }
  return o;
}

// eintraege: [{ name, daten: Uint8Array }]
function zipSchreiben(eintraege) {
  const teile = [];
  const verzeichnis = [];
  let offset = 0;
  const kodierer = new TextEncoder();
  // Alle Einträge bekommen denselben Zeitstempel — es ist eine Sicherung von
  // genau diesem Moment.
  const jetzt = new Date();
  const zeit = dosZeit(jetzt);
  const datum = dosDatum(jetzt);

  for (const eintrag of eintraege) {
    const name = kodierer.encode(eintrag.name);
    const daten = eintrag.daten;
    const summe = crc32(daten);

    const kopf = new Uint8Array(30 + name.length);
    const kv = new DataView(kopf.buffer);
    kv.setUint32(0, 0x04034b50, true);           // Signatur
    schreibe(kv, 4, [
      [2, 20],            // benötigte Version
      [2, 0],             // Flags
      [2, 0],             // Methode 0 = ohne Packen
      [2, zeit], [2, datum],
      [4, summe],
      [4, daten.length], [4, daten.length],
      [2, name.length], [2, 0],
    ]);
    kopf.set(name, 30);

    teile.push(kopf, daten);
    verzeichnis.push({ name, summe, groesse: daten.length, offset });
    offset += kopf.length + daten.length;
  }

  const verzeichnisStart = offset;
  for (const e of verzeichnis) {
    const satz = new Uint8Array(46 + e.name.length);
    const sv = new DataView(satz.buffer);
    sv.setUint32(0, 0x02014b50, true);
    schreibe(sv, 4, [
      [2, 20], [2, 20], [2, 0], [2, 0],
      [2, zeit], [2, datum],
      [4, e.summe],
      [4, e.groesse], [4, e.groesse],
      [2, e.name.length], [2, 0], [2, 0],
      [2, 0], [2, 0], [4, 0],
      [4, e.offset],
    ]);
    satz.set(e.name, 46);
    teile.push(satz);
    offset += satz.length;
  }

  const ende = new Uint8Array(22);
  const ev = new DataView(ende.buffer);
  ev.setUint32(0, 0x06054b50, true);
  schreibe(ev, 4, [
    [2, 0], [2, 0],
    [2, verzeichnis.length], [2, verzeichnis.length],
    [4, offset - verzeichnisStart],
    [4, verzeichnisStart],
    [2, 0],
  ]);
  teile.push(ende);

  return new Blob(teile, { type: 'application/zip' });
}

// ---------------------------------------------------------------------------
// ZIP lesen
// ---------------------------------------------------------------------------

async function zipLesen(blob) {
  const puffer = await blob.arrayBuffer();
  const view = new DataView(puffer);
  const bytes = new Uint8Array(puffer);

  // Das Ende-Verzeichnis steht hinten und ist maximal 22 + 65535 Bytes groß.
  let ende = -1;
  for (let i = view.byteLength - 22; i >= Math.max(0, view.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { ende = i; break; }
  }
  if (ende < 0) throw new Error('Das ist keine Sicherungs-Datei.');

  const anzahl = view.getUint16(ende + 10, true);
  let stelle = view.getUint32(ende + 16, true);
  const dekodierer = new TextDecoder();
  const dateien = new Map();

  for (let i = 0; i < anzahl; i++) {
    if (view.getUint32(stelle, true) !== 0x02014b50) break;
    const methode = view.getUint16(stelle + 10, true);
    const groesse = view.getUint32(stelle + 24, true);
    const namenLaenge = view.getUint16(stelle + 28, true);
    const extraLaenge = view.getUint16(stelle + 30, true);
    const kommentarLaenge = view.getUint16(stelle + 32, true);
    const kopfStelle = view.getUint32(stelle + 42, true);
    const name = dekodierer.decode(bytes.subarray(stelle + 46, stelle + 46 + namenLaenge));

    if (methode !== 0) throw new Error('Diese Sicherung ist gepackt — die kann ich nicht lesen.');

    // Der örtliche Kopf ist 30 Bytes plus Name plus Extra.
    const lokalName = view.getUint16(kopfStelle + 26, true);
    const lokalExtra = view.getUint16(kopfStelle + 28, true);
    const datenStelle = kopfStelle + 30 + lokalName + lokalExtra;
    dateien.set(name, bytes.subarray(datenStelle, datenStelle + groesse));

    stelle += 46 + namenLaenge + extraLaenge + kommentarLaenge;
  }

  if (dateien.size === 0) throw new Error('Die Sicherungs-Datei ist leer.');
  return dateien;
}

// ---------------------------------------------------------------------------
// Sicherung packen
// ---------------------------------------------------------------------------

const AUFBAU = 1;   // Fassung des Sicherungs-Aufbaus, für spätere Änderungen

async function alsBytes(blob) {
  return new Uint8Array(await blob.arrayBuffer());
}

function endung(blob, standard) {
  const typ = (blob && blob.type) || '';
  if (typ.includes('mp4')) return 'mp4';
  if (typ.includes('webm')) return 'webm';
  if (typ.includes('quicktime') || typ.includes('mov')) return 'mov';
  if (typ.includes('jpeg')) return 'jpg';
  return standard;
}

export async function sicherungPacken({ katzen, sichtungen, einstellungen, mitVideos = true, beiFortschritt }) {
  const eintraege = [];
  const notiz = (text) => { if (beiFortschritt) beiFortschritt(text); };

  const katzenRein = [];
  for (const katze of katzen) {
    const kopie = { ...katze };
    if (katze.miauAudio) {
      const name = `medien/${katze.id}-miau.${endung(katze.miauAudio, 'm4a')}`;
      eintraege.push({ name, daten: await alsBytes(katze.miauAudio) });
      kopie.miauAudio = name;
    } else {
      kopie.miauAudio = null;
    }
    katzenRein.push(kopie);
  }

  const sichtungenRein = [];
  let zaehler = 0;
  for (const sichtung of sichtungen) {
    notiz(`Bild ${++zaehler} von ${sichtungen.length} …`);
    const kopie = { ...sichtung };

    if (sichtung.fotoBlob) {
      const name = `medien/${sichtung.id}-foto.jpg`;
      eintraege.push({ name, daten: await alsBytes(sichtung.fotoBlob) });
      kopie.fotoBlob = name;
    }
    if (sichtung.miniaturBlob) {
      const name = `medien/${sichtung.id}-mini.jpg`;
      eintraege.push({ name, daten: await alsBytes(sichtung.miniaturBlob) });
      kopie.miniaturBlob = name;
    }
    if (sichtung.miezFrames && sichtung.miezFrames.length) {
      kopie.miezFrames = [];
      for (let i = 0; i < sichtung.miezFrames.length; i++) {
        const name = `medien/${sichtung.id}-miez-${String(i).padStart(2, '0')}.jpg`;
        eintraege.push({ name, daten: await alsBytes(sichtung.miezFrames[i]) });
        kopie.miezFrames.push(name);
      }
    } else {
      kopie.miezFrames = null;
    }
    if (sichtung.videoBlob && mitVideos) {
      const name = `medien/${sichtung.id}-video.${endung(sichtung.videoBlob, 'mp4')}`;
      eintraege.push({ name, daten: await alsBytes(sichtung.videoBlob) });
      kopie.videoBlob = name;
    } else {
      kopie.videoBlob = null;
    }

    sichtungenRein.push(kopie);
  }

  const daten = {
    aufbau: AUFBAU,
    app: 'Katzenparadies',
    fuer: 'Michelle',
    gesichertAm: new Date().toISOString(),
    mitVideos,
    katzen: katzenRein,
    sichtungen: sichtungenRein,
    einstellungen,
  };

  notiz('Wird verpackt …');
  eintraege.unshift({
    name: 'daten.json',
    daten: new TextEncoder().encode(JSON.stringify(daten, null, 2)),
  });

  // Eine Zeile für den Menschen, der die Datei am Computer aufmacht.
  eintraege.push({
    name: 'LIESMICH.txt',
    daten: new TextEncoder().encode(
      'Das ist eine Sicherung von Michelles Katzenparadies.\r\n\r\n'
      + 'In "medien" liegen alle Fotos, Miez-Momente und Videos als einzelne\r\n'
      + 'Dateien — die kann man ganz normal anschauen. In "daten.json" stehen\r\n'
      + 'die Namen, Orte und Steckbriefe.\r\n\r\n'
      + 'Zum Zurückholen: In der App unter "Michelle" auf "Sicherung laden"\r\n'
      + 'tippen und diese Datei auswählen.\r\n'),
  });

  return zipSchreiben(eintraege);
}

// ---------------------------------------------------------------------------
// Sicherung auspacken
// ---------------------------------------------------------------------------

export async function sicherungLesen(datei) {
  const dateien = await zipLesen(datei);
  const rohdaten = dateien.get('daten.json');
  if (!rohdaten) throw new Error('In der Datei fehlt daten.json — das ist keine Sicherung.');

  const daten = JSON.parse(new TextDecoder().decode(rohdaten));
  if (daten.app !== 'Katzenparadies') throw new Error('Diese Sicherung gehört zu einer anderen App.');
  if (daten.aufbau > AUFBAU) {
    throw new Error('Diese Sicherung kommt von einer neueren Fassung der App.');
  }

  const holen = (name, typ) => {
    if (!name) return null;
    const bytes = dateien.get(name);
    return bytes ? new Blob([bytes], { type: typ }) : null;
  };

  const katzen = (daten.katzen || []).map(k => ({
    ...k,
    miauAudio: holen(k.miauAudio, k.miauAudio && k.miauAudio.endsWith('webm') ? 'audio/webm' : 'audio/mp4'),
  }));

  const sichtungen = (daten.sichtungen || []).map(s => ({
    ...s,
    fotoBlob: holen(s.fotoBlob, 'image/jpeg'),
    miniaturBlob: holen(s.miniaturBlob, 'image/jpeg'),
    videoBlob: holen(s.videoBlob, s.videoBlob && s.videoBlob.endsWith('webm') ? 'video/webm' : 'video/mp4'),
    miezFrames: Array.isArray(s.miezFrames)
      ? s.miezFrames.map(n => holen(n, 'image/jpeg')).filter(Boolean)
      : null,
  }));

  return { katzen, sichtungen, einstellungen: daten.einstellungen || {}, gesichertAm: daten.gesichertAm };
}

export function dateiName() {
  const heute = new Date();
  const zwei = z => String(z).padStart(2, '0');
  return `katzenparadies-${heute.getFullYear()}-${zwei(heute.getMonth() + 1)}-${zwei(heute.getDate())}.zip`;
}
