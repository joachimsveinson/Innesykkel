# Innesykkel

Innesykkel er en nettleserbasert app for innendørs sykkeltrening. Appen kjører fra `index.html` og bruker Web Bluetooth for å koble til smarttrainer og sensorer.

## Bruk

Åpne appen fra en sikker HTTPS adresse i en nettleser som støtter Web Bluetooth. På iPad kan du bruke Bluefy. Bluetooth krever at nettleseren støtter Web Bluetooth og at siden har tillatelse til å bruke Bluetooth.

Du kan også åpne `index.html` lokalt for å se grensesnittet. For å laste øktbiblioteket må nettleseren kunne hente `workouts.json`, så bruk en lokal webserver eller publiser filene på HTTPS.

## Funksjoner

- Fri tur, treningsøkter med ZWO og MRC import, og 26 forhåndslagrede økter.
- ERG styring på kompatible smarttrainere, med korreksjon mot wattpedalene.
- Puls-ERG med justerbart pulsbånd, oppvarming (fast watt eller ramp) og nedkjøring.
- Watt, puls, kadens, fart, kjernetemperatur og hudtemperatur.
- Manuelle runder, hurtigtaster og autopause (kan slås av), med myk start etter pause.
- Lydpip ved intervallbytter, med justerbart lydnivå.
- Analyse med NP, TSS, IF, EF, pulssoner, effektsoner og beste snitt.
- FIT, TCX og CSV eksport. På iPad deles filen via delingsarket.
- Historikk over tidligere økter, og gjenoppretting av uferdige økter.

Intervals.icu kalenderen er ikke med i nettversjonen.

## Bluetooth

Web Bluetooth har ulike begrensninger mellom nettlesere og enheter. Test tilkobling, gjenoppkobling og sensordata i Bluefy på iPad før du bruker appen til en treningsøkt.

## Personvern

Treningsdata, historikk og innstillinger lagres lokalt i nettleseren (IndexedDB og localStorage). Sletter du nettleserens data, forsvinner historikken, så last ned FIT-filene du vil beholde. Appen har ingen egen server eller brukerkonto.

## Utvikling

Ingen byggesteg. Kjør en lokal webserver i mappen, og test med `npm test`. Appen ligger i `index.html`, `styles.css` og `js/`. `js/web.js` er det eneste som er særskilt for nettversjonen; resten er felles med grenen `macos-app`.
