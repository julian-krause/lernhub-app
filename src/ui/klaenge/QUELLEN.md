# Klänge

Seit 06.12.2026 dieselben Töne wie TutorPro (`~/Projekte/TutorPro/public/sounds/*.ogg`), umgewandelt nach WAV mono 44,1 kHz, Spitze −1 dBFS, mit TutorPros Einstieg (richtig ab 70 ms, serie ab 30 ms): auswahl ← select, richtig ← correct, serie ← streak, falsch ← retry, geschafft und feier ← complete. Die alten Kalimba-Klänge stehen in der Git-Historie (vor diesem Commit); die Tabelle unten beschreibt sie.

Echte Aufnahmen statt Oszillator-Pieptöne. Alle Quellen stehen unter **CC0** (gemeinfrei), gefunden über Openverse.
Alle Dateien: WAV, mono, 44,1 kHz, Spitze −1 dBFS. Die Lautstärke regelt `KLAENGE` in `ui/js/effekte.js`.

| Datei | Moment | Bauplan |
|---|---|---|
| `auswahl.wav` | Option angetippt | Bubble-Pop, auf 90 ms geschnitten |
| `richtig.wav` | Prüffrage richtig | Kalimba G4, nach 85 ms D5 (Quinte aufwärts) |
| `serie.wav` | ab 3 richtig in Folge | Kalimba G4 H4 D5 G5 im Abstand von 70 ms |
| `falsch.wav` | Prüffrage falsch | Kalimba D4 → H3 (kleine Terz abwärts), Tiefpass 1,1–1,4 kHz |
| `geschafft.wav` | Quest, Tagesziel, Lektion fertig | Kalimba G3 D4 G4 H4 D5 G5 im Abstand von 75 ms, G5 klingt aus |
| `feier.wav` | Lektions-Feier (Overlay) | Harfen-Glissando aufwärts, 1,3 s |

Die Kalimba ist auf G-Dur-Pentatonik gestimmt (G A H D E). Deshalb klingt jede Kombination der Töne konsonant.

## Quellen (alle CC0)

- Kalimba G3, H3, D4, G4, H4, D5, G5 – nemaavla, freesound.org/people/nemaavla/sounds/441142, 441134, 441140, 441141, 441133, 441139, 441143
- UI Button Click – benzix2, freesound.org/people/benzix2/sounds/467951
- Gliss celtic harp – SlippinOnSlime, freesound.org/people/SlippinOnSlime/sounds/580694
