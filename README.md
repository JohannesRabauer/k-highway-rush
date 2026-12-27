# Highway Rush 🚗💨

Ein 3D-Auto-Runner-Spiel, entwickelt mit Three.js.

## 🎮 Spielen

▶️ [Auf GitHub Pages spielen](https://johannesrabauer.github.io/k-highway-rush/)

## 🕹️ Steuerung

| Aktion | PC | Handy |
|--------|----|-------|
| **Spur wechseln** | ← → oder A/D, Mausklick links/rechts | Wischen oder Tippen (links/rechts) |
| **Nitro** (wenn voll) | Leertaste, ↑ oder W | Blitz-Knopf oder nach oben wischen |
| **Pause** | ESC oder P | Pause-Knopf |
| **Ton an/aus** | M | Lautsprecher-Knopf |

## 🏎️ Features

- 9 Autos mit eigenem Fahrverhalten: 5 von Anfang an, 4 für gesammelte Münzen (Eiswagen, Monstertruck, Formel-Flitzer, Raumgleiter)
- 3 verschiedene Strecken (Stadt, Landschaft, Nacht)
- Münzen: Sie liegen nur dort, wo gerade kein Fahrzeug fährt, und zeigen so einen sicheren Weg
- Knapp ausweichen gibt Bonuspunkte, mehrmals hintereinander gibt eine Kombo
- Nitro: schneller fahren und doppelte Punkte
- Extras: Schild, Magnet, Zeitlupe
- Immer 3 kleine Aufgaben mit Münzen als Belohnung
- Prozeduraler Traffic (Autos, Taxis, Busse, LKWs, Traktoren, Motorräder), der immer eine Lücke lässt
- Dynamisch steigende Schwierigkeit
- Prozedural generierte Hintergrundmusik & Soundeffekte
- Beachtet „Bewegung reduzieren“ und senkt die Grafikqualität auf langsamen Geräten von selbst

## 🛠️ Technik

- Reines HTML5/CSS3/JavaScript – keine Build-Tools nötig
- Three.js r128 (liegt in `vendor/`)
- Alle Modelle, Texturen und Töne entstehen im Code
- Web Audio API für Musik & Sounds
- GitHub Actions → GitHub Pages Deployment

| Datei | Inhalt |
|-------|--------|
| `js/game.js` | Spielablauf, Kamera, Eingabe, Qualität |
| `js/camera.js` | Kameraposition je nach Bildschirmform |
| `js/cars.js`, `js/tracks.js`, `js/geo.js` | Fahrzeuge, Strecken, Geometrie-Werkzeuge |
| `js/traffic.js`, `js/pickups.js`, `js/effects.js` | Verkehr, Münzen und Extras, Effekte |
| `js/progress.js` | Spielstand: `hrHighScore` (Rekord), `hrProgress` (Münzen, Autos, Aufgaben, Ton) |
| `js/ui.js`, `js/main.js` | Anzeige und Menüs |

Tests: `npm test`

## 🚀 Lokal starten

```bash
# Einfach einen lokalen HTTP-Server starten:
python -m http.server 8080
# Dann http://localhost:8080 öffnen
```
