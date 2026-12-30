# 5eTools Tag Link 1.0.0

Plugin desktop per Obsidian. Usa il renderer di 5etools per tag, schede, anteprime e tiri. Per navigare dentro Obsidian attiva il plugin principale Web viewer. Non occorre Open Gate.

## Installazione

Estrai la cartella `5etools-tag-link` dello ZIP in `<vault>/.obsidian/plugins/`. In alternativa copia `manifest.json`, `main.js` e `styles.css` nella cartella del plugin. Per aggiornare conserva `data.json`. Attiva il plugin nelle impostazioni della community.

L'indirizzo predefinito è `http://127.0.0.1:8768/5etools/`. Puoi usare un'altra istanza, ad esempio `https://5e.tools/`. Dopo aver modificato URL o tag ignorati riattiva il plugin. Usa solo istanze fidate. Il plugin esegue nella pagina configurata il codice per integrare i pulsanti di inserimento e il registro dei tiri. Le precedenti impostazioni `tools5eUrl`, `ignoredTags` e `link` vengono lette. La modalità `opengate` passa a Web viewer.

## Scrivere una nota

In Live Preview e in lettura funzionano sia `{@creature Goblin|MM}` sia la forma legacy racchiusa tra backtick. Porta il cursore sul tag per modificarlo. Per i separatori nelle tabelle Markdown usa `\|`. Per una o più schede inserisci un tag per riga.

````markdown
```5etools
{@creature Goblin|MM}
{@spell Fireball|PHB}
```
````

Scrivi `{@cre` per scegliere il tipo di tag e `{@creature gob` per cercare un'entità. Il comando **Search 5etools** cerca anche senza conoscere il tipo. Puoi privilegiare un'edizione o singole fonti e includere alias e homebrew. Passa il mouse sui risultati per le anteprime. I comandi **Validate current note** e **Validate all vault tags** elencano possibili problemi senza modificare i file. Seleziona un risultato per raggiungerlo. Il controllo segnala tag sconosciuti o incompleti, riferimenti assenti, fonti ed edizioni ambigue e alcuni parametri errati. Un indice incompleto può dare falsi positivi.

## Anteprime e inserimento

Il clic apre il riferimento nel Web viewer della sidebar destra. Il plugin riusa la scheda del sito. La modalità esterna e l'assenza del plugin principale consentono di aprire il link nel browser.

| Azione | Risultato |
| --- | --- |
| Passaggio del mouse | Scheda interattiva, anche su riferimenti annidati |
| Maiusc durante l'ingresso | Fissa la scheda |
| Ctrl o Cmd durante l'ingresso | Descrizione se disponibile |
| Trascinamento in alto o in basso | Sposta o ridimensiona |
| Doppio clic sulla barra | Comprimi o ripristina |
| Esc | Chiudi la scheda in primo piano |
| Ctrl o Cmd sul pulsante di chiusura | Chiudi tutte le anteprime |

Abilita **Restore pinned previews** per ritrovare le schede fissate al riavvio. I controlli disponibili dipendono dall'entità. Comprendono token, immagini ingrandibili, descrizione, grado di sfida e livelli delle evocazioni.

Apri una nota in modifica e posiziona il cursore. Nelle anteprime e nelle intestazioni compatibili del sito usa le icone etichetta ed elenco per inserire il tag o il blocco nella nota modificabile più recente. Una selezione viene conservata. Ctrl o Cmd copia, Maiusc chiede un testo alternativo, Alt permette di scegliere un'altra nota. Lo scaling riconosciuto è incluso, ad esempio `{@creature Goblin|MM||scaled=2}`.

## Dice Roller

Il pannello **Open Dice Roller** usa il motore 5etools incluso. Puoi trascinarlo sotto Web viewer. Il sito continua a calcolare i propri tiri. Il plugin nasconde la finestra standard e copia nel pannello il risultato già calcolato. I tiri dalle note e dalle schede locali funzionano anche offline. Il pulsante ↻ esegue un nuovo tiro quando è disponibile la formula. **VS** confronta due formule, per esempio `1d20+3 vs 1d20+2`.

Usa + per creare una sessione associata alla nota corrente, il nome della sessione per cambiarla e **Clear** per svuotarla. Cronologia e macro del pannello vengono salvate in `data.json`. Puoi limitare o disattivare il salvataggio dei nuovi tiri. Le macro del sito rimangono separate. I tiri silenziosi e le interfacce che non scrivono nel registro standard non vengono intercettati. Un pannello esplicito del DM Screen rimane visibile.

## Dati e limiti

- Il registro del [renderer 2.37.0](https://github.com/5etools-mirror-3/5etools-src/tree/8c026b807fac21862a309379a0c3228a0683198b) comprende 120 tag @ e il riferimento #itemEntry. Il test di copertura verifica la resa di un esempio per ogni voce. #itemEntry mostra un'etichetta. Funzioni che richiedono il contesto completo di un libro, script, loader di dati o interazioni specifiche del sito possono produrre solo testo o un collegamento. I tag sconosciuti restano modificabili.
- Gli iframe delle schede usano CSS e font WOFF2 originali. I contenuti vengono filtrati, gli eventi del sito sostituiti e le finestre adattate all'area disponibile. I tag in linea seguono il tema di Obsidian con opzioni per font, icone e fonti. Versioni diverse del sito possono avere grafica diversa. **Prefer live site cards** usa direttamente la versione del sito.
- La ricerca usa gli indici del sito configurato. La scoperta automatica legge `homebrew/index.json` e i relativi file. Puoi aggiungere URL JSON espliciti. **Refresh sources and index** aggiorna le fonti e invalida i dati in memoria. Le modifiche diventano visibili alla successiva apertura delle schede.
- IndexedDB conserva nel profilo locale i file scaricati per il vault. La modalità offline usa solo dati già memorizzati per catalogo e schede. L'indice da solo non contiene tutte le schede. I collegamenti espliciti continuano ad aprirsi. Scaling, immagini, descrizioni e schede che richiedono elaborazioni speciali, come alcuni template _copy, possono richiedere il sito attivo e Web viewer. Le fonti aggiuntive locali non sono installate automaticamente nel sito.
- Il plugin dipende dalle API interne del Web viewer e dalla struttura delle pagine 5etools. La compatibilità con versioni future richiede test. Non importa JSON arbitrario nelle note e non converte libri in Markdown.

## Sviluppo e verifica

Usa Node 24, npm e Python 3. Esegui `npm ci`, `npm run renderer` e `npm run package`. L'ultimo comando compila, esegue i test e genera uno ZIP riproducibile. Un archivio già esistente con contenuto diverso viene preservato. Per la sola build usa `npm run build`.

Il download di sviluppo usa il commit e gli hash SHA-256 in `renderer/lock.json`. Per una build offline puoi impostare `RENDERER_DIR` su una copia locale con JS, CSS e LICENSE.md alla radice e i font in fonts/. L'adattatore locale è in `renderer/bridge.js`. Per aggiornare il renderer confronta il registro, aggiorna commit, hash, adattatore e test insieme. Il bundle include le licenze del renderer e delle dipendenze di produzione. Non include libri, indici o immagini di gioco.

Il test di integrazione `test/obsidian-smoke.cjs` va aggiunto in coda a una **copia di prova** di main.js in un vault temporaneo con Web viewer attivo e istanza raggiungibile. Avvia quel profilo con `TOOLS5E_SMOKE=temporary-vault` e, facoltativamente, `TOOLS5E_SMOKE_LOG` impostato a un percorso di log. Crea una nuova nota e verifica navigazione, pulsanti, scheda, font e registro. Non distribuire la copia strumentata.
