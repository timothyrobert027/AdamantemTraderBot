# Squadra dei 12 bot: memecoin in paper trading

Dodici regole votano su monete Solana vere. Se almeno 10 dicono sì, e il Risk Gate non blocca,
il programma **finge** di comprare con un saldo virtuale di 100 $.

- Non esiste codice per wallet, chiavi o ordini: non può spendere soldi.
- È separato dal bot sull'oro (`adamantem`) e non lo modifica.
- I "bot" sono regole fisse, non un'AI: ogni decisione è ripetibile e spiegata.

## Avvio

Serve Python 3.11 o superiore. Dalla cartella del repository:

```
pip install -e .
python -m papersquad run
```

`run` lavora finché lo fermi con Ctrl+C e riparte da dove era rimasto. `once` fa un solo giro,
`status` mostra il saldo. Avviane uno solo per volta sulla stessa cartella.

In `state/papersquad/` trovi `dashboard.html` (si aggiorna da sola), `journal.jsonl` (ogni voto e
ogni trade) e `state.json` (il saldo). Per arrivare a 200 trade deve restare acceso: va bene il
VPS della [guida](GUIDA_VPS.md).

## I dodici bot

Se un dato manca, il bot vota no.

| Bot | Dice sì quando | Fonte |
|---|---|---|
| Smart Money | I 10 wallet più attivi negli ultimi scambi del pool comprano più di quanto vendono | GeckoTerminal |
| Dev Check | Lo sviluppatore ha al massimo il 5% e 5 altri token, e non può crearne di nuovi | RugCheck |
| Rug Filter | Nessun rischio "danger" e i 10 maggiori possessori hanno al massimo il 30% | RugCheck |
| X Attention | C'è un profilo X e almeno 150 compratori in un'ora | DexScreener, GeckoTerminal |
| Volume Flow | Gli ultimi 5 minuti vanno ad almeno 1,5 volte il ritmo dell'ora | GeckoTerminal |
| Liq Hunter | Almeno 30.000 $ di liquidità | GeckoTerminal, DexScreener |
| TG Scanner | Il gruppo Telegram ha almeno 200 iscritti | Telegram |
| Migration | Fuori dalla curva di lancio, pool tra 10 minuti e 24 ore | GeckoTerminal |
| Size Calc | L'acquisto sposta il prezzo di al massimo l'1% | calcolo |
| Sniper | 5 minuti tra −10% e +15%, ora in positivo, più acquisti che vendite | GeckoTerminal |
| Exit Manager | Entrare e uscire costa al massimo l'8% | calcolo |
| Risk Gate | Limiti rispettati, nessuna truffa segnalata. **Può bloccare da solo** | calcolo, RugCheck |

Due sono versioni ridotte rispetto alle slide. **X Attention non legge i post**, perché l'API di X
è a pagamento. **Smart Money non segue wallet famosi**, ma quelli che muovono di più quella moneta.

## Conto virtuale

- Ogni acquisto usa il 10% del saldo, con al massimo 5 posizioni aperte.
- Costi per lato: 1% di commissione, 0,5% di ritardo, 0,10 $ di rete e l'impatto sul prezzo.
- Uscite: +40%, −20%, oppure dopo 6 ore. Il prezzo è quello letto a ogni giro (circa 2 minuti),
  quindi un crollo improvviso costa più del 20%, come nella realtà.
- Se la moneta sparisce dal mercato per 30 minuti, la perdita è totale.
- Niente nuovi acquisti sotto il −15% in un giorno; stop definitivo al −40% dal massimo.

## Regole del verdetto (fissate prima di partire)

Si giudica dopo **200 trade chiusi**. È superato solo se valgono tutte:

- profit factor almeno 1,2;
- t-statistic del rendimento medio almeno 2;
- profitto ancora positivo togliendo i 3 trade migliori;
- stop definitivo mai scattato.

Le regole stanno in `src/papersquad/rules.py` e nei bot. Cambiarne una significa aumentare
`VERSION` e ricominciare da zero con una nuova cartella `--state`.

Anche un esito positivo resta una simulazione: transazioni fallite, bot che comprano prima di te e
token che non si riescono a vendere possono peggiorare i risultati reali.

## Versione sempre accesa (Netlify)

`papersquad-live/` contiene le stesse regole in JavaScript, perché Netlify non esegue Python.
`tests/unit/test_papersquad_live.py` controlla che le due versioni decidano in modo identico:
chi cambia una regola deve cambiarla in entrambe.

- `tick` gira ogni 5 minuti, legge una delle tre liste di monete e ne esamina a fondo al massimo 3.
- Le uscite si controllano quindi ogni 5 minuti, non ogni 2.
- Saldo e voti sono salvati in Netlify Blobs (`squad-v1-live`). La pagina li rilegge ogni minuto.
- Dopo il verdetto, a posizioni chiuse, i giri non fanno più nulla.
- Per spegnere tutto: nel progetto Netlify, disattiva o elimina il sito.

Pubblicazione, dalla cartella `papersquad-live` (ogni pubblicazione costa 15 crediti):

```
npm install && npm run build
netlify deploy --prod --no-build --dir public --functions netlify/functions
```
