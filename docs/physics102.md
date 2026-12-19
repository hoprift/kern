# Kern · Physikvergleich

AMD Ryzen 7 5700X 8-Core Processor · win32 · 10.0.26300 · x64 · v25.8.1

3 Läufe mit 5.000 Körpern bei 60 Hz. Zeiten in ms als Median [Minimum–Maximum] der Läufe. Änderungen sind paarweise berechnet.
Warnung bei Überschreitung in mehr als der Hälfte der Läufe. Grenzen für Median 5 %, p95 10 %, jeweils zusätzlich über 0.01 ms Differenz.

| Lastfall | Abschnitt | Wert | Referenz | Aktuell | Änderung | Über Budget |
|---|---|---|---:|---:|---:|---:|
| Bewegung | Tick | median | 5.3537 [4.6295–6.1713] | 5.2573 [4.4902–5.9499] | -3.01 % | 0/3 |
| Bewegung | Tick | p95 | 7.5659 [5.6093–7.6895] | 7.1860 [5.5958–7.6196] | -0.24 % | 0/3 |
| Bewegung | Matrizen | median | 0.1659 [0.1299–0.1708] | 0.1564 [0.1304–0.1732] | 0.38 % | 0/3 |
| Bewegung | Matrizen | p95 | 0.2031 [0.1714–0.2172] | 0.2056 [0.1698–0.2062] | -0.93 % | 0/3 |
| Ruhe | Tick | median | 0.0294 [0.0249–0.0313] | 0.0297 [0.0255–0.0312] | 1.02 % | 0/3 |
| Ruhe | Tick | p95 | 0.0405 [0.0360–0.0522] | 0.0407 [0.0379–0.0479] | 0.49 % | 0/3 |
| Ruhe | Matrizen | median | 0.1321 [0.1242–0.1470] | 0.1321 [0.1238–0.1479] | 0.00 % | 0/3 |
| Ruhe | Matrizen | p95 | 0.1725 [0.1599–0.1821] | 0.1736 [0.1592–0.2099] | 0.64 % | 1/3 |
| Kontaktraster | Tick | median | 16.9294 [13.4485–20.7600] | 11.6059 [9.5679–13.2398] | -31.45 % | 0/3 |
| Kontaktraster | Tick | p95 | 22.8652 [18.0734–32.3362] | 15.2082 [13.4224–19.4782] | -33.49 % | 0/3 |
| Kontaktraster | Matrizen | median | 0.1506 [0.1333–0.1684] | 0.1557 [0.1316–0.1751] | 3.39 % | 0/3 |
| Kontaktraster | Matrizen | p95 | 0.1914 [0.1773–0.3230] | 0.1991 [0.1781–0.2833] | 0.45 % | 0/3 |

0 Warnungen.

## Determinismus

- contacts · 4 Ticks · 116677 Kontaktproben · 20996 Ereignisse · Replay OK · 6841e6cc3dab0719
- moving · 60 Ticks · 116592 Kontaktproben · 9426 Ereignisse · Replay OK · fdc03795a85cc075
- rest · 120 Ticks · 300000 Kontaktproben · 0 Ereignisse · Replay OK · a839886ff751ed06
- wall · 120 Ticks · 20301 Kontaktproben · 830 Ereignisse · Replay OK · 1090210c5efafc2b
- joints · 120 Ticks · 0 Kontaktproben · 0 Ereignisse · Replay OK · aaf6860a41d44c45
- stacks · 120 Ticks · 1097 Kontaktproben · 9 Ereignisse · Replay OK · 0be5fcde0a5deff7
