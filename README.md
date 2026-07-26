# Katzenparadies

Ein privates Katzen-Fotobuch als Web-App. Gebaut für meine Tochter, die auf
ihren Spaziergängen die Katzen der Nachbarschaft fotografiert: Katze anlegen,
Fotos und Videos dazu, Standort automatisch, Übersicht sortiert nach Entfernung
von Zuhause.

Das Repository liegt öffentlich, weil GitHub Pages es so verlangt. Öffentlich
ist damit **nur der Programmcode** — keine Fotos, keine Orte, keine Sammlung.
Die entsteht erst auf dem Gerät und bleibt dort.

## Wie es läuft

Zum Homescreen hinzufügen (Safari → Teilen → „Zum Home-Bildschirm"), danach
startet es im Vollbild und funktioniert auch ohne Internet.

## Was drinsteckt

Reines HTML, CSS und JavaScript. **Keine Frameworks, keine Build-Kette, keine
Fremdbibliotheken** — der Ordner lässt sich mit jedem statischen Webserver
ausliefern und startet auch in fünf Jahren noch.

| Datei | Aufgabe |
|---|---|
| `js/db.js` | IndexedDB: Katzen, Sichtungen, Einstellungen |
| `js/media.js` | Fotos verkleinern (1600 px + Kachel), Drehungs-Flag anwenden |
| `js/geo.js` | eigener EXIF-Parser, Standort-Kette, Entfernung (Haversine) |
| `js/karte.js` | selbstgeschriebene Slippy-Map auf OpenStreetMap-Kacheln |
| `js/video.js` | „Miez-Momente": 36 Einzelbilder aus einem Video, in Schleife |
| `js/abzeichen.js` | Abzeichen und ihre Bedingungen |
| `js/sicherung.js` | ZIP-Schreiber und -Leser für die Sicherungsdatei |
| `js/app.js` | Bedienung und Ablauf |

## Daten und Netz

Alles liegt in IndexedDB auf dem Gerät; es gibt keinen Server, der etwas
annehmen könnte. Zwei Ausnahmen, damit man sie kennt: Für das Kartenbild und
den Straßennamen fragt die App bei OpenStreetMap nach. Dorthin geht nur ein
Punkt auf der Landkarte — nie ein Foto und nie, wer die Nutzerin ist. Ohne
Netz fragt die App gar nichts und zeigt die Punkte trotzdem.

Kein Konto, keine Anmeldung, keine Werbung, keine Käufe, kein Tracking, keine
Weitergabe nach außen.

## Sicherung

Die App schreibt ein echtes ZIP: `daten.json`, alle Medien einzeln in
`medien/` und eine `LIESMICH.txt`. Am Computer normal öffenbar — die Fotos
lassen sich also auch ohne diese App wieder herausholen.

## Nutzung durch andere

Das ist ein privates Familienprojekt und kein Produkt: kein Support, keine
Versprechen, keine Weiterentwicklung für fremde Zwecke. Wer sich davon etwas
abschauen will — gerne, dafür liegt es offen.
