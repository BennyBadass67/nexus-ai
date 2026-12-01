# 2.10.0 - Uken din + rydding

## Uken din
- Nytt kort paa Hjem som samler uka: repetisjoner, fokusminutter og prover innen 7 dager, med neste proeve paa en linje under.
- Kortet vises bare nar det faktisk er noe aa vise.

## Fjern gamle proever
- Proevenedtellingen har faatt en «Fjern gamle»-knapp som rydder bort proever som har vaert, med ett trykk.

## Omdoep stokk
- I redigeringspanelet (blyanten paa stokken i Studie) kan du na endre navnet paa stokken.

## Teknisk
- Nytt endepunkt PATCH /api/study/decks/{id}. 1 ny backend-test (167 totalt).
- Nettlesertester: ukekortets tall stemmer med API-et, «Fjern gamle» virker i UI og API, omdoeping lagres og vises.
