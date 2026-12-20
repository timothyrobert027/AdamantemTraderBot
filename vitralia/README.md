# Vitralia, squadra di agenti AI

Un capo AI (il Direttore) e un reparto Vendite con due agenti: Nora, la Scout, e Marco, il Venditore. Nessuno invia nulla senza il sì del titolare.

## Come si avvia
1. Apri Claude Code **dentro questa cartella** (`vitralia/`): solo così carica il Direttore (CLAUDE.md) e i due agenti.
2. Scrivi: **esegui il ciclo**.
3. Leggi il rapporto in `brain/reports/`, poi apri `brain/approvals.md`.
4. Controlla le bozze in Gmail, invia quelle che ti piacciono e segna `[x]`.

## File
| File | Cosa contiene |
|---|---|
| CLAUDE.md | Il Direttore: ciclo giornaliero, controlli, rapporto |
| .claude/agents/scout.md | Annuncio di lavoro della Scout |
| .claude/agents/venditore.md | Annuncio di lavoro del Venditore |
| brain/company.md | Offerte e prezzi presi da vitralia.ch e growth.vitralia.ch |
| brain/rules.md | Regole per tutti, compresa la regola su quando svegliare il titolare |
| brain/goals.md | Obiettivi della settimana e rotazione di zone e settori |
| brain/leads.csv | Contatti (non va su GitHub) |
| brain/approvals.md | Cose da approvare (non va su GitHub) |

## Da fare a mano
- Collegare Gmail a Claude, perché il Venditore crei le bozze. Senza Gmail le bozze finiscono in `brain/bozze/`.
- Scrivere il tuo nome per la firma in `brain/company.md`.
- Per farlo girare ogni notte: un'attività pianificata con il messaggio "esegui il ciclo" in questa cartella.
