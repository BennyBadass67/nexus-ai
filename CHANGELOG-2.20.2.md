# NEXUS AI 2.20.2 (15. desember 2026)

- Fokuskortet bruker nå lokal dato, samme som resten av appen. Tidligere brukte det UTC-dato, så «økter i dag»-telleren skiftet dag én time etter midnatt (to i sommertiden).
- En aktiv fokusøkt som går over midnatt beholdes hvis appen startes på nytt - timeren fortsetter, og dagtelleren nullstilles til den nye dagen.
- «I kveld»-forslaget på Home foreslår nå også å holde en fokusrekke i live, ikke bare øvingsrekken.

Testet med 188 backend-tester mot mock-Ollama, frontend-bygg og Chrome med en fersk database (økt over midnatt, ny dag, gjenopptak samme dag og fokusrekkeforslag, med skjermbilder). Ekte Windows-installasjon, automatisk oppdatering og ekte Ollama er ikke testet.
