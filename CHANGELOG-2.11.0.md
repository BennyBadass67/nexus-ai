# NEXUS AI 2.11.0 — Lekser og kveldsforslag

## Nytt
- **Lekseliste**: Nytt Lekser-kort på Hjem. Legg inn lekser med fag og frist, kryss av når de er ferdige, og rydd bort ferdige med «Fjern ferdige». Forfalte lekser markeres rødt, lekser til i dag i gult.
- **Lekser i I dag-kortet**: Lekser med frist i dag eller forfalt dukker opp under Oppgaver og kan krysses av direkte der.
- **Lekser i Uken din**: Sammendragslinjen viser hvor mange lekser som venter innen 7 dager.
- **I kveld**: En liten linje i I dag-kortet foreslår det smartest å gjøre nå, bygget på prøver, lekser, kort som venter og øvingsrekken din.
- **Fag-farger**: Hvert fag får sin egen fargeprikk — samme farge i Prøvenedtelling, Lekser og I dag.
- **Rekke-flamme**: Studie-kortet på Hjem viser hvor mange dager på rad du har øvd (når rekken er over én dag).

## Testet
- 171 automatiserte backend-tester (bl.a. lekse-CRUD, sortering, duplikatsperre, validering, I dag-integrasjon, I kveld-logikk)
- Nettlesertester mot kjørende app: legg til/kryss av/fjern lekser, duplikatvarsel, forfalt-tekst, Fjern ferdige, Uken din-telling, I dag-klikk markerer ferdig, I kveld-forslag, fag-farger konsistente på tvers av kort
- Skjermbilder verifisert visuelt

Ikke testet: Windows-installasjon på faktisk maskin.
