# Il Processo dell'Anno

Party game di Capodanno 2026: 1 Regia, 4 giocatori, 12 mesi.

| Schermo | Indirizzo |
|---|---|
| Giocatori | https://andreatommasi2.github.io/gioco_capodanno/ |
| Regia | https://andreatommasi2.github.io/gioco_capodanno/?role=host |
| Tabellone | https://andreatommasi2.github.io/gioco_capodanno/?role=board |

Con un solo dispositivo per Regia e TV, apri la Regia, tocca **Modalità TV** e trasmetti lo schermo.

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
