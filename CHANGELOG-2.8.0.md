# 2.8.0 - Stokk-eksport, omvendt oeving og mer

Fem forbedringer, mest paa Studie-siden.

## Stokk-eksport
- Last ned en kortstokk som tekstfil (ett kort per linje: «spoersmaal = svar») fra nedlastingsknappen paa stokken.
- Filen kan limes rett inn i Hurtigkort igjen - fin for aa dele eller flytte kort.

## Omvendt oeving
- Ny avkrysning i Studie: «Omvendt oeving: se svaret og gjett spoersmaalet».
- Oekten viser da baksiden av kortet foerst. Godt for gloser og begreper begge veier.

## Studieplan fra registrert proeve
- Studieplan-fanen har et nedtrekk med prover fra Proevenedtelling - velg en, saa fylles fag og dato ut av seg selv.

## Fargevarsel paa nedtelling
- Proevenedtellingen paa Hjem blir oransje naar proeven er 5 dager unna, og roed naar den er 2 dager unna (eller i dag).

## Lang pause
- Fokus-timeren gir 15 min lang pause etter hver 4. fullforte okt (vanlig pause er fortsatt 5 min).

## Teknisk
- Nytt endepunkt GET /api/study/decks/{id}/export. Eksport -> hurtigkort-import er testet som rundttur.
- 1 ny backend-test (165 totalt). Nettlesertester for alle fem punktene.
