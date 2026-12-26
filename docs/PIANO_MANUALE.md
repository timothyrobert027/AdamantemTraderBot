# Piano manuale XAUUSD: day trading e scalping

Le stesse regole del bot (`docs/STRATEGY.md`, FVG-D), scritte per operare a mano.
**Una strategia perfetta non esiste.** Il day trading è la parte con i risultati migliori nei
test; lo scalping non ha superato i test e si fa **solo in demo**.

| | Day trading | Scalping (solo demo) |
|---|---|---|
| Zone | H4 e H1 | M15, H1 e H4 |
| Ingresso | M5 | M5 (mai M1: nei test perdeva) |
| Obiettivo | zona opposta, tra 2R e 3R; 2,5R se non c'è | 1,5R |
| Spazio minimo fino alla zona opposta | 2R | 1,5R |
| Spread massimo | 10% dello stop | 20% dello stop |
| Operazioni al giorno | massimo 3 | massimo 3 |
| Test 2021-2025 | +0,29R, 58 operazioni | +0,07R, 130 operazioni |
| Altri test | 2025-26: +0,43R (45 op.); 2016-20: −0,46R (14 op.) | nessuno |
| Frequenza nei test | 1-4 al mese | circa 3 al mese |

**1R** = distanza tra ingresso e stop. **ATR** = ATR(14) del timeframe indicato.

## 0. Modalità aggressiva: classi e lotti
Obiettivo: 3-4 operazioni alla settimana, con più lotti sui setup migliori. La classe si decide
**prima** dell'ordine e non si cambia.

| Classe | Setup | Rischio | Vinte 2025-26 | Media 2025-26 | Media 2021-25 | Frequenza 2025-26 |
|---|---|---|---|---|---|---|
| **A** | order block H1 o H4 | **2%** | 48% (27 op.) | +0,65R | +0,23R (38 op.) | 1 ogni 2 settimane |
| **B** | FVG H1 o H4 | **1%** | 36% (28 op.) | −0,01R | +0,40R (20 op.) | 1 ogni 2 settimane |
| **C** | zona M15 | **0,5%** | 33% (135 op.) | −0,05R | +0,21R (93 op.) | 2-3 a settimana |

- Totale nell'ultimo anno: circa **3,5 a settimana**. Nel 2021-25 era meno di 1.
- Il 3-4 è una **media, non una quota**: se non c'è un setup, non si entra.
- La classe C segue le stesse regole di A e B: obiettivo tra 2R e 3R, spazio 2R, spread
  entro il 10% dello stop. Non è lo scalping a 1,5R della tabella sopra, che resta solo demo.
- Se il conto non permette lo 0,5% con 0,01 lotti, la classe C si fa **in demo**. Con uno stop
  tipico di 11 $ servono circa 2.200 $.
- Una C può restare aperta insieme a una A o a una B. Rischio totale aperto: massimo 2,5%.
- Dopo una perdita i lotti non aumentano mai. Dopo 4 perdite di fila, dimezza il rischio finché
  non torna una vincita.

**Simulazione 2025-26, spread 0,25 $** (conto grande, senza il limite di 0,01 lotti):

| Rischio A / B / C | Risultato | Calo massimo |
|---|---|---|
| **2% / 1% / 0,5%** | +34% | −13% |
| 2% / 1% / niente C | +39% | −10% |
| 2% su tutto | +14% | −33% |
| 3% su tutto | +15% | −46% |

**Limiti di questa prova:** le classi sono state scelte guardando questi stessi dati, dopo aver
confrontato 14 varianti. I risultati sono quindi ottimistici e non una conferma. Le operazioni di
classe A sono poche. Con spread 0,45 $ il 2021-25 va circa in pari e la classe C perde in
entrambi i periodi. Le percentuali di vincita sono storiche, non la probabilità della prossima
operazione. Dati HistData fino al 13/11/2026.

## 1. Grafico
- H4, H1, M15 e M5 di XAUUSD. Media esponenziale (EMA) 200 su H1. ATR 14 su tutti.
- Conta solo le candele **chiuse**.

## 2. Quando si può operare (ora italiana, inverno)
- Nuovi ingressi: **08:00-21:00**; venerdì solo fino alle **19:00**.
- Tutto chiuso entro le **21:30**. Mai una posizione aperta di notte o nel weekend.
- Con l'ora legale aggiungi 1 ora a tutti gli orari.
- Nessun ingresso da 30 minuti prima a 30 minuti dopo le notizie USA importanti
  (Fed, inflazione, lavoro).
- ATR M5 almeno **10 volte lo spread** (spread 0,25 $ → ATR almeno 2,5 $).
- Evita gli estremi di volatilità: mercato quasi fermo o movimenti fuori scala.

## 3. Direzione
- Ultima chiusura H1 **sopra** la EMA200: solo BUY.
- **Sotto**: solo SELL.

## 4. Zone
Per i BUY (per i SELL è tutto al contrario):
- **Order block, il preferito:** ultima candela ribassista prima di una spinta al rialzo. Entro
  3 candele il prezzo chiude sopra il suo massimo, si allontana di almeno 1,5 ATR dal suo minimo
  e lascia un FVG. La candela non è più alta di 1,5 ATR. La zona va dal suo minimo al suo massimo.
- **FVG:** vuoto tra il massimo della candela 1 e il minimo della candela 3, di almeno 0,3 ATR.
- Se i due sono vicini (meno di 0,5 ATR), tieni l'order block.
- Vale solo il **primo ritorno** nella zona.
- La zona è annullata se una candela del suo timeframe chiude oltre il bordo lontano.
- Durata massima: M15 1 giorno, H1 5 giorni, H4 10 giorni di mercato.

## 5. Ingresso BUY su M5 (SELL al contrario)
1. Il prezzo **tocca** una zona di acquisto ancora fresca. Da qui hai 3 ore.
2. Segna l'**ultimo FVG ribassista** su M5 (almeno 0,15 ATR), formato dopo il tocco o al
   massimo 2 ore prima. Se se ne forma uno nuovo, usa quello.
3. Una candela M5 **chiude sopra** quel FVG.
4. Metti un **BUY LIMIT a metà del FVG**. Non comprare a mercato.
5. **Stop:** sotto il minimo toccato dal tocco della zona in poi, meno 0,2 ATR M5.
6. **Obiettivo:** come in tabella. Se la zona opposta è troppo vicina, niente operazione.

**Cancella l'ordine** se:
- passa 1 ora senza esecuzione;
- una candela M5 chiude sotto il FVG;
- il prezzo sale di 1R senza di te;
- finisce l'orario di ingresso.

## 6. Gestione
- Stop e obiettivo inseriti **insieme all'ordine**. Lo stop non si allarga mai.
- Niente chiusure parziali e niente stop a pareggio: è l'uscita usata nei test.
- Dopo **6 ore** dall'ingresso, o alle 21:30, chiudi a mercato.

## 7. Rischio
**Lotti = rischio in $ ÷ (distanza dello stop in $ × 100)**, arrotondati per difetto.
Vale se 1 lotto = 100 once: controllalo nei dettagli del simbolo su MT5.

| Conto | Rischio 1% | Stop massimo con 0,01 lotti all'1% | Al 2% |
|---|---|---|---|
| 500 $ | 5 $ | 5 $ | 10 $ |
| 1.000 $ | 10 $ | 10 $ | 20 $ |
| 5.000 $ | 50 $ | 50 $ | 100 $ |

- Rischio secondo la classe (sezione 0), **mai oltre il 2%**. Se 0,01 lotti supera il rischio
  della classe, si salta o si fa in demo.
- Una posizione alla volta, più al massimo una C. Mai mediare o raddoppiare dopo una perdita.
- **2 perdite di fila** o **−3% nel giorno**: stop fino a domani.
- **−6% nella settimana**: stop fino a lunedì.
- **−15% dal massimo del conto**: stop e revisione completa.

## 8. Controllo prima dell'ordine
Un solo NO e non si entra.
- [ ] Orario giusto e nessuna notizia vicina
- [ ] Direzione d'accordo con la EMA200 H1
- [ ] Primo ritorno in una zona valida
- [ ] Chiusura M5 oltre l'ultimo FVG opposto
- [ ] Ordine limit a metà del FVG, non a mercato
- [ ] Spazio sufficiente fino alla zona opposta
- [ ] Spread entro il limite
- [ ] Classe A, B o C decisa e perdita allo stop entro il suo rischio, con stop e obiettivo già inseriti
- [ ] Nessun limite di perdita raggiunto

## 9. Diario e verifica
Per ogni operazione annota: data, classe A/B/C o scalping, zona, ingresso, stop, obiettivo, spread,
risultato in R, regole rispettate (sì/no). Tieni classi e scalping separati.
- Le regole non si cambiano prima di **30 operazioni** dello stesso stile.
- Lo scalping resta in demo finché 30 operazioni non danno una media di almeno +0,10R. Anche
  allora è un indizio, non una prova.

## 10. Differenze rispetto ai test
I risultati in tabella non valgono in modo esatto per questo piano, perché a mano si aggiungono:
- il blocco sulle notizie;
- il tetto di rischio al 2% (nei test 0,01 lotti era ammesso fino al 5%): più operazioni saltate;
- lo stop dopo 2 perdite invece di 3 e, nello scalping, 3 operazioni al giorno invece di 6;
- la volatilità giudicata a occhio invece che con il filtro numerico del bot.

I test usavano inoltre uno spread fisso di 0,25 $, non quello reale di Vantage.
Non è consulenza finanziaria: ogni ordine lo decidi e lo invii tu.
