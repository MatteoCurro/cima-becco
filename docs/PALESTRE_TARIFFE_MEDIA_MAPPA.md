# Schede palestre: tariffe, immagini e mappa

`admissionPrices` è facoltativo. Contiene `currency: "EUR"`, `checkedOn: "YYYY-MM-DD"`, `source` (pagina ufficiale HTTPS inclusa in `sources`) e `options` non vuoto. Ogni opzione ha `type`, `label`, `amountCents` intero non negativo, e `notes` facoltativo. Tipi: `single`, `reduced`, `student`, `child`, `family`, `multi-entry`, `subscription`, `first-visit`. Indicare durata, condizioni o numero di ingressi nelle etichette/note quando documentati. Zero vale solo se la gratuità è esplicita, non significa dato ignoto. Non stimare prezzi e non mostrare la sezione quando manca una fonte ufficiale.

Il primo `media.kind: "photo"` verificato e riutilizzabile è la copertina; il primo `media.kind: "logo"` verificato e riutilizzabile è il logo nell’intestazione. Non sostituire l’uno con l’altro; entrambi mantengono autore, fonte e licenza. Non riutilizzare immagini o loghi senza prova di corrispondenza e riuso.

L’indirizzo verificato rimane in scheda. Un punto documentato resta sulla mappa interna, distinto dal civico ANNCSU; mancando un punto resta il testo. Nessun bottone o link di indicazioni verso OSM: rimangono esclusivamente i crediti cartografici.
