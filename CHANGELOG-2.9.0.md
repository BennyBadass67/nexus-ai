# 2.9.0 - Rediger, slett og soek i kort

Kortstokkene dine kan na rettes opp og letes i.

## Rediger kort
- Ny blyant-knapp paa hver stokk i Studie: aapner en liste over kortene der du kan rette spoersmaal og svar og trykke Lagre.
- Enkelte kort kan slettes fra samme panel (soppel-knappen).

## Soek i alle kort
- Ny soekeboks i Studie: finner kort paa tvers av alle stokker mens du skriver, med stokknavn paa treffet.

## Teknisk
- Nye endepunkter: PATCH /api/study/cards/{id} og GET /api/study/cards/search.
- 1 ny backend-test (166 totalt). Nettlesertester: soek treffer, redigering lagres og finnes av soek, sletting virker i panel og database.
