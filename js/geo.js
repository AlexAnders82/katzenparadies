// Katzenparadies — alles rund um Orte:
// Standort aus dem Foto lesen, Standort vom Handy holen, Entfernung rechnen, Straße benennen.

// ---------------------------------------------------------------------------
// 1. Standort aus den EXIF-Daten eines Fotos
// ---------------------------------------------------------------------------
// Safari entfernt bei Fotos aus der Galerie meist die Ortsdaten. Wir versuchen es
// trotzdem: Wenn sie doch drinstehen (z. B. Auswahl über "Dateien"), sind sie
// genauer als jede Nachfrage.

function ifdEintraegeLesen(view, ifdStart, tiffStart, kleinEndig) {
  const anzahl = view.getUint16(ifdStart, kleinEndig);
  const eintraege = {};
  for (let i = 0; i < anzahl; i++) {
    const eintrag = ifdStart + 2 + i * 12;
    if (eintrag + 12 > view.byteLength) break;
    const tag = view.getUint16(eintrag, kleinEndig);
    const typ = view.getUint16(eintrag + 2, kleinEndig);
    const anzahlWerte = view.getUint32(eintrag + 4, kleinEndig);
    const groessen = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const bytes = (groessen[typ] || 1) * anzahlWerte;
    const datenStart = bytes > 4
      ? tiffStart + view.getUint32(eintrag + 8, kleinEndig)
      : eintrag + 8;
    eintraege[tag] = { typ, anzahlWerte, datenStart };
  }
  return eintraege;
}

function ascii(view, eintrag) {
  if (!eintrag) return null;
  let text = '';
  for (let i = 0; i < eintrag.anzahlWerte; i++) {
    const code = view.getUint8(eintrag.datenStart + i);
    if (code === 0) break;
    text += String.fromCharCode(code);
  }
  return text;
}

function bruchreihe(view, eintrag, kleinEndig) {
  if (!eintrag) return null;
  const werte = [];
  for (let i = 0; i < eintrag.anzahlWerte; i++) {
    const stelle = eintrag.datenStart + i * 8;
    const zaehler = view.getUint32(stelle, kleinEndig);
    const nenner = view.getUint32(stelle + 4, kleinEndig);
    werte.push(nenner === 0 ? 0 : zaehler / nenner);
  }
  return werte;
}

function gradMinutenZuDezimal(teile, richtung) {
  if (!teile || teile.length < 3) return null;
  const [grad, minuten, sekunden] = teile;
  let wert = grad + minuten / 60 + sekunden / 3600;
  if (richtung === 'S' || richtung === 'W') wert = -wert;
  return wert;
}

function exifDatumLesen(text) {
  // EXIF-Format: "2026:07:25 14:03:11"
  if (!text) return null;
  const treffer = text.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!treffer) return null;
  const [, jahr, monat, tag, stunde, minute, sekunde] = treffer.map(Number);
  const datum = new Date(jahr, monat - 1, tag, stunde, minute, sekunde);
  return isNaN(datum.getTime()) ? null : datum;
}

export async function exifAuslesen(datei) {
  try {
    // Die EXIF-Daten stehen ganz am Anfang; 256 KB reichen mit großem Puffer.
    const puffer = await datei.slice(0, 256 * 1024).arrayBuffer();
    const view = new DataView(puffer);
    if (view.byteLength < 12 || view.getUint16(0) !== 0xffd8) return {};

    let offset = 2;
    let tiffStart = -1;
    while (offset + 4 < view.byteLength) {
      if (view.getUint8(offset) !== 0xff) break;
      const markierung = view.getUint16(offset);
      const laenge = view.getUint16(offset + 2);
      if (markierung === 0xffe1) {
        const kennung = String.fromCharCode(
          view.getUint8(offset + 4), view.getUint8(offset + 5),
          view.getUint8(offset + 6), view.getUint8(offset + 7),
        );
        if (kennung === 'Exif') { tiffStart = offset + 10; break; }
      }
      if (markierung === 0xffda) break; // ab hier kommen die Bilddaten
      offset += 2 + laenge;
    }
    if (tiffStart < 0 || tiffStart + 8 > view.byteLength) return {};

    const ordnung = view.getUint16(tiffStart);
    if (ordnung !== 0x4949 && ordnung !== 0x4d4d) return {};
    const kleinEndig = ordnung === 0x4949;
    if (view.getUint16(tiffStart + 2, kleinEndig) !== 42) return {};

    const ifd0 = tiffStart + view.getUint32(tiffStart + 4, kleinEndig);
    const haupt = ifdEintraegeLesen(view, ifd0, tiffStart, kleinEndig);

    const ergebnis = {};

    // Aufnahmezeitpunkt aus dem Exif-Unterverzeichnis
    if (haupt[0x8769]) {
      const exifIfd = tiffStart + view.getUint32(haupt[0x8769].datenStart, kleinEndig);
      const exif = ifdEintraegeLesen(view, exifIfd, tiffStart, kleinEndig);
      const datum = exifDatumLesen(ascii(view, exif[0x9003]) || ascii(view, exif[0x9004]));
      if (datum) ergebnis.aufgenommenAm = datum;
    }

    // Koordinaten aus dem GPS-Unterverzeichnis
    if (haupt[0x8825]) {
      const gpsIfd = tiffStart + view.getUint32(haupt[0x8825].datenStart, kleinEndig);
      const gps = ifdEintraegeLesen(view, gpsIfd, tiffStart, kleinEndig);
      const lat = gradMinutenZuDezimal(bruchreihe(view, gps[2], kleinEndig), ascii(view, gps[1]));
      const lon = gradMinutenZuDezimal(bruchreihe(view, gps[4], kleinEndig), ascii(view, gps[3]));
      if (lat !== null && lon !== null && !(lat === 0 && lon === 0)) {
        ergebnis.lat = lat;
        ergebnis.lon = lon;
      }
    }
    return ergebnis;
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// 2. Standort vom Handy
// ---------------------------------------------------------------------------

export function standortHolen({ timeout = 12000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Dieses Gerät kann keinen Standort bestimmen.'));
      return;
    }

    // Eigene Notbremse. Der `timeout` unten ist eine Bitte an den Browser, keine
    // Garantie: Bleibt eine Erlaubnis-Frage unbeantwortet, ruft er unter Umständen
    // gar nichts auf. Ohne diesen Wecker würde die App dann für immer auf dem
    // Ladebildschirm stehen — mit ihm geht es nach der Wartezeit ohne Ort weiter.
    let erledigt = false;
    const wecker = setTimeout(() => {
      if (erledigt) return;
      erledigt = true;
      reject(new Error('Die Standortsuche hat zu lange gedauert.'));
    }, timeout + 2000);

    const fertig = (tun, wert) => {
      if (erledigt) return;
      erledigt = true;
      clearTimeout(wecker);
      tun(wert);
    };

    navigator.geolocation.getCurrentPosition(
      pos => fertig(resolve, {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        genauigkeit: pos.coords.accuracy,
      }),
      fehler => {
        const texte = {
          1: 'Der Standort ist gesperrt. In den iPhone-Einstellungen bei Safari erlauben.',
          2: 'Der Standort war gerade nicht zu finden. Draußen klappt es besser.',
          3: 'Die Standortsuche hat zu lange gedauert.',
        };
        fertig(reject, new Error(texte[fehler.code] || 'Standort nicht verfügbar.'));
      },
      { enableHighAccuracy: true, timeout, maximumAge: 30000 },
    );
  });
}

// ---------------------------------------------------------------------------
// 3. Entfernung
// ---------------------------------------------------------------------------

export function entfernungMeter(a, b) {
  // Beide Werte prüfen: Mit lat, aber ohne lon käme NaN heraus, und NaN ist
  // nicht null — die Anzeige stünde dann auf „NaN m".
  if (!a || !b) return null;
  if (a.lat == null || a.lon == null || b.lat == null || b.lon == null) return null;
  const R = 6371000;
  const bogen = grad => (grad * Math.PI) / 180;
  const dLat = bogen(b.lat - a.lat);
  const dLon = bogen(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(bogen(a.lat)) * Math.cos(bogen(b.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

export function entfernungText(meter) {
  if (meter == null) return 'Ort unbekannt';
  if (meter < 1000) return `${meter} m`;
  return `${(meter / 1000).toFixed(1).replace('.', ',')} km`;
}

// Farbstufe für den Entfernungs-Chip: nah, mittel, weit.
export function entfernungStufe(meter) {
  if (meter == null) return 'unbekannt';
  if (meter < 300) return 'nah';
  if (meter < 1000) return 'mittel';
  return 'weit';
}

// ---------------------------------------------------------------------------
// 4. Straßenname zu Koordinaten (einmal pro Sichtung, danach gespeichert)
// ---------------------------------------------------------------------------

export async function ortsnameHolen(lat, lon) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=de&lat=${lat}&lon=${lon}`;
    const antwort = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!antwort.ok) return null;
    const daten = await antwort.json();
    const a = daten.address || {};
    const strasse = a.road || a.pedestrian || a.footway || a.path;
    const ecke = a.suburb || a.village || a.town || a.city_district || a.city;
    if (strasse && ecke) return `${strasse}, ${ecke}`;
    return strasse || ecke || daten.name || null;
  } catch {
    return null;
  }
}
