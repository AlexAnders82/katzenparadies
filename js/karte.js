// Katzenparadies — eine kleine Landkarte, selbst gebaut.
//
// Warum nicht Leaflet: Die App soll aus einem Ordner heraus laufen, ohne
// Fremdbibliothek und ohne Bauwerkzeug — auch noch in fünf Jahren.
// Gebraucht werden nur vier Dinge: Kacheln zeigen, schieben, Pins setzen,
// auf Tippen reagieren. Das sind ein paar Zeilen Mathematik.

const KACHEL = 256;
const KACHEL_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

// --- Web-Mercator: Koordinaten <-> Bildpunkte -------------------------------

function weltGroesse(zoom) { return KACHEL * 2 ** zoom; }

function zuWelt(lat, lon, zoom) {
  const groesse = weltGroesse(zoom);
  const x = ((lon + 180) / 360) * groesse;
  const bogen = (lat * Math.PI) / 180;
  const y = (0.5 - Math.log(Math.tan(bogen) + 1 / Math.cos(bogen)) / (2 * Math.PI)) * groesse;
  return { x, y };
}

function zuKoordinate(x, y, zoom) {
  const groesse = weltGroesse(zoom);
  const lon = (x / groesse) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / groesse;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

// Wie viele Bildpunkte ist ein Meter an dieser Stelle groß?
function punkteProMeter(lat, zoom) {
  const meterProPunkt = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  return 1 / meterProPunkt;
}

export class MiniKarte {
  constructor(behaelter, { zentrum, zoom = 16 } = {}) {
    this.behaelter = behaelter;
    this.zentrum = zentrum || { lat: 51.163, lon: 10.448 };
    this.zoom = zoom;
    this.pins = [];
    this.ringe = null;
    this.beiTippRuf = null;
    this.kachelFehler = 0;

    behaelter.classList.add('karte');
    behaelter.innerHTML = `
      <div class="karte-kacheln"></div>
      <div class="karte-pins"></div>
      <div class="karte-ringe"></div>
      <div class="karte-bedienung">
        <button class="karte-knopf" data-zoom="1" aria-label="Näher">+</button>
        <button class="karte-knopf" data-zoom="-1" aria-label="Weiter weg">−</button>
      </div>
      <p class="karte-notiz">Karte: OpenStreetMap</p>`;

    this.ebeneKacheln = behaelter.querySelector('.karte-kacheln');
    this.ebenePins = behaelter.querySelector('.karte-pins');
    this.ebeneRinge = behaelter.querySelector('.karte-ringe');

    behaelter.querySelector('.karte-bedienung').addEventListener('click', event => {
      const knopf = event.target.closest('[data-zoom]');
      if (!knopf) return;
      this.zoom = Math.max(12, Math.min(19, this.zoom + Number(knopf.dataset.zoom)));
      this.zeichne();
    });

    this._schiebenEinrichten();
    requestAnimationFrame(() => this.zeichne());
    this._beobachter = new ResizeObserver(() => this.zeichne());
    this._beobachter.observe(behaelter);
  }

  // --- Schieben mit dem Finger ---------------------------------------------

  _schiebenEinrichten() {
    let start = null;
    let bewegt = 0;

    let gefangen = false;

    const runter = event => {
      if (event.target.closest('.karte-knopf')) return;
      start = { x: event.clientX, y: event.clientY, zentrum: { ...this.zentrum } };
      bewegt = 0;
      gefangen = false;
    };

    const zieh = event => {
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      bewegt = Math.max(bewegt, Math.abs(dx) + Math.abs(dy));

      // Den Finger erst einfangen, wenn wirklich geschoben wird. Sonst schluckt
      // die Karte jeden Tipp, und die Pins wären nicht mehr anklickbar.
      if (!gefangen && bewegt > 6) {
        try { this.behaelter.setPointerCapture(event.pointerId); } catch { /* egal */ }
        gefangen = true;
      }
      if (!gefangen) return;

      const welt = zuWelt(start.zentrum.lat, start.zentrum.lon, this.zoom);
      this.zentrum = zuKoordinate(welt.x - dx, welt.y - dy, this.zoom);
      this.zeichne();
    };

    const hoch = event => {
      if (!start) return;
      const warTipp = bewegt < 6 && !event.target.closest('.karte-pin');
      const box = this.behaelter.getBoundingClientRect();
      start = null;
      if (gefangen) {
        try { this.behaelter.releasePointerCapture(event.pointerId); } catch { /* egal */ }
        gefangen = false;
      }

      // Kurzes Tippen setzt einen Punkt — nur wenn jemand darauf wartet.
      if (warTipp && this.beiTippRuf) {
        const welt = zuWelt(this.zentrum.lat, this.zentrum.lon, this.zoom);
        const punkt = zuKoordinate(
          welt.x + (event.clientX - box.left - box.width / 2),
          welt.y + (event.clientY - box.top - box.height / 2),
          this.zoom,
        );
        this.beiTippRuf(punkt);
      }
    };

    this.behaelter.addEventListener('pointerdown', runter);
    this.behaelter.addEventListener('pointermove', zieh);
    this.behaelter.addEventListener('pointerup', hoch);
    this.behaelter.addEventListener('pointercancel', () => { start = null; });
  }

  // --- Zeichnen -------------------------------------------------------------

  zeichne() {
    const breite = this.behaelter.clientWidth;
    const hoehe = this.behaelter.clientHeight;
    if (!breite || !hoehe) return;

    const mitte = zuWelt(this.zentrum.lat, this.zentrum.lon, this.zoom);
    const ursprung = { x: mitte.x - breite / 2, y: mitte.y - hoehe / 2 };
    this._ursprung = ursprung;

    this._zeichneKacheln(ursprung, breite, hoehe);
    this._zeichneRinge(ursprung);
    this._zeichnePins(ursprung);
  }

  _zeichneKacheln(ursprung, breite, hoehe) {
    const maxKachel = 2 ** this.zoom;
    const vonX = Math.floor(ursprung.x / KACHEL);
    const bisX = Math.floor((ursprung.x + breite) / KACHEL);
    const vonY = Math.floor(ursprung.y / KACHEL);
    const bisY = Math.floor((ursprung.y + hoehe) / KACHEL);

    const gebraucht = new Set();
    for (let x = vonX; x <= bisX; x++) {
      for (let y = vonY; y <= bisY; y++) {
        if (y < 0 || y >= maxKachel) continue;
        const gerolltX = ((x % maxKachel) + maxKachel) % maxKachel;
        const schluessel = `${this.zoom}/${gerolltX}/${y}`;
        gebraucht.add(schluessel + '@' + x);

        let kachel = this.ebeneKacheln.querySelector(`[data-schluessel="${schluessel}@${x}"]`);
        if (!kachel) {
          kachel = document.createElement('img');
          kachel.className = 'karte-kachel';
          kachel.dataset.schluessel = schluessel + '@' + x;
          kachel.alt = '';
          kachel.decoding = 'async';
          kachel.src = KACHEL_URL(this.zoom, gerolltX, y);
          kachel.addEventListener('error', () => {
            kachel.classList.add('karte-kachel-fehlt');
            this._kachelFehlerMelden();
          });
          this.ebeneKacheln.appendChild(kachel);
        }
        kachel.style.transform =
          `translate(${x * KACHEL - ursprung.x}px, ${y * KACHEL - ursprung.y}px)`;
      }
    }

    for (const alt of [...this.ebeneKacheln.children]) {
      if (!gebraucht.has(alt.dataset.schluessel)) alt.remove();
    }
  }

  // Ohne Netz gibt es keine Kacheln. Dann sagen wir das, statt weiß zu bleiben.
  _kachelFehlerMelden() {
    this.kachelFehler++;
    if (this.kachelFehler >= 3) this.behaelter.classList.add('karte-ohne-netz');
  }

  _zeichneRinge(ursprung) {
    this.ebeneRinge.innerHTML = '';
    if (!this.ringe) return;
    const { zentrum, meter } = this.ringe;
    const welt = zuWelt(zentrum.lat, zentrum.lon, this.zoom);
    const proMeter = punkteProMeter(zentrum.lat, this.zoom);

    for (const m of meter) {
      const radius = m * proMeter;
      if (radius < 12 || radius > 4000) continue;
      const ring = document.createElement('div');
      ring.className = 'karte-ring';
      ring.style.width = ring.style.height = radius * 2 + 'px';
      ring.style.transform =
        `translate(${welt.x - ursprung.x - radius}px, ${welt.y - ursprung.y - radius}px)`;
      const beschriftung = document.createElement('span');
      beschriftung.textContent = m < 1000 ? `${m} m` : `${m / 1000} km`;
      ring.appendChild(beschriftung);
      this.ebeneRinge.appendChild(ring);
    }
  }

  _zeichnePins(ursprung) {
    this.ebenePins.innerHTML = '';
    for (const pin of this.pins) {
      const welt = zuWelt(pin.lat, pin.lon, this.zoom);
      const knopf = document.createElement(pin.beiKlick ? 'button' : 'div');
      knopf.className = 'karte-pin' + (pin.art ? ` karte-pin-${pin.art}` : '');
      knopf.style.transform = `translate(${welt.x - ursprung.x}px, ${welt.y - ursprung.y}px)`;
      if (pin.bildUrl) {
        const bild = document.createElement('img');
        bild.src = pin.bildUrl;
        bild.alt = pin.label || '';
        knopf.appendChild(bild);
      } else {
        knopf.textContent = pin.emoji || '📍';
      }
      if (pin.label) {
        const schild = document.createElement('span');
        schild.className = 'karte-pin-schild';
        schild.textContent = pin.label;
        knopf.appendChild(schild);
      }
      if (pin.beiKlick) {
        knopf.type = 'button';
        knopf.addEventListener('click', event => { event.stopPropagation(); pin.beiKlick(); });
      }
      this.ebenePins.appendChild(knopf);
    }
  }

  // --- Steuerung von außen --------------------------------------------------

  setzePins(pins) { this.pins = pins || []; this.zeichne(); }

  setzeRinge(zentrum, meter) { this.ringe = zentrum ? { zentrum, meter } : null; this.zeichne(); }

  beiTipp(rueckruf) { this.beiTippRuf = rueckruf; }

  gehZu(zentrum, zoom) {
    if (zentrum) this.zentrum = { ...zentrum };
    if (zoom) this.zoom = zoom;
    this.zeichne();
  }

  // Zoomt so, dass alle Punkte hineinpassen.
  passeAn(punkte) {
    const gueltig = (punkte || []).filter(p => p && p.lat != null);
    if (gueltig.length === 0) return;
    if (gueltig.length === 1) { this.gehZu(gueltig[0], 17); return; }

    const lats = gueltig.map(p => p.lat);
    const lons = gueltig.map(p => p.lon);
    const mitte = {
      lat: (Math.min(...lats) + Math.max(...lats)) / 2,
      lon: (Math.min(...lons) + Math.max(...lons)) / 2,
    };
    const breite = this.behaelter.clientWidth || 320;
    const hoehe = this.behaelter.clientHeight || 320;

    let zoom = 19;
    while (zoom > 11) {
      const ecken = gueltig.map(p => zuWelt(p.lat, p.lon, zoom));
      const spanneX = Math.max(...ecken.map(e => e.x)) - Math.min(...ecken.map(e => e.x));
      const spanneY = Math.max(...ecken.map(e => e.y)) - Math.min(...ecken.map(e => e.y));
      if (spanneX < breite * 0.75 && spanneY < hoehe * 0.75) break;
      zoom--;
    }
    this.gehZu(mitte, zoom);
  }

  zerstoere() {
    if (this._beobachter) this._beobachter.disconnect();
    this.behaelter.innerHTML = '';
    this.behaelter.classList.remove('karte', 'karte-ohne-netz');
  }
}
