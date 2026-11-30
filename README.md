# ClipCards

**YouTube-Video rein, Zusammenfassung und Lernkarten raus.**

👉 **Website:** https://xeminz.github.io/clipcards/
👉 **App direkt im Browser:** https://xeminz.github.io/clipcards/app/

ClipCards lässt Google Gemini ein YouTube-Video ansehen und macht daraus eine kurze Zusammenfassung und 5–10 Lernkarten, immer auf Deutsch. Alles läuft im Browser: Es gibt keine Anmeldung und keinen Server, und deine Karten bleiben auf deinem Gerät.

## Funktionen

- YouTube-Link einfügen (normale Links, `youtu.be`, Shorts)
- KI schaut sich das Video direkt an, Untertitel sind nicht nötig
- Zusammenfassung + 5–10 Lernkarten auf Deutsch, auch bei englischen Videos
- **Lernmodus:** Karte für Karte umdrehen, „Gewusst“ oder „Nochmal“ wählen, mit Fortschritt und Ergebnis
- **Schwierige Karten:** Nicht gewusste Karten werden markiert und lassen sich gezielt üben
- **Quiz:** Multiple-Choice-Fragen mit Erklärung zu jedem Video
- **Fächer:** Videos in farbige Ordner sortieren, ein ganzes Fach lernen oder abfragen
- **Karten bearbeiten:** Karten ändern, löschen oder eigene hinzufügen
- **Export für Anki und Quizlet** (Tab-getrennte Textdatei)
- Gespeicherte Videos durchsuchen (Titel, Zusammenfassung, Karten)
- Tastatur-Steuerung: Leertaste umdrehen, 1/2 bewerten, A–D im Quiz
- **Wiederholung nach Plan:** Karten kommen nach 1, 3, 7, 14 und 30 Tagen wieder („Heute fällig“)
- **Prüfungsmodus:** Prüfungsdatum pro Fach, mit Countdown, Lernstand und Tagesempfehlung
- **Sprung zur Videostelle:** Jede Karte verlinkt ungefähr zu der Stelle im Video, an der der Inhalt erklärt wird
- **Teilen per Link:** Video oder ganzes Fach als Link verschicken. Die Karten stecken komprimiert im Link, ganz ohne Server
- **Vorlesen** von Karten und Zusammenfassung (Tempo einstellbar)
- **Beispiel ohne Key:** sofort ausprobieren unter `app/?demo`
- **Einstellungen:** Tagesziel, Hell/Dunkel/Auto, Vorlesetempo, Sichern und Alles löschen
- **Quiz-Rückblick:** falsche Antworten mit Lösung am Ende
- **Rückgängig** beim Löschen von Videos und Karten
- Zahl der fälligen Karten am App-Symbol und im Tab-Titel
- **Übersicht** mit Lernserie, Tagesziel, Level und Schnellstart
- **Belohnungen:** XP sammeln und mit jedem Level neue Farben (Ozean, Wald, Lavendel, Himbeere) und Kartendesigns (Karopapier, Post-it, Schultafel) freischalten
- Sichern und Wiederherstellen als JSON-Datei
- Als App installierbar (PWA) auf Windows, Mac, Linux, Android und iPhone, startet auch offline

## Nutzung

1. [App öffnen](https://xeminz.github.io/clipcards/app/)
2. Beim ersten Start einen **kostenlosen** Gemini-API-Key eintragen ([hier erstellen](https://aistudio.google.com/apikey))
3. YouTube-Link einfügen und auf „Los“ klicken

Der Key wird nur im eigenen Browser gespeichert und geht ausschließlich an Google.

## Installieren

Auf der [Website](https://xeminz.github.io/clipcards/) auf **„App laden“** klicken. Alternativ:

- **Chrome / Edge (Windows, Mac, Linux, Android):** Installieren-Symbol in der Adressleiste
- **iPhone / iPad:** in Safari „Teilen“ → „Zum Home-Bildschirm“

## Aufbau

| Datei | Inhalt |
|---|---|
| `index.html` | Website mit Download-Bereich |
| `app/index.html`, `app/app.js` | Die App: Gemini-Aufruf, Speicher im Browser, Lernkarten |
| `manifest.webmanifest`, `sw.js`, `icons/` | Installierbare App (PWA) und Offline-Start |
| `dev-server.mjs` | Lokale Vorschau ohne Abhängigkeiten |

Reines HTML/CSS/JavaScript ohne Build-Schritt und ohne Abhängigkeiten. Gehostet über GitHub Pages.

## Updates veröffentlichen

Neue Versionen werden nie automatisch eingespielt. Die App zeigt „Update verfügbar“ mit „Was ist neu?“, und der Nutzer entscheidet.

Bei jeder Änderung an der App:
1. `VERSION` in `sw.js` erhöhen
2. `APP_VERSION` in `app/app.js` auf denselben Wert setzen
3. Oben in `changelog.json` einen Eintrag mit Version, Datum, Titel und Änderungen ergänzen

## Lokal ausprobieren

```bash
node dev-server.mjs
```

Danach http://localhost:5173/clipcards/ öffnen.

## Hinweise

- Das Video muss öffentlich sein.
- Das Gratis-Kontingent von Gemini ist pro Tag begrenzt. Sehr lange Videos (über ca. 30 Minuten) können es sprengen.
- Die Karten liegen im Browser-Speicher. Mit „Sichern“ kannst du sie als Datei exportieren und auf einem anderen Gerät wiederherstellen.
