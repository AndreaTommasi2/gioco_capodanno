# Balle di Natale

Party game di Capodanno 2026: 1 Regia, 4 giocatori, 12 mesi e il Gioco della Mezzanotte.

| Schermo | Indirizzo |
|---|---|
| Giocatori | https://andreatommasi2.github.io/gioco_capodanno/ |
| Regia | https://andreatommasi2.github.io/gioco_capodanno/?role=host |
| Tabellone (TV) | https://andreatommasi2.github.io/gioco_capodanno/tv |

Sulla TV basta aprire l'indirizzo: poi dalla Regia tocca **Collega la TV**.
Senza browser sulla TV, dalla Regia scegli **Usa questo telefono come tabellone** e trasmetti lo schermo.

## Le prove

Ogni mese ha due prove, poi la classifica. Dicembre vale doppio. Dalla Regia la seconda prova si può saltare con un tocco.

| Mese | Prima prova | Seconda prova |
|---|---|---|
| Mesi dei 4 fatti assurdi | Domanda assurda | Film in Emoji, Il Mimo, Regalo o Carbone, Film in Emoji: Natale |
| Altri mesi, alternati | Orologio, Chi di noi…?, Vero o Balla?, Riflessi | La Battuta Migliore, Parola Proibita, Scarabocchio, L'Infiltrato |
| | Aneddoto di un giocatore | Quanto mi conosci? (sullo stesso giocatore) |

Dopo la Mezzanotte: premi della serata, vincitore e conto alla rovescia vero verso il nuovo anno (sull'orologio della Regia).
Dalla Regia il timer si può mettere in pausa o allungare di 15 secondi. In 2 giocatori L'Infiltrato non si gioca.

## Domande

Sono in `src/content/questions.json`. Le 4 con `"main": true` sono in gioco, ciascuna nel suo mese
(`month` da 1 a 12, quattro mesi diversi). Le altre sono di riserva. `truth` e i `decoys` sono le opzioni da votare. Gli aneddoti
li scrivono i giocatori in lobby, e lì le bugie le inventano gli altri.
Le frasi di Vero o Balla? sono in `src/content/facts.json` (`note` è la spiegazione; 10 a prova, meglio metà vere e metà false), le domande di "Chi di noi…?" in `src/content/who.json`
(escono le prime 7, le altre se si ripete la prova).

Gli altri testi: `films.json` (`pack`: `famosi` a gennaio, `natale` a dicembre; il primo titolo è quello mostrato, gli altri sono
accettati), `quiz.json` (4 domande a prova), `jokes.json` (4 frasi a prova), `mimes.json` (8 frasi),
`taboo.json` (parola e vietate, una a giocatore), `drawings.json` (risposte accettate, una riga a giocatore), `pairs.json` (2 coppie).
Nei mazzi escono prima le voci in testa; quelle in coda sono di riserva. Il nome del gioco è in `src/config.ts`.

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
