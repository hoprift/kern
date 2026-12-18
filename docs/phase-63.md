# Phase 63 · Grafik und Leistung

In beiden Spielen lässt sich unter Einstellungen → Grafik → Grafikprofil die Qualität auswählen. Der Browser speichert das Profil pro Spiel. Ohne gespeicherte Wahl gilt Medium.

| Profil | Faktor für Auflösung | Schattenkarte je Seite | Detailfaktor | Bloom |
|---|---:|---:|---:|---|
| Low | 0,75 | aus | 0,55 | aus |
| Medium | 1 | 1.024 | 0,83 | aus |
| High | 1 | 2.048 | 1 | an |
| Ultra | 1 | 4.096 | 1,3 | verstärkt |

Die maximale Texturgröße begrenzt die Schattenkarte. Racing multipliziert die adaptive Auflösung mit dem Profilfaktor, der Shooter die manuell eingestellte Auflösung. Der Schattenregler im Shooter kann Schatten zusätzlich deaktivieren.

Auf Medium schaltet Racing dynamische Schatten unter 75 Prozent adaptiver Auflösung aus. Sie kehren ab 95 Prozent zurück. Der Kontaktschatten bleibt sichtbar. Im Shooter beschränkt Medium die zusätzliche Beleuchtung und Reflexion auf das Waffenmodell in der Egoansicht. High und Ultra beziehen auch die Umgebung ein.

1. **Licht.** Racing setzt eine lokale Lichtquelle für Boost und Bremsen ein. Im Shooter folgt das Licht dem Schussimpuls, wird beim Zielen schwächer und entfällt bei reduzierter Bewegung.
2. **Schatten.** In Racing folgt die Schattenkamera dem Fahrzeug. Auch Streckendetails werfen Schatten auf den Asphalt. Im Shooter bleibt die Sonne der jeweiligen Forma-Karte erhalten. Avatare und Waffen in der Außenansicht empfangen Schatten.
3. **Reflexionen.** Der Lack spiegelt einen vereinfachten Himmel in Streckenfarben. Bei Nässe glänzt der Asphalt. Der Shooter verwendet eine einmal vorberechnete Studiobeleuchtung für Metall und Waffen. Beide Verfahren nähern die Umgebung an. Andere Spieler sind im Spiegelbild nicht zu sehen.
4. **Nachbearbeitung.** High und Ultra mischen helle Nachbarpixel in das Bild. Racing kombiniert den Effekt mit dem Geschwindigkeitspass. Im Shooter liegt der Trefferimpuls am Bildrand, die Waffe und die Oberfläche bleiben scharf.
5. **Atmosphäre.** Der Nebel folgt der Karte und dem Profil. In Innenräumen reduziert der Shooter die Nebeldichte gleitend.
6. **Leistung.** Racing reduziert kleine Instanzen nach Entfernung. Im Shooter werden statische Kartenmeshes außerhalb des Kamerabereichs mit einem Sicherheitsabstand für Schatten während des Zeichnens ausgeblendet. Danach stellt der Client die Sichtbarkeit wieder her. Kollisionen, Spielregeln und Netzwerkzustand bleiben davon unabhängig.
7. **Kern.** graphicsProfile und detailCount gehören zum rendererfreien SDK. Die Spiele halten ihre Three.js-Ressourcen lokal. Für eine Rückkehr gehören jeweils SDK und Spielclient zusammen. Vor Phase 63 standen Kern bei 3fedc0a, Racing bei 00bbffc und Shooter bei 4a1aa01.
8. **Prüfung.** Mit installierten Abhängigkeiten in beiden Nachbarprojekten und Edge lässt sich der Vergleich über `node tools/graphics-bench.mjs low medium high ultra` ausführen. KERN_BROWSER kann auf eine andere Chromium-Installation zeigen. KERN_GAME begrenzt den Test auf racing oder shooter. Das Argument `before` ist für die beiden vorherigen Spielstände vorgesehen. Screenshots liegen lokal in .engine. [Messwerte und Einschränkungen](benchmarks.md)

## Prüfergebnisse

Kern bestand 186 Rust-Tests, 169 Node-Tests und 39 Validierungsprüfungen. Clippy für Host und WASM, Produktionsbuild, Abhängigkeitsprüfung und der Browserlauf im Playground waren erfolgreich. Beide Spiele bestanden die lokalen Builds und Profilwechsel.

Racing bestand 145 Spieltests, 15 Servertests sowie den separaten Test der Schaltschwellen. Beim ersten Browserlauf gab es vor der absichtlich getrennten Verbindung eine zusätzliche Wiederverbindung. Der isolierte Wiederholungslauf bestand unverändert. Die Ursache des ersten Abbruchs ist offen. Der Shooter bestand 81 Node- und 18 Servertests sowie den lokalen Zweispielertest mit beiden Karten, Wiederverbindung und Rückkehr ins Solospiel.
