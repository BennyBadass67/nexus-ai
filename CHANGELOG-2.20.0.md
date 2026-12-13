# NEXUS AI 2.20.0 (13. desember 2026)

## Karakterlogg
- Prøvenedtellingen har fått en karakterlogg: klikk «Logg» ved siden av snittene for å se hver enkelt karakter med fag, dato og notat, nyeste først.
- En feilregistrert karakter kan slettes direkte fra loggen; snittet per fag oppdateres med en gang.

## Rettelser
- Ukeplan-eksporten (Kopier-knappen i Ukeplan-kortet) markerte tidligere alltid mandag som «(i dag)» når den viste uka ble kopiert. Nå markeres alltid den ekte dagen i dag, uansett hvilken uke som eksporteres.
- «Fjern ferdige» (lekser) og «Fjern gamle» (prøver) spør nå før de sletter, slik at et uheldig klikk ikke rydder bort listen.

## Testet
- Hele backend-testpakken (184 tester) grønn mot mock-Ollama.
- Frontend-bygg grønt; nettlesertester mot fersk database: åpne logg, slette karakter (snitt oppdateres), avbryte/bekrefte massesletting, og faktisk innhold i utklippstavlen ved kopiering av ukeplan.
- Ikke testet: ekte Windows-installasjon og auto-oppdatering, ekte Ollama.
