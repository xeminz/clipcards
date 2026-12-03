# ClipCards

Web-App (PWA), die aus YouTube-Videos mit Google Gemini eine Zusammenfassung, Lernkarten und ein Quiz erstellt. Reines HTML/CSS/JavaScript ohne Build-Schritt und ohne Abhängigkeiten, gehostet auf GitHub Pages: https://xeminz.github.io/clipcards/

## Sprache

Alle Texte für Nutzer (App, Website, Changelog, Commit-Nachrichten) auf Deutsch. Mit dem Nutzer Deutsch sprechen.

## Aufbau

- `index.html`: Website (Startseite)
- `app/index.html`, `app/app.js`: die App (Speicher im Browser per `localStorage`, Gemini-Aufrufe direkt aus dem Browser mit dem Key des Nutzers)
- `app/motion.css`, `app/motion.js`: Animationen der App
- `sw.js`: Service Worker. Jede App-Version hat einen eigenen Zwischenspeicher (`clipcards-app-<version>`) und wird erst aktiv, wenn der Nutzer auf „Jetzt aktualisieren“ klickt.
- `changelog.json`: Versionsliste, die App zeigt sie unter „Was ist neu?“
- `impressum/`, `datenschutz/`, `legal.css`, `404.html`, `sitemap.xml`
- `fonts/`: lokal eingebundene Schriften (keine Google Fonts)

## Versionen

Jede Änderung an App-Dateien (`app/*`, `fonts/*`, `icons/*`, Manifeste) braucht eine neue Version an **drei Stellen**: `VERSION` in `sw.js`, `APP_VERSION` in `app/app.js`, neuer Eintrag oben in `changelog.json`. Sonst sehen Nutzer kein Update. Ein Stop-Hook prüft das. Zum Veröffentlichen: `/release`.

## Git

- Jede fertige Änderung auf GitHub pushen (`main`).
- Commits ohne „Co-Authored-By: Claude“ und ohne Claude-Hinweis. Autor ist nur der Nutzer.
- Vor dem Arbeiten `git fetch` und neuere Commits übernehmen. Der Nutzer arbeitet auch in anderen Sitzungen.

## Gemeinsame Domain mit Stundo

Unter `xeminz.github.io/stundo/` liegt eine zweite App des Nutzers. Beide teilen sich `localStorage` und den Cache-Speicher des Browsers:
- Service Worker dürfen nur eigene Caches löschen (Präfix `clipcards-`).
- Stundo liest `clipcards.geminiKey` mit. Diesen Schlüsselnamen nicht ändern.
- `localStorage`-Schlüssel immer mit `clipcards.` beginnen.

## Testen

- Lokaler Server: `node dev-server.mjs`, dann http://localhost:5173/clipcards/ (bzw. der Port aus `.claude/launch.json`).
- Nach Änderungen an der Oberfläche prüfen: Desktop und Handy (375 px), hell und dunkel, kein horizontaler Überlauf, keine Konsolenfehler. Dafür gibt es den Subagenten `ui-checker`.
- Echte Gemini-Keys nie selbst in Formulare eintragen. Für Tests Beispieldaten per `localStorage` setzen und danach wieder löschen.

## Datenschutz

`.env` enthält den Gemini-Key und ist in `.gitignore`. Nie committen, nie ausgeben. Die E-Mail-Adresse des Nutzers steht nur im Impressum und in der Datenschutzerklärung, nicht zusätzlich auf anderen Seiten.
