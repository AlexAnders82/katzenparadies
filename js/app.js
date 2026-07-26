// Katzenparadies — Ablaufsteuerung.

import { katzen, sichtungen, einstellungen, neueId, katzeKomplettLoeschen, alleErsetzen, speicherSichern, speicherBelegung } from './db.js';
import { exifAuslesen, standortHolen, entfernungMeter, entfernungText, entfernungStufe, ortsnameHolen } from './geo.js';
import { fotoAufbereiten, blobUrl, urlsFreigeben, groesseText, bildLaden, bildVerkleinern } from './media.js';
import { MiniKarte } from './karte.js';
import { videoLaden, standbild, momentSchneiden, momentAbspieler, momentDauer } from './video.js';
import { ABZEICHEN, verdiente, abzeichenNach } from './abzeichen.js';
import { sicherungPacken, sicherungLesen, dateiName } from './sicherung.js';

// So viele Originalvideos passen bequem aufs Gerät. Der Miez-Moment bleibt immer.
const VIDEO_PLAETZE = 30;

const FELLFARBEN = ['getigert', 'schwarz', 'weiß', 'rot', 'grau', 'dreifarbig', 'gefleckt'];
const AUGENFARBEN = ['grün', 'gelb', 'blau', 'orange', 'zwei Farben'];
const ALTERSSTUFEN = ['Baby', 'jung', 'erwachsen', 'Oma oder Opa'];
const CHARAKTER = ['neugierig', 'scheu', 'frech', 'faul', 'redselig', 'Jäger', 'Bauchklatscher'];
const EMOJIS = ['🐱', '🐈', '🐈‍⬛', '😺', '😻', '🙀', '👑', '⭐️'];

// „Kater" heißt männlich — das wissen viele Kinder nicht, also steht es dabei.
// „weiß ich noch nicht" ist gleichwertig: Bei einer fremden Katze sieht man es
// nicht, und das darf kein Makel sein.
const GESCHLECHT = [
  { id: 'katze', zeichen: '♀', wort: 'Katze', zusatz: 'ein Mädchen' },
  { id: 'kater', zeichen: '♂', wort: 'Kater', zusatz: 'ein Junge' },
  { id: null, zeichen: '🤷', wort: 'weiß ich noch nicht', zusatz: '' },
];

// Hell ist der Startwert der App. Dunkel gibt es nur, wenn Michelle es selbst
// wählt — die App folgt bewusst NICHT automatisch dem iPhone-Systemmodus.
const DESIGN = [
  { id: 'hell', zeichen: '☀️', wort: 'Hell' },
  { id: 'dunkel', zeichen: '🌙', wort: 'Dunkel' },
];

// Erkennungszeichen — ausgewählt danach, was ein Kind auf dem Roller im
// Vorbeifahren wirklich sieht und was eine Katze beim nächsten Mal
// wiedererkennbar macht. Emoji UND Wort, weil ein Emoji allein zu viel Deutung
// verlangt.
const MERKMALE = [
  { id: 'flauschig', emoji: '☁️', text: 'flauschig' },
  { id: 'weissepfoten', emoji: '🧦', text: 'weiße Pfoten' },
  { id: 'weisserfleck', emoji: '🤍', text: 'weißer Fleck' },
  { id: 'gesichtsfleck', emoji: '🌙', text: 'Fleck im Gesicht' },
  { id: 'halsband', emoji: '🎀', text: 'Halsband' },
  { id: 'gloeckchen', emoji: '🔔', text: 'Glöckchen' },
  {
    id: 'ohrkerbe', emoji: '✂️', text: 'Ohr eingekerbt',
    erklaerung: 'Das machen Tierärzte bei Streunern, damit man sie wiedererkennt.',
  },
  { id: 'zweiaugen', emoji: '👀', text: 'zwei Augenfarben' },
  { id: 'puschelschwanz', emoji: '🧹', text: 'Puschelschwanz' },
  { id: 'knickschwanz', emoji: '➰', text: 'Knick im Schwanz' },
  { id: 'baby', emoji: '🍼', text: 'noch ein Baby' },
  { id: 'kraeftig', emoji: '🍩', text: 'kräftig gebaut' },
  { id: 'narbe', emoji: '🩹', text: 'Narbe' },
];

// Foto-Filter. Die `id` ist bewusst der alte Name: `filterKlasse()` bildet die
// CSS-Klasse über `schluessel()`, damit ergeben alte gespeicherte Werte und
// diese Kennungen dieselbe Klasse — keine Datenwanderung nötig. Sichtbar ist
// nur noch der Text, und der sagt, was man sieht.
const FILTER = [
  { id: 'Original', emoji: '📷', text: 'So wie es ist' },
  { id: 'Sonnenkatze', emoji: '☀️', text: 'Sonnig' },
  { id: 'Regentag', emoji: '🌧', text: 'Wie im Regen' },
  { id: 'Detektiv', emoji: '🖤', text: 'Schwarz-Weiß' },
  { id: 'Zuckerwatte', emoji: '💗', text: 'Rosa' },
];
const DESIGNS = ['Schlicht', 'Polaroid', 'Sternenhimmel', 'Blümchen', 'Neon', 'Wolle'];
const STICKER = ['🐾', '💗', '👑', '🐟', '🧶', '⭐️', '🌸', '💤', '🎀', '😻'];

// Aus „Blümchen" wird die CSS-Klasse „design-bluemchen".
function schluessel(name) {
  return String(name || '').toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]/g, '');
}

function filterKlasse(sichtung) {
  const name = sichtung && sichtung.filter;
  return !name || name === 'Original' ? '' : `filter-${schluessel(name)}`;
}

function designKlasse(katze) {
  const name = katze && katze.kartenDesign;
  return !name || name === 'Schlicht' ? '' : `design-${schluessel(name)}`;
}

// Findet den Namen aus DESIGNS wieder, egal wie er gespeichert wurde. Ältere
// Katzen tragen „polaroid" klein geschrieben — ohne diesen Abgleich wäre in der
// Auswahl kein Design markiert, und Tippen schien wirkungslos.
function designName(wert) {
  if (!wert) return 'Schlicht';
  return DESIGNS.find(d => schluessel(d) === schluessel(wert)) || 'Schlicht';
}

// ---------------------------------------------------------------------------
// Namen — freiwillig, nie Pflicht
// ---------------------------------------------------------------------------
//
// Michelle trifft Streuner und Urlaubskatzen; deren Namen kann sie nicht wissen.
// Statt sie zum Erfinden zu zwingen, schlägt die App etwas vor, das beim
// Wiedererkennen hilft.

// „schwarz" → „Schwarze", „weiß" → „Weiße". Für alle sieben Fellfarben genügt
// dieselbe Regel: großschreiben und ein e anhängen.
function farbAdjektiv(farbe) {
  const wort = String(farbe || '');
  if (!wort) return '';
  return wort.charAt(0).toUpperCase() + wort.slice(1) + 'e';
}

// Weiblich ist der Standard, weil die ganze App „sie" sagt.
function istKater(katze) {
  return katze && katze.geschlecht === 'kater';
}

function namensVorschlaege({ fellfarbe, geschlecht }, nummer) {
  const maennlich = geschlecht === 'kater';
  const liste = [];
  // Nur die sieben bekannten Farben ergeben einen sauberen Namen. Bei einem
  // selbst geschriebenen Wort ließe sich die Beugung nicht verlässlich bilden
  // („silber" → „Silbere"?), also lassen wir diesen Vorschlag dann weg.
  if (fellfarbe && FELLFARBEN.some(f => gleich(f, fellfarbe))) {
    liste.push(`${maennlich ? 'Der' : 'Die'} ${farbAdjektiv(fellfarbe)}`);
  }
  liste.push(maennlich ? 'Streuner' : 'Streunerin');
  liste.push(`Katze Nummer ${nummer}`);
  return liste.slice(0, 3);
}

// Für die Anzeige. Beim Speichern wird ein leerer Name durch den ersten
// Vorschlag ersetzt, deshalb ist das hier nur das Netz für Altbestände und
// beschädigte Sicherungen.
function anzeigeName(katze) {
  if (!katze) return '';
  const name = String(katze.name || '').trim();
  if (name) return name;
  if (katze.fellfarbe) {
    return `${istKater(katze) ? 'Der' : 'Die'} ${farbAdjektiv(katze.fellfarbe)}`;
  }
  return 'Katze ohne Namen';
}

// Vergleicht zwei Bezeichnungen unabhängig von Groß- und Kleinschreibung.
// Nötig, weil ältere Datensätze Werte kleingeschrieben tragen.
function gleich(a, b) {
  return schluessel(a) === schluessel(b);
}

// Die gewählten Erkennungszeichen als lesbare Liste, „🧦 weiße Pfoten".
// Berücksichtigt das abgelöste Halsband-Feld alter Datensätze mit.
function merkmalTexte(katze) {
  if (!katze) return [];
  const ids = new Set(katze.merkmale || []);
  if (katze.halsband) ids.add('halsband');
  return MERKMALE.filter(m => ids.has(m.id)).map(m => `${m.emoji} ${m.text}`);
}

// Sticker liegen in relativen Koordinaten (0–1) und passen so in jede Größe.
function stickerZeichnen(behaelter, sichtung) {
  if (!sichtung || !sichtung.sticker || sichtung.sticker.length === 0) return null;
  const lage = document.createElement('div');
  lage.className = 'sticker-lage';
  for (const s of sichtung.sticker) {
    const teil = document.createElement('span');
    teil.className = 'sticker';
    teil.textContent = s.zeichen;
    teil.style.left = `${s.x * 100}%`;
    teil.style.top = `${s.y * 100}%`;
    teil.style.fontSize = `${s.groesse}cqw`;
    teil.style.transform = `translate(-50%, -50%) rotate(${s.drehung || 0}deg)`;
    lage.appendChild(teil);
  }
  behaelter.appendChild(lage);
  return lage;
}

const BLACKY_SPRUECHE = [
  'Die war schnell.',
  'Ordentlich. Weiter so.',
  'Die kenne ich, glaube ich.',
  'Sieht frech aus.',
  'Gut getroffen!',
];

const zustand = {
  katzen: [],
  sichtungen: [],
  sortierung: 'entfernung',
  ansicht: 'raster',      // raster | buch
  bereich: 'buch',        // buch | karte | michelle
  zuhause: null,
  anlegen: null,
  offenerSteckbrief: null,
  bearbeiteKatze: null,
  ortWahl: null,          // { ziel: 'anlegen' | sichtungId, punkt }
  momentWahl: null,       // { quelle, datei, katzeId, start }
  abzeichen: [],
  kinoGesehen: false,
  speicherGeschuetzt: null,
  sicherungAm: null,
  design: 'hell',
};

const karten = { uebersicht: null, wahl: null };

// Laufende Miez-Moment-Abspieler; werden bei jedem Neuaufbau weggeräumt.
let abspielerListe = [];
let mittenBeobachter = null;

function abspielerWegraeumen() {
  for (const a of abspielerListe) a.wegraeumen();
  abspielerListe = [];
  if (mittenBeobachter) { mittenBeobachter.disconnect(); mittenBeobachter = null; }
}

// Nur was in der Bildschirmmitte liegt, bewegt sich. Der negative Rand schneidet
// oben und unten je 40 % weg — übrig bleibt ein schmales Band in der Mitte.
function mittenBeobachterHolen() {
  if (mittenBeobachter) return mittenBeobachter;
  mittenBeobachter = new IntersectionObserver(eintraege => {
    for (const eintrag of eintraege) {
      const abspieler = eintrag.target._abspieler;
      if (!abspieler) continue;
      eintrag.target.classList.toggle('miez-laeuft', eintrag.isIntersecting);
      if (eintrag.isIntersecting) abspieler.start();
      else abspieler.stop();
    }
  }, { rootMargin: '-40% 0px -40% 0px', threshold: 0 });
  return mittenBeobachter;
}

// Hängt einen Miez-Moment an eine Karte: Kennzeichnung + Abspieler + Beobachter.
function miezMomentAnhaengen(behaelter, bildElement, sichtung) {
  if (!sichtung || !sichtung.miezFrames || sichtung.miezFrames.length < 2) return;

  const zeichen = document.createElement('div');
  zeichen.className = 'miez-zeichen';
  zeichen.innerHTML = '<span class="miez-punkt"></span><span>Miez-Moment</span>';
  behaelter.appendChild(zeichen);

  const abspieler = momentAbspieler(bildElement, sichtung.miezFrames);
  abspielerListe.push(abspieler);
  behaelter._abspieler = abspieler;
  mittenBeobachterHolen().observe(behaelter);
}

const $ = auswahl => document.querySelector(auswahl);

// ---------------------------------------------------------------------------
// Kleine Helfer
// ---------------------------------------------------------------------------

function zeigen(element, sichtbar = true) { element.hidden = !sichtbar; }

function ladenAn(text = 'Moment …') {
  $('#lader-text').textContent = text;
  zeigen($('#lader'), true);
}
function ladenAus() { zeigen($('#lader'), false); }

let blackyTimer = null;
function blackySagt(text) {
  const blase = $('#blacky');
  $('#blacky-text').textContent = text;
  blase.classList.remove('blacky-raus');
  // Steht ein Blatt offen, sitzt die Blase auf seiner Mitte und verdeckt genau
  // das Feld, um das es geht. Dann geht sie nach oben aus dem Weg.
  const blattOffen = !!document.querySelector('.blatt:not([hidden]), .vollbild-dunkel:not([hidden])');
  blase.classList.toggle('blacky-oben', blattOffen);
  zeigen(blase, true);
  clearTimeout(blackyTimer);
  blackyTimer = setTimeout(() => {
    blase.classList.add('blacky-raus');
    setTimeout(() => zeigen(blase, false), 250);
  }, 2600);
}

function konfetti() {
  const zeichen = ['🐾', '💛', '⭐️', '💗', '🐾'];
  for (let i = 0; i < 14; i++) {
    const teil = document.createElement('div');
    teil.className = 'konfetti';
    teil.textContent = zeichen[i % zeichen.length];
    teil.style.left = Math.random() * 96 + 'vw';
    teil.style.animationDelay = Math.random() * 0.35 + 's';
    teil.style.animationDuration = 1.2 + Math.random() * 0.7 + 's';
    document.body.appendChild(teil);
    setTimeout(() => teil.remove(), 2400);
  }
}

function grussText() {
  const stunde = new Date().getHours();
  if (stunde < 11) return 'Guten Morgen, Michelle!';
  if (stunde < 18) return 'Hallo Michelle!';
  return 'Guten Abend, Michelle!';
}

function datumText(wert) {
  return new Date(wert).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
}

function tageSeit(wert) {
  return Math.floor((Date.now() - new Date(wert).getTime()) / 86400000);
}

// Pflicht für JEDEN gespeicherten Wert, der in innerHTML landet — auch für
// scheinbar harmlose wie das Emoji. Die Daten kommen zwar aus festen Listen,
// aber eine zurückgeholte Sicherung ist eine Datei von außen: Dort kann statt
// „🐱" auch ein <img onerror=…> stehen.
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, z =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));
}

// Jedes Schreiben kann scheitern — am wahrscheinlichsten, weil der Speicher
// voll ist. Ohne Auffangnetz verschwände die Katze lautlos.
async function sicherSpeichern(arbeit) {
  try {
    await arbeit();
    return true;
  } catch (fehler) {
    const voll = fehler && (fehler.name === 'QuotaExceededError'
      || /quota|storage|speicher/i.test(fehler.message || ''));
    ladenAus();
    blackySagt(voll
      ? 'Kein Platz mehr! Lösch im Bereich Michelle ein paar Originalvideos.'
      : 'Das Speichern hat nicht geklappt. Probier es gleich nochmal.');
    return false;
  }
}

// ---------------------------------------------------------------------------
// Ableitungen
// ---------------------------------------------------------------------------

function sichtungenVon(katzeId) {
  return zustand.sichtungen
    .filter(s => s.katzeId === katzeId)
    .sort((a, b) => new Date(b.aufgenommenAm) - new Date(a.aufgenommenAm));
}

function letzteSichtung(katzeId) { return sichtungenVon(katzeId)[0] || null; }

function letzterOrt(katzeId) { return sichtungenVon(katzeId).find(s => s.lat != null) || null; }

// Welcher Ort steht für diese Katze? Der Lieblingsplatz, sobald es einen gibt —
// sonst würde ein zu Hause nachgeschobenes Foto die Katze auf 0 m setzen, und
// die Frage „welche wohnt am nächsten" wäre falsch beantwortet.
function ortFuerEntfernung(katzeId) {
  return lieblingsplatz(katzeId) || letzterOrt(katzeId);
}

function entfernungVonZuhause(katzeId) {
  const ort = ortFuerEntfernung(katzeId);
  if (!ort || !zustand.zuhause) return null;
  return entfernungMeter(zustand.zuhause, ort);
}

function freundschaft(anzahl) {
  if (anzahl >= 10) return { stufe: 4, text: 'beste Freundin' };
  if (anzahl >= 5) return { stufe: 3, text: 'Freundin' };
  if (anzahl >= 2) return { stufe: 2, text: 'Bekannte' };
  return { stufe: 1, text: 'Fremde' };
}

function status(katzeId) {
  const letzte = letzteSichtung(katzeId);
  if (!letzte) return null;
  const tage = tageSeit(letzte.aufgenommenAm);
  if (tage <= 7) return 'Stammgast';
  if (tage > 21) return 'lange nicht mehr';
  return null;
}

// Der Ort, an dem diese Katze am häufigsten angetroffen wurde.
function lieblingsplatz(katzeId) {
  const orte = sichtungenVon(katzeId).filter(s => s.lat != null);
  if (orte.length < 2) return null;

  // Sichtungen, die keine 60 m auseinanderliegen, zählen als derselbe Platz.
  let besteGruppe = [];
  for (const kern of orte) {
    const gruppe = orte.filter(s => entfernungMeter(kern, s) <= 60);
    if (gruppe.length > besteGruppe.length) besteGruppe = gruppe;
  }
  if (besteGruppe.length < 2) return null;

  const mitOrtsname = besteGruppe.find(s => s.ortsname);
  return {
    lat: besteGruppe.reduce((s, o) => s + o.lat, 0) / besteGruppe.length,
    lon: besteGruppe.reduce((s, o) => s + o.lon, 0) / besteGruppe.length,
    name: mitOrtsname ? mitOrtsname.ortsname : null,
    anzahl: besteGruppe.length,
  };
}

// ---------------------------------------------------------------------------
// Katzenbuch: Raster und Buch-Modus
// ---------------------------------------------------------------------------

function sortiereKatzen() {
  const liste = [...zustand.katzen];
  // `|| ''`: Eine Katze ohne Namen kann nur aus einer beschädigten Sicherung
  // kommen — dann soll die Liste trotzdem stehen, nicht die ganze Ansicht kippen.
  const nachName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'de');

  if (zustand.sortierung === 'name') return liste.sort(nachName);

  if (zustand.sortierung === 'sichtungen') {
    return liste.sort((a, b) => sichtungenVon(b.id).length - sichtungenVon(a.id).length || nachName(a, b));
  }

  if (zustand.sortierung === 'zuletzt') {
    return liste.sort((a, b) => {
      const sa = letzteSichtung(a.id), sb = letzteSichtung(b.id);
      if (!sa && !sb) return nachName(a, b);
      if (!sa) return 1;
      if (!sb) return -1;
      return new Date(sb.aufgenommenAm) - new Date(sa.aufgenommenAm);
    });
  }

  // Entfernung: Katzen ohne bekannten Ort rutschen ans Ende, statt zu verschwinden.
  return liste.sort((a, b) => {
    const ea = entfernungVonZuhause(a.id), eb = entfernungVonZuhause(b.id);
    if (ea == null && eb == null) return nachName(a, b);
    if (ea == null) return 1;
    if (eb == null) return -1;
    return ea - eb;
  });
}

function karteBauen(katze) {
  const anzahl = sichtungenVon(katze.id).length;
  const meter = entfernungVonZuhause(katze.id);
  const letzte = letzteSichtung(katze.id);

  const name = anzeigeName(katze);
  const knopf = document.createElement('button');
  knopf.className = 'katzenkarte';
  knopf.setAttribute('aria-label', `${name} anschauen`);

  const bild = document.createElement('img');
  bild.alt = name;
  bild.loading = 'lazy';
  bild.className = filterKlasse(letzte);
  if (letzte && letzte.miniaturBlob) bild.src = blobUrl(letzte.miniaturBlob);
  knopf.appendChild(bild);

  const verlauf = document.createElement('div');
  verlauf.className = 'karte-verlauf';
  verlauf.innerHTML = `
    <div class="karte-name"><span>${escapeHtml(katze.emoji || '🐱')}</span><span>${escapeHtml(name)}</span></div>
    <div class="karte-unten">
      <span class="chip-entfernung chip-${entfernungStufe(meter)}">${entfernungText(meter)}</span>
      <span class="karte-pfoten">${'🐾'.repeat(freundschaft(anzahl).stufe)}</span>
    </div>`;
  knopf.appendChild(verlauf);
  // Nach dem Verlauf, sonst schneidet der Namensbalken untere Sticker ab.
  stickerZeichnen(knopf, letzte);
  miezMomentAnhaengen(knopf, bild, letzte);

  knopf.addEventListener('click', () => steckbriefOeffnen(katze.id));
  return knopf;
}

function buchseiteBauen(katze) {
  const liste = sichtungenVon(katze.id);
  const letzte = liste[0];
  const meter = entfernungVonZuhause(katze.id);
  const ort = letzterOrt(katze.id);
  const platz = lieblingsplatz(katze.id);

  const seite = document.createElement('button');
  seite.className = `buchseite ${designKlasse(katze)}`.trim();
  seite.style.position = 'relative';

  const bildRahmen = document.createElement('div');
  bildRahmen.style.position = 'relative';

  const name = anzeigeName(katze);
  const bild = document.createElement('img');
  bild.alt = name;
  bild.className = filterKlasse(letzte);
  // Fehlt das große Foto, tut die Kachel es auch. Fehlt beides, bleibt der
  // Rahmen leer — nur abstürzen darf die Buchseite deswegen nicht.
  const bildQuelle = letzte && blobUrl(letzte.fotoBlob || letzte.miniaturBlob);
  if (bildQuelle) bild.src = bildQuelle;
  bildRahmen.appendChild(bild);
  stickerZeichnen(bildRahmen, letzte);
  seite.appendChild(bildRahmen);
  miezMomentAnhaengen(seite, bild, letzte);

  const chips = [];
  if (katze.geschlecht) chips.push(katze.geschlecht === 'kater' ? 'Kater' : 'Katze');
  if (katze.fellfarbe) chips.push(katze.fellfarbe);
  if (katze.augenfarbe) chips.push(`${katze.augenfarbe}e Augen`);
  if (katze.alter) chips.push(katze.alter);
  for (const merkmal of merkmalTexte(katze)) chips.push(merkmal);
  if (katze.merkmalFrei) chips.push(katze.merkmalFrei);
  if (katze.schmusefaktor) chips.push('🐾'.repeat(katze.schmusefaktor));
  for (const eigenschaft of katze.charakter || []) chips.push(eigenschaft);

  const text = document.createElement('div');
  text.className = 'buchseite-text';
  text.innerHTML = `
    <div class="buchseite-name"><span>${escapeHtml(katze.emoji || '🐱')}</span><span>${escapeHtml(name)}</span></div>
    ${katze.spitzname ? `<p class="buchseite-zeile">„${escapeHtml(katze.spitzname)}"</p>` : ''}
    <p class="buchseite-zeile">
      ${entfernungText(meter)} von Zuhause${ort && ort.ortsname ? ' · ' + escapeHtml(ort.ortsname) : ''}
    </p>
    <p class="buchseite-zeile">
      ${liste.length}× gesehen · ${freundschaft(liste.length).text}${letzte ? ' · zuletzt ' + datumText(letzte.aufgenommenAm) : ''}
    </p>
    ${platz && platz.name ? `<p class="buchseite-zeile">Lieblingsplatz: ${escapeHtml(platz.name)}</p>` : ''}
    <div class="buchseite-chips">${chips.map(c => `<span class="buchseite-chip">${escapeHtml(c)}</span>`).join('')}</div>`;
  seite.appendChild(text);

  seite.addEventListener('click', () => steckbriefOeffnen(katze.id));
  return seite;
}

function zeichneRaster() {
  abspielerWegraeumen();
  urlsFreigeben();
  const raster = $('#raster');
  const buch = $('#buch');
  raster.innerHTML = '';
  buch.innerHTML = '';

  const liste = sortiereKatzen();
  const imBuch = zustand.ansicht === 'buch';

  for (const katze of liste) {
    if (imBuch) buch.appendChild(buchseiteBauen(katze));
    else raster.appendChild(karteBauen(katze));
  }

  const leer = liste.length === 0;
  zeigen($('#leer'), leer);
  zeigen(raster, !leer && !imBuch);
  zeigen(buch, !leer && imBuch);
  zeigen($('#sortierung'), liste.length > 1);
  $('#knopf-ansicht').textContent = imBuch ? '▦' : '📖';
  $('#knopf-ansicht').setAttribute('aria-label', imBuch ? 'Als Raster zeigen' : 'Als Buch zeigen');

  $('#zaehler').textContent = liste.length === 0
    ? 'Noch keine Katze'
    : `${liste.length} ${liste.length === 1 ? 'Katze' : 'Katzen'} entdeckt`;
  $('#kopf-gruss').textContent = grussText();

  if (zustand.bereich === 'karte') zeichneUebersichtsKarte();
  if (zustand.bereich === 'michelle') michelleZeichnen();
}

// ---------------------------------------------------------------------------
// Karte
// ---------------------------------------------------------------------------

function zeichneUebersichtsKarte() {
  if (!karten.uebersicht) {
    karten.uebersicht = new MiniKarte($('#karte-flaeche'), {
      zentrum: zustand.zuhause || undefined,
      zoom: 16,
    });
  }

  const pins = [];
  if (zustand.zuhause) {
    pins.push({ ...zustand.zuhause, emoji: '🏡', art: 'zuhause', label: 'Zuhause' });
  }

  let mitOrt = 0;
  for (const katze of zustand.katzen) {
    const ort = letzterOrt(katze.id);
    if (!ort) continue;
    mitOrt++;
    pins.push({
      lat: ort.lat,
      lon: ort.lon,
      label: anzeigeName(katze),
      bildUrl: ort.miniaturBlob ? blobUrl(ort.miniaturBlob) : null,
      emoji: katze.emoji,
      beiKlick: () => steckbriefOeffnen(katze.id),
    });
  }

  karten.uebersicht.setzePins(pins);
  karten.uebersicht.setzeRinge(zustand.zuhause, [300, 1000]);
  karten.uebersicht.passeAn(pins);

  const ohneOrt = zustand.katzen.length - mitOrt;
  $('#karte-legende').textContent = zustand.katzen.length === 0
    ? 'Sobald du Katzen sammelst, tauchen sie hier auf.'
    : `${mitOrt} von ${zustand.katzen.length} Katzen haben einen Ort` +
      (ohneOrt ? ` · bei ${ohneOrt} fehlt er noch` : '');
}

// Blatt zum Setzen eines Ortes von Hand.
function ortWahlOeffnen(ziel, startPunkt) {
  zustand.ortWahl = { ziel, punkt: startPunkt || null };
  zeigen($('#ort-setzen'), true);

  if (karten.wahl) karten.wahl.zerstoere();
  karten.wahl = new MiniKarte($('#ort-karte'), {
    zentrum: startPunkt || zustand.zuhause || undefined,
    zoom: 17,
  });

  const pins = [];
  if (zustand.zuhause) pins.push({ ...zustand.zuhause, emoji: '🏡', art: 'zuhause' });
  if (startPunkt) pins.push({ ...startPunkt, emoji: '🐱', art: 'neu' });
  karten.wahl.setzePins(pins);

  $('#ort-ergebnis').textContent = startPunkt
    ? ortWahlText(startPunkt)
    : 'Noch nichts ausgewählt';

  karten.wahl.beiTipp(punkt => {
    zustand.ortWahl.punkt = punkt;
    const neu = [];
    if (zustand.zuhause) neu.push({ ...zustand.zuhause, emoji: '🏡', art: 'zuhause' });
    neu.push({ ...punkt, emoji: '🐱', art: 'neu' });
    karten.wahl.setzePins(neu);
    $('#ort-ergebnis').textContent = ortWahlText(punkt);
  });
}

function ortWahlText(punkt) {
  if (!zustand.zuhause) return 'Ort gemerkt';
  return `${entfernungText(entfernungMeter(zustand.zuhause, punkt))} von Zuhause`;
}

function ortWahlSchliessen() {
  if (karten.wahl) { karten.wahl.zerstoere(); karten.wahl = null; }
  zustand.ortWahl = null;
  zeigen($('#ort-setzen'), false);
}

async function ortWahlUebernehmen() {
  const wahl = zustand.ortWahl;
  if (!wahl || !wahl.punkt) { ortWahlSchliessen(); return; }

  if (wahl.ziel === 'anlegen' && zustand.anlegen) {
    zustand.anlegen.lat = wahl.punkt.lat;
    zustand.anlegen.lon = wahl.punkt.lon;
    zustand.anlegen.ortHerkunft = 'karte';
    $('#anlegen-ort').textContent = ortsBandText();
  } else {
    const sichtung = zustand.sichtungen.find(s => s.id === wahl.ziel);
    if (sichtung) {
      sichtung.lat = wahl.punkt.lat;
      sichtung.lon = wahl.punkt.lon;
      sichtung.ortsname = null;
      await sichtungen.speichern(sichtung);
      zeichneRaster();
      if (zustand.offenerSteckbrief) steckbriefOeffnen(zustand.offenerSteckbrief);
      ortsnameNachtragen(sichtung);
    }
  }
  ortWahlSchliessen();
}

// ---------------------------------------------------------------------------
// Foto aufnehmen und Katze anlegen
// ---------------------------------------------------------------------------

function chipsBauen(behaelter, werte, gewaehlt, beiWahl) {
  behaelter.innerHTML = '';
  for (const wert of werte) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (wert === gewaehlt ? ' chip-gewaehlt' : '');
    chip.textContent = wert;
    chip.addEventListener('click', () => {
      const warGewaehlt = chip.classList.contains('chip-gewaehlt');
      behaelter.querySelectorAll('.chip').forEach(c => c.classList.remove('chip-gewaehlt'));
      if (warGewaehlt) { beiWahl(null); return; }   // nochmal tippen = abwählen
      chip.classList.add('chip-gewaehlt');
      beiWahl(wert);
    });
    behaelter.appendChild(chip);
  }
}

function mehrfachChips(behaelter, werte, gewaehlte, beiWahl) {
  const gesetzt = new Set(gewaehlte || []);
  behaelter.innerHTML = '';
  for (const wert of werte) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip' + (gesetzt.has(wert) ? ' chip-gewaehlt' : '');
    chip.textContent = wert;
    chip.addEventListener('click', () => {
      if (gesetzt.has(wert)) { gesetzt.delete(wert); chip.classList.remove('chip-gewaehlt'); }
      else { gesetzt.add(wert); chip.classList.add('chip-gewaehlt'); }
      beiWahl([...gesetzt]);
    });
    behaelter.appendChild(chip);
  }
}

function pfotenWahl(behaelter, wert, beiWahl) {
  behaelter.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.textContent = '🐾';
    knopf.className = i <= wert ? 'pfote-an' : '';
    knopf.setAttribute('aria-label', `${i} von 5`);
    knopf.addEventListener('click', () => {
      const neu = wert === i ? 0 : i;   // nochmal tippen = zurücksetzen
      wert = neu;
      [...behaelter.children].forEach((k, index) =>
        k.classList.toggle('pfote-an', index < neu));
      beiWahl(neu);
    });
    behaelter.appendChild(knopf);
  }
}

// Fellfarbe: die sieben gängigen zum Antippen, dazu ein Feld zum Selberschreiben.
// Beides führt in dasselbe Feld — es gibt nur EINE Fellfarbe, egal woher sie kommt.
// Eine automatische Erkennung aus dem Foto stand hier schon einmal und ist wieder
// geflogen: An Michelles echtem Foto (schwarzer Kater auf hellen Gehwegplatten)
// riet sie „gefleckt", weil der helle Untergrund wie eine zweite Fellfarbe aussieht.
// Ein falscher Vorschlag, den sie womöglich übersieht, ist schlechter als keiner.
function fellWahl(chipFeld, textFeld, gewaehlt, beiWahl) {
  const istListenFarbe = FELLFARBEN.some(f => gleich(f, gewaehlt));

  chipsBauen(chipFeld, FELLFARBEN, istListenFarbe ? gewaehlt : null, wert => {
    textFeld.value = '';          // Chip gewinnt: das eigene Wort verschwindet
    beiWahl(wert);
  });

  textFeld.value = gewaehlt && !istListenFarbe ? gewaehlt : '';
  textFeld.oninput = () => {
    const eigen = textFeld.value.trim();
    if (eigen) chipFeld.querySelectorAll('.chip').forEach(c => c.classList.remove('chip-gewaehlt'));
    beiWahl(eigen || null);
  };
}

// Der Ausweis: Katze oder Kater. Drei gleichwertige Felder, eines davon ist
// „weiß ich noch nicht" — deshalb keine Abwahl nötig, es ist immer eines gesetzt.
function ausweisWahl(behaelter, gewaehlt, beiWahl) {
  behaelter.innerHTML = '';
  for (const eintrag of GESCHLECHT) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'ausweis-feld' + (eintrag.id === gewaehlt ? ' ausweis-gewaehlt' : '');
    knopf.innerHTML = `<span class="ausweis-zeichen">${eintrag.zeichen}</span>
      <span class="ausweis-wort">${eintrag.wort}</span>
      ${eintrag.zusatz ? `<span class="ausweis-zusatz">${eintrag.zusatz}</span>` : ''}`;
    knopf.addEventListener('click', () => {
      behaelter.querySelectorAll('.ausweis-feld').forEach(f => f.classList.remove('ausweis-gewaehlt'));
      knopf.classList.add('ausweis-gewaehlt');
      beiWahl(eintrag.id);
    });
    behaelter.appendChild(knopf);
  }
}

// Erkennungszeichen: Emoji und Wort, mehrere möglich. Zu einzelnen Merkmalen
// gehört eine Erklärung — die erscheint unter der Reihe, sobald es ausgewählt ist.
function merkmalChips(behaelter, gewaehlte, beiWahl, erklaerungsFeld = null) {
  const gesetzt = new Set(gewaehlte || []);
  behaelter.innerHTML = '';

  const erklaerungZeigen = () => {
    if (!erklaerungsFeld) return;
    const offen = MERKMALE.filter(m => m.erklaerung && gesetzt.has(m.id));
    erklaerungsFeld.textContent = offen.map(m => `${m.emoji} ${m.erklaerung}`).join(' ');
    zeigen(erklaerungsFeld, offen.length > 0);
  };

  for (const merkmal of MERKMALE) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip chip-merkmal' + (gesetzt.has(merkmal.id) ? ' chip-gewaehlt' : '');
    chip.innerHTML = `<span class="chip-emoji">${merkmal.emoji}</span>${escapeHtml(merkmal.text)}`;
    chip.addEventListener('click', () => {
      if (gesetzt.has(merkmal.id)) { gesetzt.delete(merkmal.id); chip.classList.remove('chip-gewaehlt'); }
      else { gesetzt.add(merkmal.id); chip.classList.add('chip-gewaehlt'); }
      erklaerungZeigen();
      beiWahl([...gesetzt]);
    });
    behaelter.appendChild(chip);
  }
  erklaerungZeigen();
}

// Foto-Filter zum Ansehen statt zum Lesen: Jede Kachel zeigt Michelles eigenes
// Foto mit genau diesem Filter. Sie wählt, was ihr gefällt, ohne ein Wort deuten
// zu müssen. Alle Kacheln teilen dieselbe Bildadresse — kein zusätzlicher Speicher.
function filterChips(behaelter, bildUrl, gewaehlt, beiWahl) {
  behaelter.innerHTML = '';
  for (const eintrag of FILTER) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'filterkachel' + (gleich(eintrag.id, gewaehlt) ? ' filterkachel-gewaehlt' : '');

    const rahmen = document.createElement('div');
    rahmen.className = 'filterkachel-bild';
    if (bildUrl) {
      const bild = document.createElement('img');
      bild.src = bildUrl;
      bild.alt = '';
      bild.className = eintrag.id === 'Original' ? '' : `filter-${schluessel(eintrag.id)}`;
      rahmen.appendChild(bild);
    } else {
      rahmen.textContent = eintrag.emoji;
    }

    const text = document.createElement('span');
    text.className = 'filterkachel-text';
    text.textContent = eintrag.text;

    knopf.append(rahmen, text);
    knopf.addEventListener('click', () => {
      behaelter.querySelectorAll('.filterkachel')
        .forEach(k => k.classList.remove('filterkachel-gewaehlt'));
      knopf.classList.add('filterkachel-gewaehlt');
      beiWahl(eintrag.id);
    });
    behaelter.appendChild(knopf);
  }
}

// Safari räumt die Ortsdaten meist aus dem Foto. Dann fragen wir das Handy —
// Michelle steht beim Fotografieren ohnehin vor der Katze.
async function standortErmitteln(exif = {}) {
  if (exif.lat != null) return { lat: exif.lat, lon: exif.lon, ortHerkunft: 'foto' };
  try {
    const jetzt = await standortHolen();
    return { lat: jetzt.lat, lon: jetzt.lon, ortHerkunft: 'handy' };
  } catch {
    return { lat: null, lon: null, ortHerkunft: null };
  }
}

function dateiVerarbeiten(datei, katzeId = null) {
  if ((datei.type || '').startsWith('video/')) return videoVerarbeiten(datei, katzeId);
  return fotoVerarbeiten(datei, katzeId);
}

async function fotoVerarbeiten(datei, katzeId = null) {
  ladenAn('Foto wird eingeklebt …');
  try {
    const [bilder, exif] = await Promise.all([fotoAufbereiten(datei), exifAuslesen(datei)]);
    const ort = await standortErmitteln(exif);

    zustand.anlegen = {
      katzeId,
      typ: 'foto',
      fotoBlob: bilder.fotoBlob,
      miniaturBlob: bilder.miniaturBlob,
      ...ort,
      aufgenommenAm: exif.aufgenommenAm || new Date(datei.lastModified || Date.now()),
      fellfarbe: null,
      geschlecht: null,
      merkmale: [],
      merkmalFrei: '',
      emoji: '🐱',
    };

    ladenAus();

    if (katzeId) { await sichtungSpeichern(); return; }
    formularOeffnen();
  } catch (fehler) {
    ladenAus();
    blackySagt(fehler.message || 'Das Foto mochte ich nicht.');
  }
}

// ---------------------------------------------------------------------------
// Video → Miez-Moment
// ---------------------------------------------------------------------------

async function videoVerarbeiten(datei, katzeId = null) {
  ladenAn('Video wird geöffnet …');
  try {
    const quelle = await videoLaden(datei);
    zustand.momentWahl = { quelle, datei, katzeId, start: 0, vorschauUrl: null };
    ladenAus();
    await momentWahlOeffnen();
  } catch (fehler) {
    ladenAus();
    blackySagt(fehler.message || 'Mit diesem Video kann ich nichts anfangen.');
  }
}

async function momentWahlOeffnen() {
  const wahl = zustand.momentWahl;
  const spielraum = Math.max(0, (wahl.quelle.dauer || 0) - momentDauer);

  const schieber = $('#moment-schieber');
  schieber.value = 0;
  schieber.disabled = spielraum <= 0;
  zeigen($('#moment-waehlen'), true);
  await momentVorschau(0);
}

let vorschauTimer = null;
function momentVorschauSpaeter(anteil) {
  clearTimeout(vorschauTimer);
  vorschauTimer = setTimeout(() => momentVorschau(anteil), 120);
}

async function momentVorschau(anteil) {
  const wahl = zustand.momentWahl;
  if (!wahl) return;
  const spielraum = Math.max(0, (wahl.quelle.dauer || 0) - momentDauer);
  wahl.start = spielraum * anteil;

  // Beim schnellen Schieben können sich zwei Vorschauen überholen — dasselbe
  // Video springt dann für beide. Nur die jüngste Anfrage darf das Bild setzen,
  // sonst zeigt die Vorschau am Ende einen älteren Zeitpunkt.
  const meinLauf = (wahl.lauf || 0) + 1;
  wahl.lauf = meinLauf;

  $('#moment-zeit').textContent = spielraum > 0
    ? `ab Sekunde ${wahl.start.toFixed(1).replace('.', ',')} · ${momentDauer} Sekunden`
    : `das ganze Video · ${(wahl.quelle.dauer || 0).toFixed(1).replace('.', ',')} Sekunden`;

  try {
    const bild = await standbild(wahl.quelle.video, wahl.start, 900, 0.8);
    if (!zustand.momentWahl || wahl.lauf !== meinLauf) return;
    if (wahl.vorschauUrl) URL.revokeObjectURL(wahl.vorschauUrl);
    wahl.vorschauUrl = URL.createObjectURL(bild);
    $('#moment-vorschau').src = wahl.vorschauUrl;
  } catch {
    // Kein Vorschaubild — der Schnitt selbst kann trotzdem klappen.
  }
}

function momentWahlSchliessen() {
  const wahl = zustand.momentWahl;
  if (wahl) {
    if (wahl.vorschauUrl) URL.revokeObjectURL(wahl.vorschauUrl);
    wahl.quelle.schliessen();
  }
  zustand.momentWahl = null;
  zeigen($('#moment-waehlen'), false);
}

async function momentSchneidenUndWeiter() {
  const wahl = zustand.momentWahl;
  if (!wahl) return;
  const { quelle, datei, katzeId, start } = wahl;

  zeigen($('#moment-waehlen'), false);
  ladenAn('Blacky schneidet …');

  try {
    const frames = await momentSchneiden(quelle.video, start, anteil => {
      $('#lader-text').textContent = `Blacky schneidet … ${Math.round(anteil * 100)} %`;
    });
    const fotoBlob = await standbild(quelle.video, start, 1600, 0.85);
    const miniaturBlob = await standbild(quelle.video, start, 600, 0.75);
    const ort = await standortErmitteln();

    if (wahl.vorschauUrl) URL.revokeObjectURL(wahl.vorschauUrl);
    quelle.schliessen();
    zustand.momentWahl = null;

    zustand.anlegen = {
      katzeId,
      typ: 'video',
      fotoBlob,
      miniaturBlob,
      videoBlob: datei,
      miezFrames: frames,
      miezStart: start,
      ...ort,
      aufgenommenAm: new Date(datei.lastModified || Date.now()),
      fellfarbe: null,
      geschlecht: null,
      merkmale: [],
      merkmalFrei: '',
      emoji: '🐱',
    };

    ladenAus();
    if (katzeId) { await sichtungSpeichern(); return; }
    formularOeffnen();
  } catch (fehler) {
    ladenAus();
    momentWahlSchliessen();
    blackySagt(fehler.message || 'Das Schneiden hat nicht geklappt.');
  }
}

function ortsBandText() {
  const a = zustand.anlegen;
  if (!a) return '';
  if (a.lat == null) return '📍 Ort unbekannt — tippe unten auf die Karte';

  const meter = zustand.zuhause ? entfernungMeter(zustand.zuhause, a) : null;
  const herkunft = { foto: 'aus dem Foto', handy: 'von hier', karte: 'von Hand gesetzt' }[a.ortHerkunft] || '';
  if (meter == null) return `📍 Standort gemerkt${herkunft ? ' · ' + herkunft : ''}`;
  return `📍 ${entfernungText(meter)} von Zuhause · ${herkunft}`;
}

// Die Vorschläge hängen an Geschlecht und Fellfarbe — ändert sie eines davon,
// werden sie neu gebaut.
function namensvorschlaegeZeichnen() {
  const a = zustand.anlegen;
  if (!a) return;
  const behaelter = $('#anlegen-namensvorschlag');
  behaelter.innerHTML = '';
  for (const vorschlag of namensVorschlaege(a, zustand.katzen.length + 1)) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = vorschlag;
    chip.addEventListener('click', () => {
      $('#anlegen-name').value = vorschlag;
      $('#anlegen-name').focus();
    });
    behaelter.appendChild(chip);
  }
}

function formularOeffnen() {
  const a = zustand.anlegen;
  const vorschauUrl = blobUrl(a.fotoBlob);
  const vorschau = $('#anlegen-vorschau');
  if (vorschauUrl) vorschau.src = vorschauUrl;
  vorschau.className = 'vorschau';
  $('#anlegen-ort').textContent = ortsBandText();
  $('#anlegen-name').value = '';
  $('#anlegen-merkmal-frei').value = '';

  ausweisWahl($('#anlegen-geschlecht'), a.geschlecht, wert => {
    a.geschlecht = wert;
    namensvorschlaegeZeichnen();
  });

  fellWahl($('#anlegen-fell'), $('#anlegen-fell-frei'), a.fellfarbe, wert => {
    a.fellfarbe = wert;
    namensvorschlaegeZeichnen();
  });

  merkmalChips($('#anlegen-merkmale'), a.merkmale, wert => { a.merkmale = wert; },
    $('#anlegen-merkmal-erklaerung'));

  chipsBauen($('#anlegen-emoji'), EMOJIS, '🐱', wert => { a.emoji = wert || '🐱'; });

  filterChips($('#anlegen-filter'), vorschauUrl, a.filter || 'Original', wert => {
    a.filter = wert || 'Original';
    vorschau.className = `vorschau ${filterKlasse(a)}`.trim();
  });

  namensvorschlaegeZeichnen();
  zeigen($('#anlegen'), true);
  setTimeout(() => $('#anlegen-name').focus(), 350);
}

function neueSichtung(katzeId, quelle) {
  return {
    id: neueId(),
    katzeId,
    typ: quelle.typ || 'foto',
    fotoBlob: quelle.fotoBlob,
    miniaturBlob: quelle.miniaturBlob,
    videoBlob: quelle.videoBlob || null,
    miezFrames: quelle.miezFrames || null,
    miezStart: quelle.miezStart ?? null,
    aufgenommenAm: quelle.aufgenommenAm.toISOString(),
    lat: quelle.lat,
    lon: quelle.lon,
    ortsname: null,
    notiz: '',
    filter: quelle.filter || 'Original',
    sticker: [],
  };
}

async function sichtungSpeichern() {
  const a = zustand.anlegen;
  const sichtung = neueSichtung(a.katzeId, a);
  if (!await sicherSpeichern(() => sichtungen.speichern(sichtung))) return;
  zustand.sichtungen.push(sichtung);
  zustand.anlegen = null;

  zeichneRaster();
  if (zustand.offenerSteckbrief) steckbriefOeffnen(zustand.offenerSteckbrief);
  konfetti();
  blackySagt('Noch ein Bild von ihr — schön!');
  ortsnameNachtragen(sichtung);
  abzeichenPruefen();
}

// Der Straßenname wird genau einmal geholt und dann mitgespeichert. Das läuft im
// Hintergrund weiter, während Michelle schon weitertippt — deshalb danach prüfen,
// ob die Sichtung überhaupt noch da ist. Sonst würde ein Bild, das sie in der
// Zwischenzeit gelöscht hat, durch das Speichern wieder auftauchen.
async function ortsnameNachtragen(sichtung) {
  if (sichtung.lat == null || sichtung.ortsname) return;
  const name = await ortsnameHolen(sichtung.lat, sichtung.lon);
  if (!name) return;
  if (!zustand.sichtungen.some(s => s.id === sichtung.id)) return;
  sichtung.ortsname = name;
  await sichtungen.speichern(sichtung);
  if (zustand.offenerSteckbrief) steckbriefOeffnen(zustand.offenerSteckbrief);
}

async function katzeAnlegen() {
  const a = zustand.anlegen;
  // Kein Muss: Streuner und Urlaubskatzen haben keinen Namen, den Michelle
  // wissen könnte. Bleibt das Feld leer, nehmen wir stillschweigend den ersten
  // Vorschlag — kein Dialog, kein Vorwurf. Umbenennen kann sie jederzeit.
  const name = $('#anlegen-name').value.trim()
    || namensVorschlaege(a, zustand.katzen.length + 1)[0];

  const katze = {
    id: neueId(),
    name,
    spitzname: '',
    emoji: a.emoji || '🐱',
    geschlecht: a.geschlecht || null,
    fellfarbe: a.fellfarbe,
    augenfarbe: null,
    alter: null,
    merkmale: a.merkmale || [],
    merkmalFrei: $('#anlegen-merkmal-frei').value.trim(),
    schmusefaktor: 0,
    charakter: [],
    wohntBei: '',
    kartenDesign: 'Polaroid',   // genau so geschrieben wie in DESIGNS
    angelegtAm: new Date().toISOString(),
  };
  const sichtung = neueSichtung(katze.id, a);

  const ging = await sicherSpeichern(async () => {
    await katzen.speichern(katze);
    await sichtungen.speichern(sichtung);
  });
  if (!ging) return;
  zustand.katzen.push(katze);
  zustand.sichtungen.push(sichtung);
  zustand.anlegen = null;

  zeigen($('#anlegen'), false);
  zeichneRaster();
  konfetti();

  const anzahl = zustand.katzen.length;
  blackySagt(anzahl === 1
    ? 'Deine allererste Katze!'
    : `Nummer ${anzahl}! ${BLACKY_SPRUECHE[anzahl % BLACKY_SPRUECHE.length]}`);

  ortsnameNachtragen(sichtung);
  abzeichenPruefen();
}

// ---------------------------------------------------------------------------
// Steckbrief
// ---------------------------------------------------------------------------

let steckbriefAbspieler = null;

function faktKarte(titel, wert) {
  const fakt = document.createElement('div');
  fakt.className = 'fakt';
  fakt.innerHTML = `<div class="fakt-titel">${escapeHtml(titel)}</div><div class="fakt-wert">${escapeHtml(wert)}</div>`;
  return fakt;
}

function steckbriefOeffnen(katzeId) {
  const katze = zustand.katzen.find(k => k.id === katzeId);
  if (!katze) return;
  zustand.offenerSteckbrief = katzeId;

  const liste = sichtungenVon(katzeId);
  const letzte = liste[0];
  const ort = letzterOrt(katzeId);
  const meter = entfernungVonZuhause(katzeId);
  const platz = lieblingsplatz(katzeId);
  const lage = status(katzeId);

  const behaelter = $('#steckbrief-inhalt');
  behaelter.innerHTML = '';

  const griff = document.createElement('div');
  griff.className = 'blatt-griff';
  behaelter.appendChild(griff);

  // Immer aufräumen, auch wenn diese Katze gar kein Bild hat — sonst läuft der
  // Abspieler der zuvor geöffneten Katze im Hintergrund weiter.
  if (steckbriefAbspieler) { steckbriefAbspieler.wegraeumen(); steckbriefAbspieler = null; }

  const hatMiez = !!(letzte && letzte.miezFrames && letzte.miezFrames.length > 1);
  const url = letzte ? blobUrl(letzte.fotoBlob || letzte.miniaturBlob) : null;

  if (url || hatMiez) {
    const rahmen = document.createElement('div');
    rahmen.className = `steckbrief-rahmen ${designKlasse(katze)}`.trim();

    const fuellung = document.createElement('img');
    fuellung.className = 'steckbrief-fuellung';
    if (url) fuellung.src = url;
    fuellung.alt = '';
    fuellung.setAttribute('aria-hidden', 'true');

    const bild = document.createElement('img');
    bild.className = `steckbrief-bild ${filterKlasse(letzte)}`.trim();
    bild.alt = anzeigeName(katze);
    if (url) bild.src = url;

    rahmen.append(fuellung, bild);
    stickerZeichnen(rahmen, letzte);
    behaelter.appendChild(rahmen);

    // Im Steckbrief läuft der Miez-Moment sofort — hier schaut sie ja hin.
    if (hatMiez) {
      const zeichen = document.createElement('div');
      zeichen.className = 'miez-zeichen miez-laeuft';
      zeichen.innerHTML = '<span class="miez-punkt"></span><span>Miez-Moment</span>';
      rahmen.appendChild(zeichen);
      steckbriefAbspieler = momentAbspieler(bild, letzte.miezFrames);
      steckbriefAbspieler.start();
    }
  }

  const kopf = document.createElement('div');
  kopf.className = 'steckbrief-kopf';
  kopf.innerHTML = `<span style="font-size:28px">${escapeHtml(katze.emoji || '🐱')}</span>
    <h2>${escapeHtml(anzeigeName(katze))}</h2>`;
  behaelter.appendChild(kopf);

  if (katze.spitzname) {
    const spitz = document.createElement('p');
    spitz.className = 'buchseite-zeile';
    spitz.textContent = `„${katze.spitzname}"`;
    behaelter.appendChild(spitz);
  }

  const fakten = document.createElement('div');
  fakten.className = 'steckbrief-fakten';
  const eintraege = [
    ['Entfernung', entfernungText(meter)],
    ['Gesehen', `${liste.length}×`],
    ['Freundschaft', freundschaft(liste.length).text],
    ['Zuletzt', letzte ? datumText(letzte.aufgenommenAm) : '—'],
  ];
  if (katze.geschlecht) {
    eintraege.push(['Ausweis', katze.geschlecht === 'kater' ? '♂ Kater' : '♀ Katze']);
  }
  if (katze.fellfarbe) eintraege.push(['Fell', katze.fellfarbe]);
  if (katze.augenfarbe) eintraege.push(['Augen', katze.augenfarbe]);
  if (katze.alter) eintraege.push(['Alter', katze.alter]);
  if (katze.schmusefaktor) eintraege.push(['Schmusen', '🐾'.repeat(katze.schmusefaktor)]);
  if (ort && ort.ortsname) eintraege.push(['Ort', ort.ortsname]);
  if (platz && platz.name) eintraege.push(['Lieblingsplatz', platz.name]);
  if (katze.wohntBei) eintraege.push(['Wohnt bei', katze.wohntBei]);
  if (lage) eintraege.push(['Status', lage]);
  for (const [titel, wert] of eintraege) fakten.appendChild(faktKarte(titel, wert));
  behaelter.appendChild(fakten);

  // Erkennungszeichen — das, woran sie die Katze beim nächsten Mal wiedererkennt.
  const merkmale = merkmalTexte(katze);
  if (katze.merkmalFrei) merkmale.push(katze.merkmalFrei);
  if (merkmale.length) {
    const titel = document.createElement('p');
    titel.className = 'feld-titel';
    titel.style.marginTop = '16px';
    titel.textContent = 'Daran erkennst du sie';
    behaelter.appendChild(titel);

    const chips = document.createElement('div');
    chips.className = 'buchseite-chips';
    chips.innerHTML = merkmale
      .map(m => `<span class="buchseite-chip">${escapeHtml(m)}</span>`).join('');
    behaelter.appendChild(chips);
  }

  if ((katze.charakter || []).length) {
    const chips = document.createElement('div');
    chips.className = 'buchseite-chips';
    chips.innerHTML = katze.charakter
      .map(c => `<span class="buchseite-chip">${escapeHtml(c)}</span>`).join('');
    behaelter.appendChild(chips);
  }

  // Kleine Karte nur, wenn es etwas zu zeigen gibt.
  if (ort) {
    const rahmen = document.createElement('div');
    rahmen.className = 'karte-rahmen karte-rahmen-klein';
    const flaeche = document.createElement('div');
    rahmen.appendChild(flaeche);
    behaelter.appendChild(rahmen);

    const mini = new MiniKarte(flaeche, { zentrum: ort, zoom: 16 });
    const pins = [{ lat: ort.lat, lon: ort.lon, emoji: katze.emoji, art: 'neu' }];
    if (zustand.zuhause) pins.push({ ...zustand.zuhause, emoji: '🏡', art: 'zuhause' });
    mini.setzePins(pins);
    mini.passeAn(pins);
  } else if (letzte) {
    const nachtragen = document.createElement('button');
    nachtragen.className = 'knopf knopf-leise knopf-breit';
    nachtragen.textContent = 'Ort auf der Karte nachtragen';
    nachtragen.addEventListener('click', () => ortWahlOeffnen(letzte.id, null));
    behaelter.appendChild(nachtragen);
  }

  if (liste.length > 1) {
    const titel = document.createElement('p');
    titel.className = 'feld-titel';
    titel.style.marginTop = '20px';
    titel.textContent = 'Alle Begegnungen';
    behaelter.appendChild(titel);

    const streifen = document.createElement('div');
    streifen.className = 'streifen';
    for (const s of liste) {
      const quelle = blobUrl(s.miniaturBlob || s.fotoBlob);
      if (!quelle) continue;   // Bild fehlt: Platzhalter wäre unschöner als Lücke
      const mini = document.createElement('img');
      mini.alt = datumText(s.aufgenommenAm);
      mini.src = quelle;
      streifen.appendChild(mini);
    }
    behaelter.appendChild(streifen);
  }

  const knoepfe = document.createElement('div');
  knoepfe.className = 'blatt-knoepfe';

  if (letzte) {
    const bildWeg = document.createElement('button');
    bildWeg.className = 'knopf knopf-leise knopf-breit';
    bildWeg.textContent = 'Dieses Bild löschen';
    bildWeg.style.marginTop = '12px';
    bildWeg.addEventListener('click', () => sichtungLoeschen(katze, letzte, liste.length));
    behaelter.appendChild(bildWeg);
  }

  if (letzte && letzte.videoBlob) {
    const schauen = document.createElement('button');
    schauen.className = 'knopf knopf-breit';
    schauen.textContent = '▶︎ Video ansehen';
    schauen.style.marginTop = '18px';
    schauen.addEventListener('click', () => videoSchauOeffnen(letzte));
    behaelter.appendChild(schauen);
  }

  if (katze.miauAudio) {
    const miau = document.createElement('button');
    miau.className = 'knopf knopf-breit';
    miau.textContent = '🔊 So klingt sie';
    miau.style.marginTop = '12px';
    miau.addEventListener('click', () => miauAbspielen(katze.miauAudio));
    behaelter.appendChild(miau);
  }

  if (letzte) {
    // Sticker brauchen ein Foto zum Draufkleben.
    if (letzte.fotoBlob || letzte.miniaturBlob) {
      const kleben = document.createElement('button');
      kleben.className = 'knopf knopf-leise knopf-breit';
      kleben.textContent = '✨ Sticker aufkleben';
      kleben.addEventListener('click', () => stickerOeffnen(letzte));
      behaelter.appendChild(kleben);
    }

    const stimmungTitel = document.createElement('p');
    stimmungTitel.className = 'feld-titel';
    stimmungTitel.style.marginTop = '18px';
    stimmungTitel.textContent = 'Wie soll das Foto aussehen?';
    behaelter.appendChild(stimmungTitel);

    const stimmung = document.createElement('div');
    stimmung.className = 'filterwahl';
    filterChips(stimmung, url, letzte.filter || 'Original', async wert => {
      letzte.filter = wert || 'Original';
      await sichtungen.speichern(letzte);
      zeichneRaster();
      steckbriefOeffnen(katzeId);
    });
    behaelter.appendChild(stimmung);
  }

  const nochEins = document.createElement('button');
  nochEins.className = 'knopf';
  nochEins.textContent = 'Neues Bild';
  nochEins.addEventListener('click', () => dateiWaehlen(katzeId));

  const bearbeiten = document.createElement('button');
  bearbeiten.className = 'knopf knopf-leise';
  bearbeiten.textContent = 'Steckbrief';
  bearbeiten.addEventListener('click', () => bearbeitenOeffnen(katzeId));

  knoepfe.append(nochEins, bearbeiten);
  behaelter.appendChild(knoepfe);

  const zu = document.createElement('button');
  zu.className = 'knopf knopf-leise knopf-breit';
  zu.textContent = 'Schließen';
  zu.addEventListener('click', steckbriefSchliessen);
  behaelter.appendChild(zu);

  const loeschen = document.createElement('button');
  loeschen.className = 'knopf knopf-leise knopf-breit';
  loeschen.textContent = 'Katze aus dem Buch nehmen';
  loeschen.addEventListener('click', async () => {
    if (!confirm(`${anzeigeName(katze)} wirklich aus deinem Katzenparadies nehmen?`)) return;
    await katzeKomplettLoeschen(katze.id);
    zustand.katzen = zustand.katzen.filter(k => k.id !== katze.id);
    zustand.sichtungen = zustand.sichtungen.filter(s => s.katzeId !== katze.id);
    steckbriefSchliessen();
    zeichneRaster();
  });
  behaelter.appendChild(loeschen);

  zeigen($('#steckbrief'), true);
}

// Ein Fehlgriff soll nicht die ganze Katze kosten.
async function sichtungLoeschen(katze, sichtung, anzahl) {
  if (anzahl <= 1) {
    if (!confirm(`Das ist das einzige Bild von ${anzeigeName(katze)}. `
      + 'Soll sie ganz aus deinem Katzenparadies verschwinden?')) return;
    await katzeKomplettLoeschen(katze.id);
    zustand.katzen = zustand.katzen.filter(k => k.id !== katze.id);
    zustand.sichtungen = zustand.sichtungen.filter(s => s.katzeId !== katze.id);
    steckbriefSchliessen();
    zeichneRaster();
    blackySagt(`${anzeigeName(katze)} ist wieder draußen.`);
    return;
  }

  if (!confirm('Dieses Bild löschen? Die Katze bleibt in deinem Buch.')) return;
  await sichtungen.loeschen(sichtung.id);
  zustand.sichtungen = zustand.sichtungen.filter(s => s.id !== sichtung.id);
  zeichneRaster();
  steckbriefOeffnen(katze.id);
  blackySagt('Weg damit.');
}

function steckbriefSchliessen() {
  if (steckbriefAbspieler) { steckbriefAbspieler.wegraeumen(); steckbriefAbspieler = null; }
  zustand.offenerSteckbrief = null;
  zeigen($('#steckbrief'), false);
}

// ---------------------------------------------------------------------------
// Steckbrief bearbeiten
// ---------------------------------------------------------------------------

function bearbeitenOeffnen(katzeId) {
  const katze = zustand.katzen.find(k => k.id === katzeId);
  if (!katze) return;
  const entwurf = { ...katze, charakter: [...(katze.charakter || [])] };

  // Weiche Übernahme: Die eigene Frage „Halsband?" ist in die Erkennungszeichen
  // aufgegangen. Alte Katzen mit gesetztem Halsband bekommen das Merkmal hier
  // dazu; das alte Feld wird beim Speichern geleert. Kein Umschreiben der Daten.
  entwurf.merkmale = [...(katze.merkmale || [])];
  if (katze.halsband && !entwurf.merkmale.includes('halsband')) {
    entwurf.merkmale.push('halsband');
  }
  zustand.bearbeiteKatze = entwurf;

  $('#bearbeiten-titel').textContent = `Steckbrief von ${anzeigeName(katze)}`;
  $('#bearbeiten-name').value = katze.name || '';
  $('#bearbeiten-spitzname').value = katze.spitzname || '';
  $('#bearbeiten-wohnt').value = katze.wohntBei || '';
  $('#bearbeiten-merkmal-frei').value = katze.merkmalFrei || '';

  ausweisWahl($('#bearbeiten-geschlecht'), katze.geschlecht || null,
    w => { entwurf.geschlecht = w; });
  merkmalChips($('#bearbeiten-merkmale'), entwurf.merkmale, w => { entwurf.merkmale = w; });
  chipsBauen($('#bearbeiten-emoji'), EMOJIS, katze.emoji, w => { entwurf.emoji = w || '🐱'; });
  fellWahl($('#bearbeiten-fell'), $('#bearbeiten-fell-frei'), katze.fellfarbe,
    w => { entwurf.fellfarbe = w; });
  chipsBauen($('#bearbeiten-augen'), AUGENFARBEN, katze.augenfarbe, w => { entwurf.augenfarbe = w; });
  chipsBauen($('#bearbeiten-alter'), ALTERSSTUFEN, katze.alter, w => { entwurf.alter = w; });
  mehrfachChips($('#bearbeiten-charakter'), CHARAKTER, katze.charakter, w => { entwurf.charakter = w; });
  pfotenWahl($('#bearbeiten-schmuse'), katze.schmusefaktor || 0, w => { entwurf.schmusefaktor = w; });
  chipsBauen($('#bearbeiten-design'), DESIGNS, designName(katze.kartenDesign),
    w => { entwurf.kartenDesign = w || 'Schlicht'; });
  miauStandZeichnen();

  zeigen($('#bearbeiten'), true);
}

async function bearbeitenSpeichern() {
  const entwurf = zustand.bearbeiteKatze;
  if (!entwurf) return;

  // Auch hier kein Zwang: Löscht sie den Namen, springt der Anzeigename ein.
  entwurf.name = $('#bearbeiten-name').value.trim() || anzeigeName(entwurf);
  entwurf.spitzname = $('#bearbeiten-spitzname').value.trim();
  entwurf.wohntBei = $('#bearbeiten-wohnt').value.trim();
  entwurf.merkmalFrei = $('#bearbeiten-merkmal-frei').value.trim();
  // Das alte Halsband-Feld ist in die Merkmale aufgegangen.
  entwurf.halsband = false;

  if (!await sicherSpeichern(() => katzen.speichern(entwurf))) return;
  const index = zustand.katzen.findIndex(k => k.id === entwurf.id);
  if (index >= 0) zustand.katzen[index] = entwurf;
  zustand.bearbeiteKatze = null;

  zeigen($('#bearbeiten'), false);
  zeichneRaster();
  if (zustand.offenerSteckbrief) steckbriefOeffnen(zustand.offenerSteckbrief);
  blackySagt('Gemerkt.');
  abzeichenPruefen();
}

// ---------------------------------------------------------------------------
// Sicherung
// ---------------------------------------------------------------------------

function sicherungHinweis(text, dauerhaft = false) {
  const p = $('#sicherung-hinweis');
  p.textContent = text;
  zeigen(p, !!text);
  if (text && !dauerhaft) setTimeout(() => { if (p.textContent === text) zeigen(p, false); }, 6000);
}

async function sicherungMachen() {
  if (zustand.katzen.length === 0) {
    sicherungHinweis('Noch keine Katze da, die man sichern könnte.');
    return;
  }

  const stand = videoStand();
  let mitVideos = true;
  if (stand.anzahl > 0) {
    mitVideos = confirm(
      `Sollen die ${stand.anzahl} Originalvideos mit in die Sicherung `
      + `(${groesseText(stand.bytes)} zusätzlich)?\n\n`
      + 'Abbrechen = ohne Videos. Die Miez-Momente sind immer dabei.');
  }

  ladenAn('Sicherung wird gepackt …');
  try {
    const paket = await sicherungPacken({
      katzen: zustand.katzen,
      sichtungen: zustand.sichtungen,
      mitVideos,
      einstellungen: {
        zuhause: zustand.zuhause,
        abzeichen: zustand.abzeichen,
        kinoGesehen: zustand.kinoGesehen,
        ansicht: zustand.ansicht,
      },
      beiFortschritt: text => { $('#lader-text').textContent = text; },
    });

    const link = $('#sicherung-abladen');
    const url = URL.createObjectURL(paket);
    link.href = url;
    link.download = dateiName();
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);

    const jetzt = new Date().toISOString();
    zustand.sicherungAm = jetzt;
    await einstellungen.setzen('sicherungAm', jetzt);

    ladenAus();
    michelleZeichnen();
    sicherungHinweis(
      `${groesseText(paket.size)} gepackt${mitVideos ? '' : ' (ohne Videos)'}. `
      + 'Leg die Datei am besten in iCloud oder in „Dateien".', true);
    blackySagt('Gesichert. Jetzt kann nichts verloren gehen.');
  } catch (fehler) {
    ladenAus();
    sicherungHinweis(fehler.message || 'Das Packen hat nicht geklappt.', true);
  }
}

async function sicherungEinlesen(datei) {
  ladenAn('Sicherung wird gelesen …');
  let inhalt;
  try {
    inhalt = await sicherungLesen(datei);
  } catch (fehler) {
    ladenAus();
    sicherungHinweis(fehler.message || 'Diese Datei konnte ich nicht lesen.', true);
    return;
  }
  ladenAus();

  const wann = inhalt.gesichertAm
    ? new Date(inhalt.gesichertAm).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
    : 'unbekanntem Datum';
  const frage = `Sicherung von ${wann}: ${inhalt.katzen.length} Katzen, `
    + `${inhalt.sichtungen.length} Bilder.\n\n`
    + `Damit wird dein jetziges Buch (${zustand.katzen.length} Katzen) ersetzt. Weitermachen?`;
  if (!confirm(frage)) return;

  ladenAn('Wird zurückgeholt …');
  const ging = await sicherSpeichern(async () => {
    await alleErsetzen(inhalt.katzen, inhalt.sichtungen);
    const e = inhalt.einstellungen || {};
    if (e.zuhause) await einstellungen.setzen('zuhause', e.zuhause);
    if (e.abzeichen) await einstellungen.setzen('abzeichen', e.abzeichen);
    if (e.kinoGesehen != null) await einstellungen.setzen('kinoGesehen', e.kinoGesehen);
    if (e.ansicht) await einstellungen.setzen('ansicht', e.ansicht);
  });
  if (!ging) return;

  zustand.katzen = await katzen.alle();
  zustand.sichtungen = await sichtungen.alle();
  zustand.zuhause = await einstellungen.holen('zuhause', zustand.zuhause);
  zustand.abzeichen = await einstellungen.holen('abzeichen', []);
  zustand.kinoGesehen = await einstellungen.holen('kinoGesehen', false);
  zustand.ansicht = await einstellungen.holen('ansicht', zustand.ansicht);

  ladenAus();
  zeichneRaster();
  michelleZeichnen();
  sicherungHinweis(`Alles zurück: ${zustand.katzen.length} Katzen.`, true);
  blackySagt('Da sind sie wieder!');
}

// ---------------------------------------------------------------------------
// Sticker aufkleben
// ---------------------------------------------------------------------------

let stickerArbeit = null;

function stickerOeffnen(sichtung) {
  if (!sichtung) return;
  const url = blobUrl(sichtung.fotoBlob || sichtung.miniaturBlob);
  if (!url) { blackySagt('Zu diesem Bild fehlt das Foto.'); return; }

  stickerArbeit = {
    sichtung,
    liste: (sichtung.sticker || []).map(s => ({ ...s })),
    gewaehlt: -1,
  };

  const foto = $('#sticker-foto');
  foto.src = url;
  foto.className = filterKlasse(sichtung);

  const auswahl = $('#sticker-auswahl');
  auswahl.innerHTML = '';
  for (const zeichen of STICKER) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'chip';
    knopf.textContent = zeichen;
    knopf.addEventListener('click', () => {
      stickerArbeit.liste.push({ zeichen, x: 0.5, y: 0.5, groesse: 18, drehung: 0 });
      stickerArbeit.gewaehlt = stickerArbeit.liste.length - 1;
      stickerBuehne();
    });
    auswahl.appendChild(knopf);
  }

  stickerBuehne();
  zeigen($('#sticker-blatt'), true);
}

function stickerBuehne() {
  const buehne = $('#sticker-buehne');
  buehne.querySelectorAll('.sticker').forEach(e => e.remove());

  stickerArbeit.liste.forEach((s, index) => {
    const teil = document.createElement('span');
    teil.className = 'sticker' + (index === stickerArbeit.gewaehlt ? ' sticker-gewaehlt' : '');
    teil.textContent = s.zeichen;
    teil.style.left = `${s.x * 100}%`;
    teil.style.top = `${s.y * 100}%`;
    teil.style.fontSize = `${s.groesse}cqw`;
    teil.style.transform = `translate(-50%, -50%) rotate(${s.drehung}deg)`;

    let zieht = false;
    teil.addEventListener('pointerdown', event => {
      event.stopPropagation();
      zieht = true;
      teil.setPointerCapture(event.pointerId);
      // Nur die Auswahl umschalten — würden wir hier neu aufbauen, verlöre der
      // Finger genau in diesem Moment das Element, das er gerade greift.
      stickerAuswaehlen(index);
    });
    teil.addEventListener('pointermove', event => {
      if (!zieht) return;
      const box = buehne.getBoundingClientRect();
      s.x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
      s.y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
      teil.style.left = `${s.x * 100}%`;
      teil.style.top = `${s.y * 100}%`;
    });
    teil.addEventListener('pointerup', () => { zieht = false; });

    buehne.appendChild(teil);
  });

  zeigen($('#sticker-werkzeuge'), stickerArbeit.gewaehlt >= 0);
}

// Auswahl wechseln, ohne die Sticker neu zu bauen.
function stickerAuswaehlen(index) {
  stickerArbeit.gewaehlt = index;
  const teile = $('#sticker-buehne').querySelectorAll('.sticker');
  teile.forEach((t, i) => t.classList.toggle('sticker-gewaehlt', i === index));
  zeigen($('#sticker-werkzeuge'), index >= 0);
}

function stickerWerkzeug(tun) {
  const s = stickerArbeit && stickerArbeit.liste[stickerArbeit.gewaehlt];
  if (!s) return;
  if (tun === 'groesser') s.groesse = Math.min(60, s.groesse + 5);
  if (tun === 'kleiner') s.groesse = Math.max(6, s.groesse - 5);
  if (tun === 'drehen') s.drehung = (s.drehung + 22.5) % 360;
  if (tun === 'weg') {
    stickerArbeit.liste.splice(stickerArbeit.gewaehlt, 1);
    stickerArbeit.gewaehlt = -1;
  }
  stickerBuehne();
}

async function stickerSpeichern() {
  if (!stickerArbeit) return;
  const { sichtung, liste } = stickerArbeit;
  sichtung.sticker = liste;
  if (!await sicherSpeichern(() => sichtungen.speichern(sichtung))) return;
  stickerArbeit = null;
  zeigen($('#sticker-blatt'), false);
  zeichneRaster();
  if (zustand.offenerSteckbrief) steckbriefOeffnen(zustand.offenerSteckbrief);
  blackySagt(liste.length ? 'Schick!' : 'Alles wieder blank.');
}

// ---------------------------------------------------------------------------
// Miau aufnehmen
// ---------------------------------------------------------------------------

const MIAU_MAXIMUM = 6000;
let laufendeAufnahme = null;

function miauStandZeichnen() {
  const entwurf = zustand.bearbeiteKatze;
  const hat = !!(entwurf && entwurf.miauAudio);
  zeigen($('#miau-anhoeren'), hat);
  zeigen($('#miau-weg'), hat);
  $('#miau-stand').textContent = laufendeAufnahme
    ? 'Ich höre zu … nochmal tippen zum Beenden.'
    : (hat ? 'Aufnahme vorhanden.' : 'Noch keine Aufnahme.');
  $('#miau-aufnehmen').textContent = laufendeAufnahme ? '⏹ Fertig' : '🎙 Miau aufnehmen';
  $('#miau-aufnehmen').classList.toggle('miau-laeuft', !!laufendeAufnahme);
}

async function miauAufnehmen() {
  if (laufendeAufnahme) {
    // Läuft der Rekorder gar nicht mehr, hat er sich schon selbst beendet —
    // dann nur aufräumen, sonst bliebe der Knopf für immer auf „Fertig".
    if (laufendeAufnahme.state === 'recording') laufendeAufnahme.stop();
    else { laufendeAufnahme = null; miauStandZeichnen(); }
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    blackySagt('Dieses Gerät kann nichts aufnehmen.');
    return;
  }
  try {
    const strom = await navigator.mediaDevices.getUserMedia({ audio: true });
    const typ = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : 'audio/webm';
    const rekorder = new MediaRecorder(strom, { mimeType: typ });
    const teile = [];

    rekorder.ondataavailable = e => { if (e.data.size) teile.push(e.data); };
    rekorder.onstop = () => {
      strom.getTracks().forEach(t => t.stop());
      if (laufendeAufnahme === rekorder) laufendeAufnahme = null;
      if (zustand.bearbeiteKatze && teile.length) {
        zustand.bearbeiteKatze.miauAudio = new Blob(teile, { type: typ });
      }
      miauStandZeichnen();
    };

    // Erst merken, dann starten: Endet die Aufnahme sofort, muss das onstop
    // den Rekorder schon kennen, sonst hängt der Zustand fest.
    laufendeAufnahme = rekorder;
    rekorder.start();
    miauStandZeichnen();
    setTimeout(() => { if (laufendeAufnahme === rekorder) rekorder.stop(); }, MIAU_MAXIMUM);
  } catch {
    blackySagt('Ohne Mikrofon-Erlaubnis geht das nicht.');
  }
}

function miauAbspielen(blob) {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const ton = new Audio(url);
  ton.addEventListener('ended', () => URL.revokeObjectURL(url), { once: true });
  ton.play().catch(() => URL.revokeObjectURL(url));
}

// ---------------------------------------------------------------------------
// Abzeichen
// ---------------------------------------------------------------------------

function welt() {
  return {
    katzen: zustand.katzen,
    sichtungen: zustand.sichtungen,
    fellfarben: FELLFARBEN,
    kinoGesehen: zustand.kinoGesehen,
    entfernung: id => entfernungVonZuhause(id),
    status: id => status(id),
    anzahlSichtungen: id => sichtungenVon(id).length,
  };
}

async function abzeichenPruefen() {
  const jetzt = verdiente(welt());
  const neue = jetzt.filter(id => !zustand.abzeichen.includes(id));
  if (neue.length === 0) return;

  // Dazulegen, nicht ersetzen. Ein Abzeichen ist verdient, nicht geliehen:
  // Löscht Michelle später eine Katze, soll „Fünf Freundinnen" nicht wieder
  // verschwinden. Sonst hätte sie beim nächsten neuen Abzeichen zwei bekommen
  // und eines verloren.
  zustand.abzeichen = [...zustand.abzeichen, ...neue];
  await einstellungen.setzen('abzeichen', zustand.abzeichen);
  vitrineZeichnen();
  jubelZeigen(neue);
}

// Mehrere auf einmal? Dann nacheinander, sonst geht der Moment unter.
function jubelZeigen(ids) {
  const abzeichen = abzeichenNach(ids[0]);
  if (!abzeichen) return;
  $('#jubel-emoji').textContent = abzeichen.emoji;
  $('#jubel-titel').textContent = abzeichen.titel;
  zeigen($('#jubel'), true);
  konfetti();

  $('#jubel-zu').onclick = () => {
    zeigen($('#jubel'), false);
    if (ids.length > 1) setTimeout(() => jubelZeigen(ids.slice(1)), 400);
  };
}

function vitrineZeichnen() {
  const vitrine = $('#vitrine');
  vitrine.innerHTML = '';
  for (const a of ABZEICHEN) {
    const hat = zustand.abzeichen.includes(a.id);
    const feld = document.createElement('div');
    feld.className = `abzeichen ${hat ? 'abzeichen-verdient' : 'abzeichen-offen'}`;
    feld.title = hat ? a.titel : a.offen;
    feld.innerHTML = `<div class="abzeichen-emoji">${a.emoji}</div>
      <div class="abzeichen-titel">${escapeHtml(hat ? a.titel : a.offen)}</div>`;
    vitrine.appendChild(feld);
  }
  const zahl = zustand.abzeichen.length;
  $('#abzeichen-zahl').textContent = zahl === 0
    ? 'noch keine'
    : `${zahl} von ${ABZEICHEN.length} gesammelt`;
}

// ---------------------------------------------------------------------------
// Monats-Rückblick und Katzenkino
// ---------------------------------------------------------------------------

function sichtungenDiesenMonat() {
  const jetzt = new Date();
  return zustand.sichtungen
    .filter(s => {
      const d = new Date(s.aufgenommenAm);
      return d.getMonth() === jetzt.getMonth() && d.getFullYear() === jetzt.getFullYear();
    })
    .sort((a, b) => new Date(a.aufgenommenAm) - new Date(b.aufgenommenAm));
}

function namenZu(sichtung) {
  const katze = zustand.katzen.find(k => k.id === sichtung.katzeId);
  return katze ? anzeigeName(katze) : '';
}

async function rueckblickErzeugen() {
  const liste = sichtungenDiesenMonat().slice(-9);
  if (liste.length === 0) { blackySagt('Diesen Monat war noch nichts los.'); return; }

  ladenAn('Rückblick wird gebastelt …');
  const KANTE = 960;
  const KOPF = 120;
  const spalten = liste.length <= 1 ? 1 : (liste.length <= 4 ? 2 : 3);
  const zeilen = Math.ceil(liste.length / spalten);
  const feld = Math.floor(KANTE / spalten);

  const leinwand = document.createElement('canvas');
  leinwand.width = KANTE;
  leinwand.height = KOPF + feld * zeilen;
  const g = leinwand.getContext('2d');

  g.fillStyle = '#FFF8F2';
  g.fillRect(0, 0, leinwand.width, leinwand.height);

  const monat = new Date().toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  g.fillStyle = '#2B2130';
  g.textAlign = 'center';
  g.font = 'bold 46px ui-rounded, system-ui, sans-serif';
  g.fillText('Michelles Katzen-Monat', KANTE / 2, 58);
  g.fillStyle = '#FF6B9D';
  g.font = 'bold 30px ui-rounded, system-ui, sans-serif';
  g.fillText(monat, KANTE / 2, 98);

  for (let i = 0; i < liste.length; i++) {
    const x = (i % spalten) * feld;
    const y = KOPF + Math.floor(i / spalten) * feld;
    try {
      const bild = await bildLaden(liste[i].miniaturBlob || liste[i].fotoBlob);
      const kante = Math.min(bild.naturalWidth, bild.naturalHeight);
      g.drawImage(bild,
        (bild.naturalWidth - kante) / 2, (bild.naturalHeight - kante) / 2, kante, kante,
        x + 6, y + 6, feld - 12, feld - 12);
    } catch {
      g.fillStyle = '#F0E4DA';
      g.fillRect(x + 6, y + 6, feld - 12, feld - 12);
    }

    const name = namenZu(liste[i]);
    if (name) {
      const balken = 46;
      g.fillStyle = 'rgba(20, 12, 24, .62)';
      g.fillRect(x + 6, y + feld - 6 - balken, feld - 12, balken);
      g.fillStyle = '#FFF8F2';
      g.font = 'bold 26px ui-rounded, system-ui, sans-serif';
      g.fillText(name, x + feld / 2, y + feld - 20);
    }
  }

  const blob = await new Promise(f => leinwand.toBlob(f, 'image/jpeg', 0.88));
  const url = blobUrl(blob);
  $('#rueckblick-bild').src = url;
  $('#rueckblick-sichern').href = url;
  $('#rueckblick-titel').textContent = `Dein Katzen-Monat · ${monat}`;
  ladenAus();
  zeigen($('#rueckblick'), true);
}

let kinoAbspieler = null;
let kinoTimer = null;

async function kinoStarten() {
  const filme = sichtungenDiesenMonat().filter(s => s.miezFrames && s.miezFrames.length > 1);
  if (filme.length === 0) {
    blackySagt('Noch kein Miez-Moment für das Kino da.');
    return;
  }

  zeigen($('#kino'), true);
  let stelle = 0;

  const naechster = () => {
    if (kinoAbspieler) { kinoAbspieler.wegraeumen(); kinoAbspieler = null; }
    if (stelle >= filme.length) { kinoBeenden(); return; }
    const film = filme[stelle++];
    $('#kino-name').textContent = namenZu(film);
    kinoAbspieler = momentAbspieler($('#kino-bild'), film.miezFrames);
    kinoAbspieler.start();
    kinoTimer = setTimeout(naechster, 3200);
  };
  naechster();

  zustand.kinoGesehen = true;
  await einstellungen.setzen('kinoGesehen', true);
  abzeichenPruefen();
}

function kinoBeenden() {
  clearTimeout(kinoTimer);
  if (kinoAbspieler) { kinoAbspieler.wegraeumen(); kinoAbspieler = null; }
  // Der Abspieler gibt seine Adressen frei; ohne dieses Aufräumen zeigte das
  // Bild beim nächsten Öffnen kurz ein kaputtes Symbol.
  $('#kino-bild').removeAttribute('src');
  $('#kino-name').textContent = '';
  zeigen($('#kino'), false);
}

let schauUrl = null;

function videoSchauOeffnen(sichtung) {
  if (!sichtung || !sichtung.videoBlob) return;
  if (schauUrl) URL.revokeObjectURL(schauUrl);
  schauUrl = URL.createObjectURL(sichtung.videoBlob);
  const spieler = $('#video-spieler');
  spieler.src = schauUrl;
  zeigen($('#video-schau'), true);
  spieler.play().catch(() => { /* iOS braucht manchmal einen zweiten Tipp */ });
}

function videoSchauSchliessen() {
  const spieler = $('#video-spieler');
  spieler.pause();
  spieler.removeAttribute('src');
  spieler.load();
  if (schauUrl) { URL.revokeObjectURL(schauUrl); schauUrl = null; }
  zeigen($('#video-schau'), false);
}

// Platz-Ampel: wie viele Originalvideos liegen im Speicher?
function videoStand() {
  const mitVideo = zustand.sichtungen.filter(s => s.videoBlob);
  const bytes = mitVideo.reduce((summe, s) => summe + (s.videoBlob.size || 0), 0);
  return { anzahl: mitVideo.length, bytes, liste: mitVideo };
}

function ampelZeichnen() {
  const stand = videoStand();
  zeigen($('#karte-videos'), stand.anzahl > 0);
  if (stand.anzahl === 0) return;

  const anteil = Math.min(1, stand.anzahl / VIDEO_PLAETZE);
  $('#video-zaehler').textContent =
    `${stand.anzahl} von ${VIDEO_PLAETZE} Plätzen · ${groesseText(stand.bytes)}`;

  const fuellung = $('#ampel-fuellung');
  fuellung.style.width = `${anteil * 100}%`;
  fuellung.classList.toggle('ampel-mittel', anteil >= 0.6 && anteil < 0.85);
  fuellung.classList.toggle('ampel-voll', anteil >= 0.85);

  $('#video-hinweis').textContent = anteil >= 0.85
    ? 'Es wird eng. Wenn du die Originalvideos löschst, bleiben die Miez-Momente trotzdem im Buch.'
    : 'Die Miez-Momente sind winzig. Nur die Originalvideos brauchen viel Platz.';
}

async function videosAufraeumen() {
  const stand = videoStand();
  if (stand.anzahl === 0) return;
  if (!confirm(`${stand.anzahl} Originalvideo${stand.anzahl === 1 ? '' : 's'} löschen? `
    + 'Die Miez-Momente bleiben, das Buch bewegt sich weiter.')) return;

  for (const sichtung of stand.liste) {
    sichtung.videoBlob = null;
    await sichtungen.speichern(sichtung);
  }
  ampelZeichnen();
  michelleZeichnen();
  if (zustand.offenerSteckbrief) steckbriefOeffnen(zustand.offenerSteckbrief);
  blackySagt('Aufgeräumt. Die Bewegung bleibt.');
}

// ---------------------------------------------------------------------------
// Hell oder dunkel — Michelle entscheidet, nicht das iPhone
// ---------------------------------------------------------------------------

// Setzt data-theme auf <html> (steuert alle Farben über CSS-Variablen, siehe
// styles.css) und passt die Statusleisten-Farbe an, damit sie zum Rest passt.
function designAnwenden(modus) {
  document.documentElement.dataset.theme = modus === 'dunkel' ? 'dark' : '';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', modus === 'dunkel' ? '#16121A' : '#FFF8F2');
}

async function designWaehlen(modus) {
  zustand.design = modus;
  designAnwenden(modus);
  await einstellungen.setzen('design', modus);
}

function designWahlZeichnen() {
  const behaelter = $('#design-wahl');
  behaelter.innerHTML = '';
  for (const eintrag of DESIGN) {
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'ausweis-feld' + (eintrag.id === zustand.design ? ' ausweis-gewaehlt' : '');
    knopf.innerHTML = `<span class="ausweis-zeichen">${eintrag.zeichen}</span>
      <span class="ausweis-wort">${eintrag.wort}</span>`;
    knopf.addEventListener('click', () => { designWaehlen(eintrag.id); designWahlZeichnen(); });
    behaelter.appendChild(knopf);
  }
}

// ---------------------------------------------------------------------------
// Eigenes Hintergrundbild — bleibt auf dem Gerät
// ---------------------------------------------------------------------------
//
// Bewusst nicht als Datei in der App: Der app-Ordner wird in ein öffentliches
// Repo geschoben, ein Foto darin wäre für jeden im Netz abrufbar. So gewählt
// liegt es in IndexedDB neben ihren Katzen und verlässt das Gerät nie. Es gehört
// deshalb auch nicht in die Sicherung — das ist Zierde, nicht Sammlung.

let hintergrundUrl = null;

function hintergrundAnwenden(blob) {
  if (hintergrundUrl) { URL.revokeObjectURL(hintergrundUrl); hintergrundUrl = null; }
  const vorschau = $('#hintergrund-vorschau');

  if (!blob) {
    document.body.style.removeProperty('--hintergrund');
    document.body.classList.remove('mit-hintergrund');
    $('#hintergrund-stand').textContent = 'noch keins gewählt';
    zeigen($('#hintergrund-weg'), false);
    zeigen(vorschau, false);
    return;
  }

  hintergrundUrl = URL.createObjectURL(blob);
  document.body.style.setProperty('--hintergrund', `url("${hintergrundUrl}")`);
  document.body.classList.add('mit-hintergrund');
  $('#hintergrund-stand').textContent = `gewählt · ${groesseText(blob.size)}`;
  $('#hintergrund-bild').src = hintergrundUrl;
  zeigen($('#hintergrund-weg'), true);
  zeigen(vorschau, true);
}

async function hintergrundSetzen(datei) {
  ladenAn('Bild wird eingerichtet …');
  try {
    const klein = await bildVerkleinern(datei, 1200, 0.8);
    if (!await sicherSpeichern(() => einstellungen.setzen('hintergrundBild', klein))) return;
    hintergrundAnwenden(klein);
    ladenAus();
    blackySagt('Schönes Bild!');
  } catch (fehler) {
    ladenAus();
    blackySagt(fehler.message || 'Dieses Bild mochte ich nicht.');
  }
}

async function hintergrundEntfernen() {
  await einstellungen.setzen('hintergrundBild', null);
  hintergrundAnwenden(null);
}

// ---------------------------------------------------------------------------
// Bereich „Michelle"
// ---------------------------------------------------------------------------

// Sanfte Erinnerung, ohne Druck: kein Modal, kein roter Punkt, höchstens ein
// Satz. iOS wirft den Speicher einer App weg, die wochenlang nicht geöffnet
// wird — die Sicherungsdatei ist dagegen das einzige echte Netz.
let erinnerungGezeigt = false;

function sicherungsErinnerung() {
  const anzahl = zustand.katzen.length;
  if (anzahl === 0) return '';
  if (!zustand.sicherungAm) {
    return anzahl >= 5
      ? 'Du hast schon einiges gesammelt — mach mal eine Sicherung, dann kann nichts verloren gehen.'
      : '';
  }
  const tage = tageSeit(zustand.sicherungAm);
  return tage > 30
    ? `Die letzte Sicherung ist ${tage} Tage her. Vielleicht mal wieder eine?`
    : '';
}

async function michelleZeichnen() {
  designWahlZeichnen();
  const anzahl = zustand.katzen.length;
  const sichtungsZahl = zustand.sichtungen.length;
  $('#michelle-sammlung').textContent = anzahl === 0
    ? 'noch leer'
    : `${anzahl} ${anzahl === 1 ? 'Katze' : 'Katzen'} · ${sichtungsZahl} ${sichtungsZahl === 1 ? 'Foto' : 'Fotos'}`;

  $('#einst-zuhause').textContent = zustand.zuhause
    ? `${zustand.zuhause.lat.toFixed(4)}, ${zustand.zuhause.lon.toFixed(4)}`
    : 'noch nicht festgelegt';
  // „Neu festlegen" liest sich schief, wenn noch gar nichts festgelegt ist.
  $('#einst-zuhause-neu').textContent = zustand.zuhause
    ? 'Neu festlegen'
    : 'Jetzt festlegen';

  const belegung = await speicherBelegung();
  const grund = belegung ? `${groesseText(belegung.belegt)} belegt` : 'unbekannt';
  $('#einst-speicher').textContent = zustand.speicherGeschuetzt === true
    ? `${grund} · dauerhaft geschützt`
    : (zustand.speicherGeschuetzt === false
      ? `${grund} · nicht garantiert, mach ab und zu eine Sicherung`
      : grund);

  ampelZeichnen();
  vitrineZeichnen();

  $('#sicherung-stand').textContent = zustand.sicherungAm
    ? `zuletzt am ${new Date(zustand.sicherungAm).toLocaleDateString('de-DE',
      { day: 'numeric', month: 'long', year: 'numeric' })}`
    : 'noch keine gemacht';

  const erinnerung = sicherungsErinnerung();
  if (erinnerung) {
    sicherungHinweis(erinnerung, true);
    // Blacky sagt es höchstens einmal pro Sitzung — mehr wäre Nörgeln.
    if (!erinnerungGezeigt) { erinnerungGezeigt = true; blackySagt(erinnerung); }
  }

  // Auf dem iPhone verrät navigator.standalone, ob die App schon auf dem
  // Homescreen liegt. Nur dann ist der Hinweis überflüssig.
  const schonInstalliert = window.navigator.standalone === true
    || window.matchMedia('(display-mode: standalone)').matches;
  zeigen($('#karte-installieren'), !schonInstalliert);

  const monat = sichtungenDiesenMonat();
  const filme = monat.filter(s => s.miezFrames && s.miezFrames.length > 1).length;
  $('#rueckblick-stand').textContent = monat.length === 0
    ? 'noch nichts gesammelt'
    : `${monat.length} ${monat.length === 1 ? 'Bild' : 'Bilder'} diesen Monat`
      + (filme ? ` · ${filme} für das Kino` : '');
}

async function zuhauseFestlegen() {
  const hinweis = $('#zuhause-hinweis');
  zeigen(hinweis, false);
  ladenAn('Standort wird gesucht …');
  try {
    const ort = await standortHolen();
    zustand.zuhause = { lat: ort.lat, lon: ort.lon };
    await einstellungen.setzen('zuhause', zustand.zuhause);
    ladenAus();
    return true;
  } catch (fehler) {
    ladenAus();
    hinweis.textContent = fehler.message;
    zeigen(hinweis, true);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Bereichswechsel
// ---------------------------------------------------------------------------

function bereichZeigen(name) {
  zustand.bereich = name;
  for (const knopf of document.querySelectorAll('.leiste-knopf')) {
    knopf.classList.toggle('leiste-aktiv', knopf.dataset.bereich === name);
  }
  zeigen($('#bereich-buch'), name === 'buch');
  zeigen($('#bereich-karte'), name === 'karte');
  zeigen($('#bereich-michelle'), name === 'michelle');
  zeigen($('#knopf-plus'), name === 'buch');

  if (name === 'karte') zeichneUebersichtsKarte();
  if (name === 'michelle') michelleZeichnen();
}

// ---------------------------------------------------------------------------
// Verdrahtung
// ---------------------------------------------------------------------------

function dateiWaehlen(katzeId = null) {
  const eingabe = $('#datei-eingabe');
  eingabe.dataset.katzeId = katzeId || '';
  eingabe.value = '';
  eingabe.click();
}

function verdrahten() {
  $('#willkommen-los').addEventListener('click', () => {
    // Erst umschalten, dann merken — die Anzeige soll nicht auf die Platte warten.
    zeigen($('#willkommen'), false);
    zeigen($('#zuhause-einrichten'), true);
    einstellungen.setzen('begruesst', true);
  });

  $('#zuhause-standort').addEventListener('click', async () => {
    if (await zuhauseFestlegen()) {
      zeigen($('#zuhause-einrichten'), false);
      zeigen($('#haupt'), true);
      blackySagt('Zuhause gemerkt. Auf geht\'s!');
    }
  });

  $('#zuhause-spaeter').addEventListener('click', () => {
    zeigen($('#zuhause-einrichten'), false);
    zeigen($('#haupt'), true);
    // Merken, sonst stünde diese Vollbild-Frage bei JEDEM Start wieder da.
    // Nachholen kann sie es jederzeit im Bereich „Michelle".
    einstellungen.setzen('zuhauseSpaeter', true);
  });

  $('#knopf-plus').addEventListener('click', () => dateiWaehlen(null));

  $('#datei-eingabe').addEventListener('change', event => {
    const datei = event.target.files && event.target.files[0];
    if (!datei) return;
    dateiVerarbeiten(datei, event.target.dataset.katzeId || null);
  });

  $('#moment-schieber').addEventListener('input', event => {
    momentVorschauSpaeter(Number(event.target.value) / 100);
  });
  $('#moment-fertig').addEventListener('click', momentSchneidenUndWeiter);
  $('#moment-abbrechen').addEventListener('click', momentWahlSchliessen);

  $('#video-zu').addEventListener('click', videoSchauSchliessen);

  $('#videos-aufraeumen').addEventListener('click', videosAufraeumen);

  $('#sticker-fertig').addEventListener('click', stickerSpeichern);
  $('#sticker-abbrechen').addEventListener('click', () => {
    stickerArbeit = null;
    zeigen($('#sticker-blatt'), false);
  });
  $('#sticker-werkzeuge').addEventListener('click', event => {
    const knopf = event.target.closest('[data-tun]');
    if (knopf) stickerWerkzeug(knopf.dataset.tun);
  });
  $('#sticker-buehne').addEventListener('pointerdown', event => {
    // Daneben getippt: Auswahl aufheben.
    if (event.target.closest('.sticker')) return;
    if (!stickerArbeit) return;
    stickerAuswaehlen(-1);
  });

  $('#sicherung-machen').addEventListener('click', sicherungMachen);
  $('#sicherung-laden').addEventListener('click', () => {
    const eingabe = $('#sicherung-eingabe');
    eingabe.value = '';
    eingabe.click();
  });
  $('#sicherung-eingabe').addEventListener('change', event => {
    const datei = event.target.files && event.target.files[0];
    if (datei) sicherungEinlesen(datei);
  });

  $('#hintergrund-waehlen').addEventListener('click', () => {
    const eingabe = $('#hintergrund-eingabe');
    eingabe.value = '';
    eingabe.click();
  });
  $('#hintergrund-eingabe').addEventListener('change', event => {
    const datei = event.target.files && event.target.files[0];
    if (datei) hintergrundSetzen(datei);
  });
  $('#hintergrund-weg').addEventListener('click', hintergrundEntfernen);

  $('#rueckblick-zeigen').addEventListener('click', rueckblickErzeugen);
  $('#rueckblick-zu').addEventListener('click', () => zeigen($('#rueckblick'), false));
  $('#kino-starten').addEventListener('click', kinoStarten);
  $('#kino-zu').addEventListener('click', kinoBeenden);

  $('#miau-aufnehmen').addEventListener('click', miauAufnehmen);
  $('#miau-anhoeren').addEventListener('click', () => {
    miauAbspielen(zustand.bearbeiteKatze && zustand.bearbeiteKatze.miauAudio);
  });
  $('#miau-weg').addEventListener('click', () => {
    if (zustand.bearbeiteKatze) zustand.bearbeiteKatze.miauAudio = null;
    miauStandZeichnen();
  });

  $('#anlegen-speichern').addEventListener('click', katzeAnlegen);
  $('#anlegen-abbrechen').addEventListener('click', () => {
    zustand.anlegen = null;
    zeigen($('#anlegen'), false);
  });
  $('#anlegen-ort-setzen').addEventListener('click', () => {
    const a = zustand.anlegen;
    ortWahlOeffnen('anlegen', a && a.lat != null ? { lat: a.lat, lon: a.lon } : null);
  });

  $('#ort-abbrechen').addEventListener('click', ortWahlSchliessen);
  $('#ort-uebernehmen').addEventListener('click', ortWahlUebernehmen);

  $('#bearbeiten-speichern').addEventListener('click', bearbeitenSpeichern);
  $('#bearbeiten-abbrechen').addEventListener('click', () => {
    zustand.bearbeiteKatze = null;
    zeigen($('#bearbeiten'), false);
  });

  $('#sortierung').addEventListener('click', event => {
    const pille = event.target.closest('.pille');
    if (!pille) return;
    zustand.sortierung = pille.dataset.sort;
    einstellungen.setzen('sortierung', zustand.sortierung);
    $('#sortierung').querySelectorAll('.pille').forEach(p => p.classList.remove('pille-aktiv'));
    pille.classList.add('pille-aktiv');
    zeichneRaster();
  });

  $('#knopf-ansicht').addEventListener('click', () => {
    zustand.ansicht = zustand.ansicht === 'buch' ? 'raster' : 'buch';
    einstellungen.setzen('ansicht', zustand.ansicht);
    zeichneRaster();
  });

  $('#leiste').addEventListener('click', event => {
    const knopf = event.target.closest('.leiste-knopf');
    if (knopf) bereichZeigen(knopf.dataset.bereich);
  });

  $('#knopf-karte-zentrieren').addEventListener('click', () => {
    if (!karten.uebersicht) return;
    karten.uebersicht.passeAn(karten.uebersicht.pins);
  });

  $('#einst-zuhause-neu').addEventListener('click', async () => {
    if (await zuhauseFestlegen()) {
      michelleZeichnen();
      zeichneRaster();
      blackySagt('Zuhause aktualisiert.');
    }
  });

  // Tippen auf den dunklen Rand schließt das Blatt.
  for (const id of ['#anlegen', '#steckbrief', '#bearbeiten', '#ort-setzen', '#moment-waehlen', '#sticker-blatt']) {
    $(id).addEventListener('click', event => {
      if (event.target !== event.currentTarget) return;
      if (id === '#steckbrief') { steckbriefSchliessen(); return; }
      if (id === '#ort-setzen') { ortWahlSchliessen(); return; }
      if (id === '#moment-waehlen') { momentWahlSchliessen(); return; }
      if (id === '#anlegen') zustand.anlegen = null;
      if (id === '#bearbeiten') zustand.bearbeiteKatze = null;
      if (id === '#sticker-blatt') stickerArbeit = null;
      zeigen($(id), false);
    });
  }
}

async function start() {
  verdrahten();
  // Antwort auswerten: Sagt Safari nein, soll Michelle das erfahren.
  speicherSichern().then(ja => {
    zustand.speicherGeschuetzt = ja;
    if (zustand.bereich === 'michelle') michelleZeichnen();
  });

  zustand.zuhause = await einstellungen.holen('zuhause', null);
  zustand.ansicht = await einstellungen.holen('ansicht', 'raster');
  zustand.sortierung = await einstellungen.holen('sortierung', 'entfernung');
  zustand.abzeichen = await einstellungen.holen('abzeichen', []);
  zustand.kinoGesehen = await einstellungen.holen('kinoGesehen', false);
  zustand.sicherungAm = await einstellungen.holen('sicherungAm', null);
  const begruesst = await einstellungen.holen('begruesst', false);
  const zuhauseSpaeter = await einstellungen.holen('zuhauseSpaeter', false);
  zustand.katzen = await katzen.alle();
  zustand.sichtungen = await sichtungen.alle();

  // Gemerkte Sortierung auch an den Pillen markieren, sonst leuchtet die falsche.
  for (const pille of document.querySelectorAll('#sortierung .pille')) {
    pille.classList.toggle('pille-aktiv', pille.dataset.sort === zustand.sortierung);
  }

  zustand.design = await einstellungen.holen('design', 'hell');
  designAnwenden(zustand.design);

  hintergrundAnwenden(await einstellungen.holen('hintergrundBild', null));

  bereichZeigen('buch');
  zeichneRaster();

  if (!begruesst) zeigen($('#willkommen'), true);
  else if (!zustand.zuhause && !zuhauseSpaeter) zeigen($('#zuhause-einrichten'), true);
  else zeigen($('#haupt'), true);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

start();
