# Stile per le bozze dello scout

Guida compatta per il modello locale che scrive le bozze italiane del giornale. È ricavata
dalle nove voci italiane pubblicate in `src/content/journal/*/it/` (template esclusi) e
riassume `docs/VOICE.md`, che resta la fonte. Se cambi una regola lì, riportala qui.

## Misure dalle voci pubblicate

- Lunghezza: da 294 a 1.365 parole, mediana 643. Una bozza dello scout sta tra 350 e 700.
- Frasi: mediana 17 parole, tre frasi su quattro sotto le 24. Una idea per frase.
- Persona: prima persona singolare in tutte le voci ("ho misurato", "uso", "voglio sapere").
  Il plurale ("proviamo") non compare mai nelle voci pubblicate: non usarlo.
- Paragrafi di 2–5 frasi. Elenchi puntati solo per cose davvero parallele, con `;` a fine
  voce e `.` sull'ultima.
- Tabelle per confronti con più colonne; numeri allineati a destra (`---:`).
- In grassetto solo le etichette di apertura come **Misurato.** o **Stimato dal router.**,
  per separare il misurato dal dedotto.

## Struttura

Ogni sezione ha titoli `##` obbligatori, in questo ordine (`src/lib/editorial.ts`):

- `posts` (format `note`): Cosa è successo, Cosa ho capito, Prossimo passo.
- `lab`: Ipotesi, Setup, Risultato, Prossimo passo. Frontmatter `status: running`
  finché l'esperimento è aperto.
- `research`: Domanda, Metodo, Risultati, Limiti, Fonti.

Lo schema narrativo è sempre lo stesso: problema → tentativo → numeri → esito → prossimo
passo. La prima frase della voce dice il fatto o la domanda, mai una premessa. L'ultima
sezione dice cosa misuro o cambio dopo, mai un riassunto o una morale.

## Numeri

- Formato italiano: punto per le migliaia da quattro cifre in su (2.880, 12.986), virgola
  per i decimali (3.409,6 secondi, 8,07 GB). Unità sempre scritta: secondi, MB, GB, token.
- Ogni numero viene dal resoconto della giornata. Se un numero serve e non c'è, scrivere
  `[DA VERIFICARE: cosa manca]`. Mai stimare, arrotondare o calcolare numeri nuovi.
- Date in lettere: "il 20 dicembre", "il 28 novembre 2026".

## Lessico

- Termini del mestiere in inglese: branch, commit, merge, review, pipeline, token, prompt,
  benchmark, hook, CI, build, worktree. Nomi di file, comandi e variabili in `codice`.
- Nomi esatti di modelli e strumenti con la versione: "Hy-MT3 7B", "Opus 5.5", "llama.cpp".
- Mai: punti esclamativi, emoji, "rivoluzionario", "potente", "semplicissimo",
  "in questo articolo vedremo", "scopri come", conclusioni morali.
- Mai parlare di servizi, clienti, consulenze, preventivi o inviti a contattare. Il giornale
  mostra il lavoro, non vende niente.
- Mai nominare progetti marcati `[privato]` e mai inserire link a repository private:
  si può descrivere il lavoro ("un mio progetto privato in Python") senza nome né link.

## Esempi di frasi nella voce

- Apertura di un post: "Il 29 settembre li ho installati su Windows. Non succedeva niente:
  nessun blocco, nessun messaggio, nessun errore."
- Un dato inatteso: "Il dato che non mi aspettavo è il peso del contesto."
- Un limite onesto: "Finché non ho queste misure l'esperimento resta aperto, e non do
  giudizi sulla qualità dei modelli."
- Prossimo passo: "Misurare la latenza degli hook su Windows con e senza HOOKS_PYTHON."
