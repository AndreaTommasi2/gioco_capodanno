# Il Processo dell'Anno

Party game di Capodanno 2026: 1 Regia, 4 giocatori, 12 mesi e il Gioco della Mezzanotte.

| Schermo | Indirizzo |
|---|---|
| Giocatori | https://andreatommasi2.github.io/gioco_capodanno/ |
| Regia | https://andreatommasi2.github.io/gioco_capodanno/?role=host |
| Tabellone (TV) | https://andreatommasi2.github.io/gioco_capodanno/tv |

Sulla TV basta aprire l'indirizzo: poi dalla Regia tocca **Collega la TV**.
Senza browser sulla TV, dalla Regia scegli **Usa questo telefono come tabellone** e trasmetti lo schermo.

## Domande

Sono in `src/content/questions.json`. Le 4 con `"main": true` sono in gioco, ciascuna nel suo mese
(`month` da 1 a 12, quattro mesi diversi). Le altre sono di riserva. Gli aneddoti li scrivono i giocatori in lobby.
Le domande dell'Asta della Stima sono in `src/content/estimates.json`, quelle di "Chi di noi…?" in `src/content/who.json`
(escono le prime 5, le altre se si ripete il round). Il nome del gioco è in `src/config.ts`.

## Sviluppo

```
npm install
npm run dev
npm test
```

- `?local=1` prova il gioco senza Supabase, tra schede dello stesso browser.
- `?slot=2` permette più giocatori nello stesso browser.
- Il database si crea incollando `supabase/schema.sql` nell'SQL Editor di Supabase.
- Ogni push su `main` pubblica il sito (Settings → Pages → Source: GitHub Actions).
