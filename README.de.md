# Memora

[English](README.md) · [Deutsch](README.de.md) · [فارسی](README.fa.md)

![Version 5.1.0](https://img.shields.io/badge/version-5.1.0-blue)
![Memory 7 engine 7.0.0](https://img.shields.io/badge/engine-7.0.0-blue)
![Licence MIT](https://img.shields.io/badge/licence-MIT-green)

Memora ist eine Offline-First-Vokabel-App Englisch–Persisch für iranische
Englischlernende. Sie läuft als Web-App, die sich auf dem Telefon installieren
lässt, und funktioniert ohne Konto und ohne Netzwerk. Der Lernstand liegt im
Browser des jeweiligen Geräts.

Dahinter steht kein Server. Der gesamte Kurs, der Scheduler und der Fortschritt
sind Dateien und Code auf dem Gerät.

| Teil | Version | Was er leistet |
| --- | --- | --- |
| App | **5.1.0** | Die vier Bildschirme: Today, Learn, Practice, You |
| Memory 7 engine | **7.0.0** | Plant jede Karte mit FSRS-7 |
| Interaction Engine | **1.1.0** | Bewegung, Farbe und die Regeln für die Berührungsrückmeldung |

## Prüfung — 5.1.0

Elf Prüfungen laufen auf diesem Branch, und alle elf bestehen:

| Prüfung | Ergebnis |
| --- | --- |
| `tsc --noEmit` | 0 Fehler |
| `npm test` | 809 Unit-Tests |
| `npm run test:engine` | 163 Engine-Tests |
| `npm run test:surfaces` | 16 |
| `npm run test:fixtures` | 13 |
| `npm run check:design` | sauber |
| `npm run build:web` | Exit 0 |
| `npm run test:boot` | 37 |
| `stage-c-sweep` | 25 |
| `npm run test:e2e` | 346 |
| Cross-Browser, Chromium und WebKit | 658 (je 329, 0 fehlgeschlagen) |

Zwei Speicherwerte sind am ganzen ausgelieferten Wortschatz gemessen
(5.746 Wörter, 11.492 Ledger-Zeilen):

| Wert | Zahl |
| --- | --- |
| Bytes je Ledger-Zeile | 124,9 B |
| Bytes je Antwort | 114 B |
| freier Platz bei der 5-MiB-Untergrenze | 211.638 B |
| Antworten Reserve bei 80 pro Tag | 1.925 (24,1 Tage) |

Ein Budget ist offen: der Einstiegs-Bundle wiegt 534 KB gzip gegen 512 KB.
Das Budget wird nicht angehoben; der Abstand ist offene Arbeit.

## Was die App leistet

Today schlägt eine Aktion vor: bereite Wörter wiederholen, die nächste Lektion
fortsetzen, eine Sitzung fortsetzen oder üben. Learn enthält den Pfad A1–C1 und
ein Offline-Wörterbuch. Words to review führt die Warteschlange aus, einen Tipp
von Today entfernt. Practice bietet neun Modi ohne Bewertung. You enthält
Fortschritt, Statistik, Erfolge, gespeicherte und schwierige Wörter sowie die
Einstellungen.

Die Oberfläche folgt **Nocturne Focus**: eine Tintenfläche, ein blauer Akzent und
Flächen, die sich durch Ton statt durch Rahmen trennen. Die Bedienoberfläche ist
englisch; die Karten sind persisch und werden von rechts nach links gelesen.

## 4.5.0 — Stabilisierung

4.5.0 behebt die vier P0-Defekte des 5.0-UI-Audits. Nur Korrekturen: Logo,
Nocturne Focus, die vier Ziele, das Dock, die Speicherschlüssel, die v4-Wurzel,
der Scheduler und der Lehrplan sind genau wie in 4.4.4, und nichts migriert.

- **Das Verlassen nennt seine Folge.** Das X auf `/session` heißt **End
  practice** (der Lauf wird verworfen, das Blatt sagt: kein Ergebnis gespeichert),
  **Pause review** oder **Pause lesson** (die Arbeit bleibt, Today liest dann
  „Unfinished session · n von m"). Das Blatt nennt die Folge vor dem Tipp;
  **Keep going** führt zur selben Karte zurück.
- **Die Tastatur verdeckt die Aktion nicht mehr.** Bei Spelling und Cloze hebt
  der Shell den Bereich um das Tastaturband aus `visualViewport` an, solange ein
  Feld benutzt wird; Feld, **Check answer** und das Urteil liegen dann im
  sichtbaren Bereich.
- **Eine Wiederherstellung hinterlässt einen Beleg.** Settings lädt auf
  `/settings?restored=backup` neu, und die neu geladene Seite zeigt Wortzahl,
  Wiederholungszahl und das Datum des Backups. **Dismiss** entfernt Beleg und
  Marker. Eine fehlgeschlagene Wiederherstellung nennt den Grund und ändert
  nichts.
- **Today folgt der Textgröße.** Die Review-Zahl ist eine rem-Stufe mit
  `clamp()`-Obergrenze und wächst bei 200 % Text; bei 320 × 700 und 200 % steht
  der Eintrag **Words to review** auf dem ersten Bildschirm, frei vom Dock. Bei
  100 % bleibt die Seite unverändert.

## 4.4.4 — Stabilisierung

4.4.4 schließt den letzten offenen Defekt der Phase: **D-4.4, die ungebremste
Übernahme zwischen Tabs**. Nichts Sichtbares hat sich geändert — Logo, Nocturne
Focus, jede Farbe, jeder Schriftschnitt, jedes Icon, die vier Ziele, das Dock und
jedes Layout sind genau wie in 4.4.3 — und keine Engine, kein Scheduler, kein
Speicherschlüssel, kein Lehrplan und keine Sitzungsregel wurde angefasst.

- **Eine Änderung am Speicher führt jetzt zu genau einer Übernahme pro Tab.**
  Ein Commit meldet sich zweimal: ein `storage`-Event für das Schreiben der
  Wurzel und eine Kanalnachricht aus dem IndexedDB-Pfad. Ein Schub von
  Speicherungen kommt als Schub von beidem an, und jede Meldung las und lud
  vorher den ganzen Zustand neu. Gemessen an 4.4.3: **20 Events, 20 Lesevorgänge.**
  Jetzt sammelt das Abonnement einen Schub für 50 ms und liest einmal.
- **Der Lesevorgang prüft zuerst den Token.** Trägt die gespeicherte Wurzel die
  `revision`/`writerId`, die dieser Tab schon hat, endet das Lesen, bevor ein
  Chunk geladen wird. Eine bereits übernommene Wurzel wird nie erneut übernommen.
- **Ein laufender Lesevorgang nimmt den nächsten Schub als genau einen weiteren
  Lesevorgang mit**, damit keine Revision verloren geht.
- Der Speicherpfad aus 4.4.3 bleibt unverändert: eine Speicherung verwendet die
  Wurzel weiter, die sie gerade geschrieben hat.

## 4.4.3 — Stabilisierung

4.4.3 repariert die Pipeline und die Testumgebung. Nichts Sichtbares hat sich
geändert: Logo, Nocturne Focus, jede Farbe, jeder Schriftschnitt, jedes Icon, die
vier Ziele, das Dock und jedes Layout auf Desktop und Telefon sind genau wie in
4.4.2, und keine Engine, kein Scheduler, kein Speicherschlüssel, kein Lehrplan
und keine Sitzungsregel wurde angefasst.

- **Der CI-Flake bei `playwright install --with-deps` ist weg.** Lauf 48420057506
  scheiterte auf `ubuntu-26.04`, weil sechs Schriftpakete der
  Playwright-Abhängigkeitsliste dort nicht verfügbar sind. Jeder Playwright-Job
  läuft jetzt auf `ubuntu-24.04`, erneuert die apt-Listen, wiederholt nur den
  Installationsschritt und bindet den Browser-Cache an die feste
  Playwright-Version (1.64.1).
- **npm-Advisories: 6 moderate → 0.** Zwei `overrides` verschieben die Blätter
  statt eines brechenden Downgrades: minimatch 11.0.12 und css-what 8.1.0.
- **Die acht bekannten e2e-Fehler sind geschlossen, keiner durch einen
  übersprungenen oder abgeschwächten Test.** Fünf WebKit-Dock-Gesten-Specs
  steuerten Berührungen über ein reines Chromium-Protokoll; sie nutzen jetzt
  einen nativen Zeiger und laufen auf beiden Engines. Drei Specs prüfen reines
  Entwicklungsserver-Verhalten und laufen nur noch dort, mit allen Assertions.
- **D-4.2 ist behoben.** Eine Antwort parst die Wurzel, die sie gerade
  geschrieben hat, nicht mehr neu. D-4.3 war schon in Batch 7 behoben und misst
  erneut 1,8 ms.

## 4.4.2 — Mobile Visual Harmony

4.4.2 ist eine Feinschliff-Version für das Telefon: ein Audit aller mobilen
Bildschirme anhand von Screenshots und die sechzehn Fehler, die es gefunden hat.
Nichts wurde neu gestaltet. Logo, Nocturne Focus, das Phosphor-Duotone-Paket, die
vier Ziele, das schwebende Dock und jedes Desktop-Layout sind genau so, wie 4.4.1
sie hinterlassen hat. Keine Engine, kein Zeitplan, kein Speicherschlüssel, kein
Lehrplan und keine Sitzungsregel wurde geändert, und keine Abhängigkeit, Farbe,
kein Radius und kein Schrift-Token kam hinzu.

- Einstellungen verloren ihre letzte v3-Geometrie und die abgeschnittenen
  Beschriftungen der Übersicht.
- Auf „You“ teilen sich drei Zahlen eine Zeile, und die Prognose in „Statistics“
  liest 4 + 3.
- Die vier Antwortkacheln füllen die Spalte zwischen Aufgabe und Dock.
- Eine `h1` pro Bildschirm, geführt von der App-Leiste.
- Die doppelten Sätze auf Learn, Practice, Lesson, Word und Results sind weg.
- Ein 28px-Rhythmus zwischen den Abschnitten auf dem Telefon.

Das breite Layout wurde auf allen dreißig Routen bei 1280×900 gegen 4.4.1
verglichen: 0 % geändert in Chromium und WebKit. Das Entry-Bundle ist 2.008.675
Bytes gegen 2.005.520, und Start, erster Anstrich und Sitzungsschritt sind
innerhalb der Messstreuung unverändert. Audit, Grenzen und Zahlen stehen in
`docs/audit/mobile-visual-harmony.md`.

## 4.4.1 — Clear Path poliert

4.4.1 ist ein kleiner Durchgang auf 4.4.0, aus dem ersten Gebrauch. Nur Wortlaut
und Abstand: keine Engine, kein Speicher, keine Bewertung und kein Lernplan
geändert, und kein neues Farb-, Radius- oder Schrift-Token.

- Die Review-Karte hat beide Hilfszeilen verloren, unter der Karte und unter den
  Bewertungsknöpfen. Die vier Knöpfe behalten ihre Abstände und ihre Reihenfolge.
- In einer Tipp-Übung ist der Buchstaben-Hinweis halbfett, damit er als Hinweis
  liest und nicht als Teil der persischen Aufgabe.
- Quick Recall hat „Answer recorded.“ verloren und einen kleinen Timer neben dem
  Titel bekommen: die Zeit auf der aktuellen Karte, pro Karte neu gestartet.
- Die Einstellungen haben die Fußzeile zu Version und JSON-Backups verloren.
- Die vier Bewertungsknöpfe tragen je eine leise Tönung — Again rot, Hard
  bernstein, Good grün, Easy violett — in der Wäsche, die die Palette schon für
  Zustandsflächen nutzt. Beschriftung, Icon, Abstand und die 56-px-Kachel bleiben.

## 4.4.0 — Clear Path

4.4.0 ist eine Release für die Bedienbarkeit. Dieselbe App, dieselbe Identität:
Logo, Nocturne Focus, dunkle Palette, Akzent, Schrift, Liquid-Glass-Flächen und
die Phosphor-Duotone-Icons bleiben unverändert. Keine Engine, kein Inhalt, kein
Speicherschlüssel, kein Lernplan und keine Sitzungsregel wurde geändert.

- **Vier Orte statt fünf.** Today, Learn, Practice, You. Review war nie ein Ort:
  Die Empfehlung auf Today zeigte die Zahl und startete dieselbe Wiederholung.
  Der Tab ist weg, `/review` ist jetzt die Seite „Words to review“, einen Tipp
  von Today entfernt.
- **Eine Aktion pro Bildschirm.** Today ist die Aktion des Tages, dann das Ziel,
  dann eine leise Zeile. Der zweite Block „Continue your path“, die doppelte
  Zielzahl, die fällige Liste (die zu `/review` gehört) und das Suchfeld (das die
  Leiste öffnet) sind weg.
- **Ein Start-Knopf startet.** Die Lektionsknöpfe in Stufe und Einheit öffneten
  die Lektionsseite, die erneut „Start lesson“ fragte. Sie starten jetzt die
  Sitzung: drei Tipps zur heutigen Lektion wurden zwei, vier zu einer benannten
  Lektion wurden drei.
- **Einfachere Wörter.** Coverage, scope, introduced, scheduled by FSRS, weakness
  und lapses werden durch kurze, konkrete Wörter ersetzt. Die persischen
  Übersetzungen bleiben unberührt.

## 4.3.0 — Quiet Focus

4.3.0 ist eine Release für die Darstellung. Sie ändert, wie die Bildschirme
aussehen, nicht was die App tut: keine Engine, kein Inhalt, kein Speicherschlüssel
und kein Lernplan wurde geändert.

Marke, Palette, Schrift und die Liquid-Glass-Leiste bleiben. Was wegfällt, ist das
Beiwerk um das Lernen: **Home** ist eine Empfehlung mit einer Aktion statt eines
Armaturenbretts aus neun Flächen; **Review** nennt die Zahl einmal und lässt den
Rekord auf der Statistikseite; **Practice** verliert den Pfeil auf jeder
Moduskarte; **Learn** zeigt eine Stufe als eine Zeile mit einer Kennzahl;
**Profile** behält den persönlichen Fortschritt und überlässt die Analyse der
Statistik; eine Wortzeile trägt kein Statusabzeichen mehr in einer Liste, die
genau diesen Status zeigt; und die Sitzungskarte hat eine leise Statuszeile
statt drei Plaketten.

Alles, was bleiben musste, bleibt: 5.746 Karten, feste ids, FSRS-7, Offline-Start,
Startzeit, Tastaturbewertung, Rückgängig, Sitzungswiederherstellung, TTS, Lücken-
und Tippübungen und jedes Ziel.

## Die Engine Memory 7 (7.0.0)

Memory 7 ist der Teil, der entscheidet, wann ein Wort wieder erscheint. Die
Engine ist eigenständige Software neben der App, mit eigener Version, und die
einzige Stelle, die ein Fälligkeitsdatum schreibt.

**Geplant wird mit FSRS-7 über `ts-fsrs` 6.0.1.** FSRS ist ein freier
Spaced-Repetition-Scheduler: Er modelliert für jedes Element ein Gedächtnis und
sagt voraus, wann dieses Gedächtnis aufgefrischt werden muss. Memora nutzt die
siebte Generation dieses Modells, unverändert, aus der veröffentlichten
Bibliothek. Eine ältere Bibliothek, `ts-fsrs` 5.4.1, ist weiterhin unter einem
Alias installiert, und zwar für genau einen Zweck: Karten, deren gespeicherte
Antworten nicht wiedergegeben werden konnten, behalten ihren alten Datensatz,
werden als solche gekennzeichnet und nie in einen FSRS-7-Zustand überführt.

**Jede Karte trägt ihren eigenen Gedächtniszustand.** Eine Karte ist kein
Zähler. Sie speichert die Wort-ID, wann sie eingeführt wurde, wann sie zuletzt
bewertet wurde, wann sie fällig ist, ihre Wiederholungs- und Fehlzähler und den
Zustand des Modells selbst: Stabilität, Schwierigkeit, ob sie im Lernen, im
Wiederholen oder im Nachlernen ist, das geplante Intervall in Tagen und den
aktuellen Lernschritt. Der Datensatz ist bewusst schmaler als der Kartentyp der
Bibliothek, hält jeden Zeitstempel als exakten ISO-String und importiert die
Bibliothek nicht; damit können Speicher, Bildschirme und Tests ihn lesen, ohne
den Scheduler zu laden.

**Jede Wiederholungszeile hält die Modellversion fest.** Ein gespeichertes
Wiederholungsereignis trägt die Modellidentität, die es erzeugt hat: welche
Engine, welches Modell, welcher Bibliotheksstand, welche Prüfsumme der Gewichte
und welche Policy. Ein späteres Modell oder ein geänderter Parametersatz kann
eine bereits gelernte Karte deshalb nicht stillschweigend umschreiben; die
Historie sagt, was jede Entscheidung erzeugt hat, und das Journal ist der Beleg,
während Gedächtniszustand, Beherrschung und Statistik Ableitungen daraus sind.

**Der Scheduler ist deterministisch, und eine rückwärts springende Uhr kann
einer Karte nicht schaden.** Zwei Tests (`tests/memory-engin/clock-skew.test.ts`)
belegen den Fall: Wenn die Geräteuhr zurückläuft, zeigt die Engine die Karte
weiterhin als Vorschau an und bewertet sie, und sie rechnet mit dem Zeitpunkt der
letzten Wiederholung, nie davor; der letzte Wiederholungszeitpunkt im Datensatz
läuft also nie zurück, und keine Karte wird zurückgesetzt. Eine fällige Karte
bleibt bewertbar.

**Practice plant keine Karte neu.** Practice hält fest, dass ein Wort gesehen
wurde, ob die Antwort richtig war und welche Fehler aufgetreten sind. Practice
ruft den Scheduler nie auf und ändert weder Fälligkeitsdatum noch Stabilität noch
Zustand.

Die Policy ist ein fester Satz von Werten in `services/memory/policy.ts`:

| Parameter | Wert |
| --- | ---: |
| Angestrebte Behaltensrate | 90% |
| Maximales Intervall | 36,500 Tage |
| Lernschritte | 1m, 10m |
| Nachlernschritt | 10m |
| Abschlussintervall | 1 Tag |
| Kurzfristige Planung | an |
| Fuzz | an |
| Modell überschreibt die Schritte | aus |

Bewertungen sind **Again** (1), **Hard** (2), **Good** (3) und **Easy** (4). Eine
Bewertung wird erst angenommen, nachdem die Antwort aufgedeckt ist. Eine Antwort
in einer Lektion wird bei richtig auf Good und bei falsch auf Again abgebildet;
eine geplante Wiederholung übernimmt die Bewertung der lernenden Person.

Ein Wort erscheint nur dann als **beherrscht**, wenn es im Wiederholungszustand
ist, seine Stabilität mindestens 21 Tage beträgt und mindestens drei erfolgreiche
Wiederholungen vorliegen. Das ist ein Signal für das Erinnern, kein
CEFR-Zertifikat.

### Was stabil ist und was geplant ist

Stabil und durch Tests abgedeckt: der FSRS-7-Adapter mit seiner Policy, der
Umzug einer bestehenden Bibliothek auf FSRS-7 (alle Wörter oder keines,
wiedergegeben über den offiziellen Scheduler, Fälligkeitsdaten erhalten, mit
einem gespeicherten Weg zurück zum vorherigen Scheduler), der Modellstempel pro
Datensatz, das Wiederholungsjournal, die Begrenzung bei abweichender Uhr und die
Regel, dass Practice nie plant.

Geplant und **nicht begonnen**: die Phasen 11–16 im
[Memory-Plan](docs/memory/plan-phases-1-16.md) — der Planner sowie die
Schichten für Adaptation und Analyse und die längerfristige Arbeit an der
Behaltensrate. Nichts aus dieser Liste wird hier als funktionierend dargestellt,
und kein Teil von Memory 7 gilt als produktionsreif: Es gibt Tests und eine
Forschungsakte, aber keine Nutzerschaft.

Die zehn Test-Fixtures der Engine sind feste Zustände (neue lernende Person,
vollständiger Lehrplan, lange Historie, Quota-Fehler, Konflikt zwischen zwei Tabs
und weitere). Jede deklariert ihre Datensatzzahlen und einen SHA-256-Digest ihrer
gespeicherten Bytes; eine stille Änderung lässt damit einen Test scheitern, statt
später jemanden zu überraschen.

Weiterlesen: [Memory Engin 7.0](docs/memory/README.md),
[warum die Engine eine eigene Version hat](docs/memory/adr/0001-engine-versioning-independence.md),
[warum FSRS-7](docs/memory/adr/0002-fsrs-7-adoption.md),
[wie eine Bibliothek umzieht](docs/memory/adr/0003-replay-migration.md),
[die Learning Engine](docs/learning-engine.md).

## Die Adaptive Cache Engine (4.2.0)

Die Adaptive Cache Engine ist der Grund, warum die App schnell startet. Sie war
die Arbeit von 4.2.0, und sie hat geändert, wie die Inhalte ausgeliefert werden,
nicht was sie enthalten.

Der Wortschatz lag früher in der Hauptdatei von JavaScript, sodass jeder Start
erst alle 5,746 Karten auswertete, bevor gezeichnet werden konnte. Jetzt ist jede
CEFR-Stufe eine eigene Datei, die ein Boot-Schritt lädt, und das App-Bundle
enthält keinen Kartentext mehr.

| Messwert | 4.0.0 | 4.2.0 |
| --- | ---: | ---: |
| App-Bundle (entry chunk), gzip | 916,867 B | **543,671 B** |
| Karten im App-Bundle | 5,746 | **0** |
| Stufendateien, gzip | — | 48,733 · 52,433 · 53,255 · 104,163 · 115,083 B |
| Alles JavaScript, gzip | 961,782 B | 969,312 B |
| Auf dem Gerät gehaltene Karten | 100 | **100** |
| Warmer Start, Arbeit | — | **309 ms** |
| Lernstand nach dem Seed | 1,785,113 B | **1,785,113 B** |

Alles JavaScript zusammen ist 7.5 KB gzip schwerer als zuvor, weil fünf
Stufendateien jeweils ihre eigenen Wort-IDs nennen. Der entry chunk — die Datei,
die jeder Start zuerst auswerten muss — ist 373 KB gzip kleiner.

Das Gerät hält **höchstens 100 Karten** in einem lokalen Kartenspeicher: die
Karten, aus denen die offene Lektion unterrichtet. Das ist ein Arbeitssatz, keine
Kopie des Kurses.

**Zu den Startwerten, ohne Beschönigung.** 309 ms sind die Arbeit:
zwischengespeicherte Dateien lesen, sie auswerten, Wortschatz und Lehrplan
aufbauen, beide Speicher laden und echten Text auf die Route bringen. Danach hält
der Bildschirm 416 ms Paint-Grace und führt eine 449 ms lange Auflösung aus, bevor
er übergibt; die App ist damit nach 1,168–1,192 ms vollständig sichtbar. Dieses
Halten gehört zum Startdesign und bleibt absichtlich, damit ein spätes Reflow nicht
sichtbar wird; es ist keine Arbeit, und es wurde nicht verkürzt, um eine Zahl
besser aussehen zu lassen. Der Lernstand nach dem Seed ist byte-identisch zu
4.0.0; es ging also nichts verloren und nichts wurde umgebaut, um dorthin zu
kommen.

Der eine Teil der Trim-Arbeit, der **nicht** umgesetzt wurde: die Wort-Spans beim
Laden zu berechnen, statt sie auszuliefern. Das brächte den entry chunk auf etwa
517,000 B gzip, unter die Untergrenze von 540 KB, die das Größenbudget setzt, und
die Spans werden ohnehin in den Kartendateien ausgeliefert. Messung und
Entscheidung stehen in [Phase 10b — die Trim-Arbeit](docs/ace/10b-trim.md).

## Der Wortschatz

**5,746 Karten von CEFR A1 bis C1**, in 481 Lektionen innerhalb von 122 Units:

| Stufe | Karten | Lektionen | Units |
| --- | ---: | ---: | ---: |
| A1 | 929 | 78 | 20 |
| A2 | 884 | 74 | 19 |
| B1 | 856 | 72 | 18 |
| B2 | 1,536 | 128 | 32 |
| C1 | 1,541 | 129 | 33 |
| **Gesamt** | **5,746** | **481** | **122** |

Jede Karte enthält eine persische Glosse und **zwei englische Beispielsätze**.
Jedes Beispiel muss eine gültige Form seines Stichworts enthalten, mit einem
Großbuchstaben beginnen und mit einem Satzzeichen enden; eine Prüfung im Build
leitet jeden Wort-Span neu aus dem Satz ab, zu dem er gehört, und scheitert bei
Abweichung.

**Britische Schreibweise ist der Standard.** Die Regel ist der House Style der
Europäischen Kommission (*English Style Guide*, August 2025, §3): *-ise*, *-our*,
*-re*, *-yse*, doppeltes *l* in *travelling* und *cancelled*, *licence* als
Substantiv und *practise* als Verb, und so weiter. Die amerikanische Form wird
**als Variante am Eintrag vermerkt und nie angezeigt**, und eine Karte mischt die
beiden Formen nie: Eine Karte mit dem Stichwort *colour* hat keinen Satz, der
*color* sagt. Der Durchgang betraf 159 Karten und änderte 70 Stichwörter; siehe
[den Rechtschreib-Durchgang](docs/vocab/03-spelling.md).

**Die IDs ändern sich nie.** Eine Karten-ID wie `en-a1-0001` bleibt für immer bei
ihrer Karte: nie neu nummeriert, nie wiederverwendet, nie auf ein anderes
Stufenetikett verschoben. `data/englishVocab/freeze.test.ts` fixiert einen
ID-Fingerabdruck, die Zahlen pro Stufe, 481 Lektionen, 122 Units und einen
SHA-256-Hash der ausgelieferten Inhalte; eine Änderung an einer Karte lässt also
den Build scheitern. Das hält eine gespeicherte Karte, ihren Gedächtniszustand,
ihre Wiederholungshistorie und ein Lesezeichen auf demselben Wort.

**Die dokumentierten Quellen** stehen in
[der Forschungsakte](docs/vocab/00-research.md):

- **b-amooz** (Wortlisten auf `lang.b-amooz.com`, persische Bedeutungen und
  englische Beispiele auf `dic.b-amooz.com`) — daher kommen die Wörter und die
  persischen Bedeutungen. Die Quelle liefert den Inhalt, ist aber keine
  zitierfähige Instanz für die Stufe.
- **The Oxford 3000 und Oxford 5000** (Oxford University Press) — die CEFR-Stufe
  jedes Stichworts. 2,966 Einträge entsprechen der Oxford 3000 und 1,993 der
  Oxford 5000.
- **The English Vocabulary Profile** (English Profile programme, Cambridge
  University Press) — stuft eine Bedeutung oder eine Wendung ein. Die Website
  bietet keinen Export; eine Wendung, deren Eintrag nicht geprüft werden konnte,
  wird deshalb als Lücke markiert und nie geraten.
- **The CEFR Companion Volume** und **IATE** (die EU-Terminologiedatenbank) —
  genutzt für die Stufe und die institutionelle Prüfung der Themenliste.
- **Nicht verwendet:** die Frequenzlisten BNC2014 und SUBTLEX-UK, weil hier
  keine Lizenz dafür vorliegt.

Die persischen Glossen und die Beispielsätze sind vorläufig. Sie stammen aus der
mitgelieferten Quelle und wurden nicht von Muttersprachlern redaktionell geprüft.

## Was Memora nicht ist

- Kein Backend, keine Konten, keine Anmeldung.
- Keine Cloud-Synchronisierung. Der Fortschritt verlässt das Gerät nicht.
- Keine Analytics, keine Telemetrie, keine Skripte von Dritten.
- Keine externen KI- oder Modell-APIs. Der Scheduler läuft lokal, aus einer
  festen Bibliothek.
- Keine bezahlte Infrastruktur. Die App läuft im Free-Tier.

Memora ist außerdem in der **Forschungsphase**. Es gibt noch keine Nutzer. Lokale
Daten werden verworfen und neu aufgebaut, wenn sich ein Speicherformat ändert,
statt migriert zu werden: Eine Formatänderung kann ein Gerät seinen Fortschritt
kosten, und das ist in dieser Phase ein bekannter und akzeptierter Preis, kein zu
meldender Fehler. Zwei Fälle derselben Art: Die Practice-Layout-Spec kann
scheitern, wenn eine lange Glosse in die Antwortkacheln gezeichnet wird, und eine
Preview-Cleanup-Spec ist auf einem ausgelasteten lokalen Dev-Server umkämpft.
Beide sind mit Belegen festgehalten in
[e2e-Specs, die rot oder flaky sind](docs/e2e-known-red.md).

## Starten

Benötigt werden **Node.js 24 oder neuer** und npm mit der eingecheckten
Lockdatei. Für die Browsertests wird Chromium benötigt. Die App nutzt Expo SDK 58
(`expo ~58.0.22`) mit React Native 0.88.1, React 19.3.0 und expo-router 58.

```bash
npm ci
npm run web          # http://localhost:8081
```

Den Produktions-Export bauen und ausliefern:

```bash
npm run build:web    # writes dist/
npm run serve:dist   # http://127.0.0.1:3107
```

### Prüfungen

| Gate | Befehl | Umfang |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | strenges TypeScript über den ganzen Baum |
| Unit | `npm test` | Verträge für Domain, Speicher, Einstellungen und Inhalte |
| Engine | `npm run test:engine` | Memory 7: Adapter, Migration, Journal, Uhr, Fixtures |
| Surfaces und Fixtures | `npm run test:surfaces` und `npm run test:fixtures` | jede Route zugeordnet; das geseedete Browser-Fixture |
| Design-Tokens | `npm run check:design` | eine Palette als Quelle, keine fremden Farben |
| Produktions-Build | `npm run build:web` | der Export und die Inhaltsdateien |
| Boot und Offline | `npm run test:boot` | die exportierte App kalt und warm, Worker und Offline-Seite |
| Browser, Export | `BASE_URL=… npm run test:e2e` | Chromium gegen `dist/` |
| Cross-Browser | `npx playwright test --config playwright.cross-browser.config.ts` | Chromium und WebKit; Firefox ist nicht im Umfang |

Zuletzt auf dem 4.2.0-Stand gemessen: Unit **824 + 5 bestanden**, Engine **169**,
Surfaces **11**, Fixtures **13**, Design **sauber (79 Dateien)**, Boot **37**,
Browser-Suite auf dem Export **256 bestanden / 0 fehlgeschlagen / 10
übersprungen**. CI führt denselben Satz bei jedem Pull Request aus, einschließlich
Produktions-Build, Boot-Job und Cross-Browser-Smoke.

## Dokumentation

Alles liegt unter [`docs/`](docs/).

- [Architektur](docs/architecture.md)
- [Lehrplan](docs/curriculum.md)
- [Learning Engine](docs/learning-engine.md)
- [Memory Engin 7.0](docs/memory/README.md)
- [Die Wortschatz-Recherche](docs/vocab/00-research.md)
- [Der britische Rechtschreib-Durchgang](docs/vocab/03-spelling.md)
- [Phase 10b — die Trim-Arbeit](docs/ace/10b-trim.md)
- [Der Offline-Abschnitt in den Einstellungen](docs/ace/09-offline-settings.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Release-Gate](docs/release-gate.md)
- [Designsystem — Nocturne Focus](docs/design-system.md)
- [Speicher und v4-Migration](docs/storage-v4-migration.md)
- [Navigation](docs/navigation-v4.md)
- [Interaction Engine](docs/interaction-engine/05-architecture.md)
- [iOS-PWA-Haptik für Schaltflächen](docs/ios-pwa-button-haptics.md)
- [e2e-Specs, die rot oder flaky sind](docs/e2e-known-red.md)
- [Der Audit und die Reparatur von 4.0](docs/audit/final-report.md)

## Screenshots

Aufgenommen aus dem Produktions-Export bei 390×844 und 1440×900, mit dem
geseedeten Browser-Fixture des Repositories. Der gezeigte Fortschritt ist
Beispieldaten.

<p align="center">
  <img src="docs/readme/home-390.png" alt="Home bei 390 mal 844, mit vier fälligen Wörtern" width="32%" />
  <img src="docs/readme/practice-390.png" alt="Practice-Center bei 390 mal 844" width="32%" />
  <img src="docs/readme/review-390.png" alt="Review bei 390 mal 844, mit einer aufgedeckten persischen Karte" width="32%" />
</p>

<details>
<summary>Desktop, 1440×900</summary>

<br />

<p align="center">
  <img src="docs/readme/home-1440.png" alt="Home bei 1440 mal 900" width="100%" />
  <img src="docs/readme/practice-1440.png" alt="Practice-Center bei 1440 mal 900" width="100%" />
  <img src="docs/readme/review-1440.png" alt="Review bei 1440 mal 900" width="100%" />
</p>

</details>

## Lizenz und Stand der Inhalte

Der Code steht unter der [MIT-Lizenz](LICENSE). Die aktuellen persischen Glossen
und Beispielsätze stammen aus dem mitgelieferten b-amooz-Paket und sind vorläufig;
der Kursinhalt wird überarbeitet und redigiert. Die Regeln dafür, was ausgeliefert
werden darf, stehen im [Release-Gate](docs/release-gate.md).
