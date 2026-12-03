# NEXUS AI 2.12.0 — Karakterer og mål

## Nytt
- **Karakterlogg**: Avholdte prøver i Prøvenedtellingen får en «+ karakter»-knapp. Velg 1-6, og karakteren vises på prøven. Nederst i kortet ser du snittet ditt per fag.
- **Dagsmål for repetisjoner**: Velg mål (10, 20 eller 30) øverst på Studiesiden. En fremdriftslinje viser hvor langt du har kommet i dag, og blir grønn når målet er nådd.
- **Ukediagram i Fokus**: Fokus-kortet på Hjem viser nå søyler med fokusminutter for de siste sju dagene.
- **Klokkelyd**: En kort, rolig lyd spilles når en fokusøkt eller pause er ferdig — så du kan se bort fra skjermen uten å gå glipp av skiftet.

## Testet
- 174 automatiserte backend-tester (bl.a. karakter-CRUD, validering 1-6, én karakter per prøve, snittberegning, dagsmål-innstilling)
- Nettlesertester mot kjørende app: karakterregistrering i UI + API, snittlinje, dagsmål-velger og fremdrift, ukediagram-søyler, timer fullfører og logger økten uten sidefeil
- Skjermbilder verifisert visuelt

Ikke testet: Windows-installasjon på faktisk maskin. Klokkelyden er verifisert til å kjøre uten feil i nettleser, men ikke hørt på ekte lydutstyr.
