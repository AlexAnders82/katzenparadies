// Katzenparadies — Abzeichen.
//
// Belohnung ohne Druck: Es gibt nichts zu verlieren, keine Serie, die reißt,
// keine Erinnerung, die nervt. Man bekommt nur etwas dazu.

export const ABZEICHEN = [
  {
    id: 'erste',
    emoji: '🐾',
    titel: 'Die Allererste',
    offen: 'Leg deine erste Katze an.',
    pruefung: w => w.katzen.length >= 1,
  },
  {
    id: 'fuenf',
    emoji: '🖐',
    titel: 'Fünf Freundinnen',
    offen: 'Finde fünf verschiedene Katzen.',
    pruefung: w => w.katzen.length >= 5,
  },
  {
    id: 'zehn',
    emoji: '🔟',
    titel: 'Zehn Katzen',
    offen: 'Finde zehn verschiedene Katzen.',
    pruefung: w => w.katzen.length >= 10,
  },
  {
    id: 'nachtkatze',
    emoji: '🌙',
    titel: 'Nachtkatze',
    offen: 'Fotografiere eine Katze nach 20 Uhr.',
    pruefung: w => w.sichtungen.some(s => new Date(s.aufgenommenAm).getHours() >= 20),
  },
  {
    id: 'weitwanderin',
    emoji: '🥾',
    titel: 'Weitwanderin',
    offen: 'Triff eine Katze mehr als 1 km von Zuhause.',
    pruefung: w => w.katzen.some(k => (w.entfernung(k.id) ?? 0) > 1000),
  },
  {
    id: 'stammgaeste',
    emoji: '🏡',
    titel: 'Stammgast-Sammlerin',
    offen: 'Sieh drei Katzen innerhalb einer Woche.',
    pruefung: w => w.katzen.filter(k => w.status(k.id) === 'Stammgast').length >= 3,
  },
  {
    id: 'farbenreich',
    emoji: '🎨',
    titel: 'Alle Fellfarben',
    offen: 'Finde von jeder Fellfarbe mindestens eine Katze.',
    pruefung: w => w.fellfarben.every(f => w.katzen.some(k => k.fellfarbe === f)),
  },
  {
    id: 'wiedersehen',
    emoji: '💞',
    titel: 'Beste Freundin',
    offen: 'Triff dieselbe Katze zehnmal.',
    pruefung: w => w.katzen.some(k => w.anzahlSichtungen(k.id) >= 10),
  },
  {
    id: 'miez',
    emoji: '🎬',
    titel: 'Erster Miez-Moment',
    offen: 'Mach aus einem Video einen Miez-Moment.',
    pruefung: w => w.sichtungen.some(s => s.miezFrames && s.miezFrames.length > 1),
  },
  {
    id: 'stimme',
    emoji: '🔊',
    titel: 'Ihre Stimme',
    offen: 'Nimm auf, wie eine Katze klingt.',
    pruefung: w => w.katzen.some(k => k.miauAudio),
  },
  {
    id: 'kino',
    emoji: '🍿',
    titel: 'Katzenkino',
    offen: 'Schau dir deinen Monatsfilm an.',
    pruefung: w => w.kinoGesehen,
  },
];

// Liefert die Kennungen aller Abzeichen, die gerade verdient sind.
export function verdiente(welt) {
  return ABZEICHEN.filter(a => {
    try { return !!a.pruefung(welt); } catch { return false; }
  }).map(a => a.id);
}

export function abzeichenNach(id) {
  return ABZEICHEN.find(a => a.id === id) || null;
}
