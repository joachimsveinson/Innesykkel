# Innesykkel

Innesykkel er en desktopapp for innendørs sykkeltrening. Den bruker Electron på macOS og Web Bluetooth for å koble til smarttrainer og sensorer. Nettsiden ligger i `app/`, og Electron-delen i `electron/`.

Appen er laget for personlig bruk. Treningsdata lagres lokalt, og du kan eksportere øktene dine.

## Funksjoner

### Trening

- Fri tur med eller uten fast wattmål.
- Treningsøkter med import av `.zwo`- og `.mrc`-filer.
- Et lokalt bibliotek med 26 forhåndslagrede økter fra Olympiatoppens øktforslag.
- Visning av økter fra Intervals.icu kalenderen.
- Puls-ERG som justerer wattmålet mot et valgt pulsbånd og viser regulatorens begrunnelse.
- Vanlig ERG-styring på kompatibel smarttrainer.
- I treningsøkter sendes neste wattmål 2,5 sekunder før stegbyttet, fordi treneren bruker 2–3 sekunder på å komme dit. Motstanden endres derfor mot slutten av nedtellingen. Programmet og rundene følger klokka som før.
- Arbeidsdrag på 15–59 sekunder (fra 76 % av FTP) finjusteres mellom dragene: viser pedalene at et helt drag bommet på målet, flyttes settpunktet litt neste gang, høyst 5 %. Lengre steg korrigeres underveis.
- Visning av watt, puls, kadens, fart, kjernetemperatur og hudtemperatur.
- Graf for watt og puls, med visning av treningssteg.
- Manuelle runder, rundestatistikk og hurtigtaster.
- Autopause når du slutter å tråkke (kan slås av), og myk start over 10 sekunder etter pause.
- Lydpip ved intervallbytter, med justerbart lydnivå i innstillingene (0 slår lyden av).
- Historikk over tidligere økter. FIT-filen lagres automatisk når økten avsluttes.
- Uferdige økter skrives fortløpende til fil og kan gjenopprettes etter krasj eller omstart.
- Skjermen holdes våken mens en økt pågår (også i pause), og ikke ellers.

### Puls-ERG

Velg pulstak og båndbredde i innstillingene. Med tak på 125 bpm og bredde på 5 bpm blir målbåndet 120–125 bpm. I Auto-modus sikter regulatoren mot midten av båndet. Du kan også velge Varsel eller Av og styre wattmålet manuelt.

- Oppvarming og nedkjøring kan konfigureres separat. Oppvarmingen kan ha fast watt eller en jevn ramp, for eksempel fra 50 til 60 % av FTP. ±5 W forskyver hele rampen, og reguleringen starter på sluttverdien (innenfor wattområdet).
- Vanlige wattjusteringer skjer tidligst hvert 10. sekund. Vernet kan redusere watt etter 5 sekunder når gjennomsnittet av fersk puls ligger minst 1 bpm over taket, etter minst to påfølgende målinger over taket. Fordi pulsen svarer tregt, er samlet kutt i én episode begrenset til omtrent 3 W per slag over midten av båndet; stiger pulsen videre, økes rommet. Grensen nullstilles når pulsen er tilbake i båndet, eller etter 90 sekunder hvis den fortsatt er høy. Enkeltmålinger mer enn 20 bpm fra medianen av de siste fem godkjente målingene filtreres bort. Faller pulsen 15 slag eller mer på 8 sekunder, er det som regel beltet som har mistet kontakten. Da økes ikke watten før pulsen er tilbake, eller det har gått 3 minutter. Kutt gjøres som vanlig.
- En kort trendprognose kan bremse økning eller støtte et lite kutt når målt puls støtter det. Wattgrensene i prosent av FTP begrenser det endelige ERG-settpunktet i reguleringsfasen.
- Pulsdata beholdes i en tidsstemplet buffer på 60 sekunder. Utdatert puls stopper nye justeringer, og varselet kommer etter 10 sekunder uten puls.
- I reguleringsfasen vises wattverdien som ble klippet mot valgt øvre eller nedre wattgrense.
- Visningen viser puls, trendprognose, siste wattjustering og årsak. Den gule stiplede linjen i grafen viser prognosen på pulsaksen.

En separat regresjonsprognose bruker opptil 45 sekunders data og anslår puls 30 sekunder fram. Den styrer ikke watten. Når det finnes nok data, viser appen gjennomsnittlig absolutt prognosefeil for regresjonen og en tilsvarende 30-sekundersberegning fra den korte trenden. Sammenligningen bruker senere målt puls og viser prognosekvalitet under den aktive regulatoren.

### Intervals.icu

Du kan koble appen til Intervals.icu med en API-nøkkel. Appen henter dagens treningsøkt og planlagte økter for de neste sju dagene. Når Intervals.icu leverer en ZWO-fil, bruker appen denne til å bygge økten.

Under «API-nøkkel» kan du også fjerne en lagret nøkkel.

Kalenderdata og øktfiler mellomlagres lokalt. Appen kan derfor vise sist synkroniserte data uten nettverk. Synkronisering skjer separat fra treningsstyringen og skal ikke blokkere en aktiv økt.

API-nøkkelen lagres kryptert med Electron safeStorage på enheten. Ikke del API-nøkkelen eller filene med lagrede legitimasjonsopplysninger.

### Treningsdata og analyse

Appen viser blant annet:

- Normalisert watt (NP).
- Training Stress Score (TSS).
- Effektivitetsfaktor (EF).
- Gjennomsnittlig og maksimal puls.
- Distanse og akkumulert arbeid i kJ.
- Analyse av forholdet mellom watt, puls og CORE-data når datagrunnlaget er tilgjengelig.

Beregningene er ment som treningsinformasjon. Verdiene kan avvike fra andre treningsplattformer, særlig hvis datagrunnlaget eller beregningsmetoden er forskjellig.

### Eksport

Når du velger «Avslutt og lagre», skrives FIT-filen til `~/Documents/Innesykkel/`, og økten legges i historikken. Sammendraget åpnes, og du kan i tillegg eksportere disse formatene, også senere fra «Historikk»:

| Format | Innhold |
| --- | --- |
| FIT | Treningsdata, runder, sensorverdier og øktinformasjon. Kan også inneholde en syntetisk GPS-rute. |
| TCX | Grunnleggende treningsdata med tid, puls, kadens, watt og CORE-data i utvidelsesfeltene. |
| CSV | Tidsserier med watt, puls, kadens, fart, distanse, temperatur, CORE-data og ERG-mål. |

FIT og CSV inneholder også Puls-ERG-felter når de er tilgjengelige. Disse omfatter pulsbånd, wattgrenser, mål, settpunkt, prognoser, handling og begrunnelse. I CSV heter feltene blant annet `hr_band_low`, `hr_band_target`, `hr_prediction`, `hr_adjustment`, `hr_reason`, `hr_shadow_30s` og `hr_baseline_30s`.

`hr_adjustment` er endringen i regulatorens wattmål. `hr_reason` bruker kodene 0 for hold, 1 for under målområdet, 2 for høy målt puls, 3 for vern, 4 for bekreftet trend, 5 og 6 for wattgrensene, 7 for utdatert puls, 8 for innsamling av målinger, 9 for manuell eller fast styring 10 for hold mens appen venter på at pulsen svarer på et kutt og 11 for hold etter et brått pulsfall.

FIT-eksporten kan merkes med Garmin Edge 840 som enhetsmodell. Dette er metadata i filen. Det garanterer ikke at Garmin Connect beregner Training Effect, belastning eller andre Garmin-spesifikke målinger.

Virtuell GPS er valgfritt og brukes for å legge en beregnet rute inn i FIT-filen. Ruten er syntetisk. Den er ikke målt med GPS.

## Utstyr og tilkobling

Appen bruker Web Bluetooth. Den er laget for disse enhetstypene:

- Smarttrainer med Bluetooth Fitness Machine Service (FTMS), for eksempel Wahoo KICKR CORE.
- Kraftsensor med Bluetooth Cycling Power Service.
- Pulssensor med Bluetooth Heart Rate Service.
- CORE kroppstemperatursensor.

Funksjoner og tilgjengelige data avhenger av enheten og Bluetooth-profilen den støtter. En wattpedal kan for eksempel levere kraftdata uten at den leverer kadens.

Electron-versjonen har et eget Bluetooth-valgvindu. Sensorer du har brukt før, kobles til automatisk i bakgrunnen. Trykk på en tilkoblet sensor for å koble fra eller «Glem» den. Tilgjengelige enheter og stabilitet avhenger fortsatt av macOS, Bluetooth-maskinvaren og enhetene du kobler til.

## Kom i gang på macOS

### Kjør fra kildekoden

Du trenger Node.js og npm.

1. Klon repositoryet og velg branchen `macos-app`.
2. Åpne prosjektmappen i Terminal.
3. Installer avhengighetene:

   ```bash
   npm install
   ```

4. Start appen:

   ```bash
   npm start
   ```

### Bygg appen

Bygg en lokal macOS-app uten installasjonspakke:

```bash
npm run pack:mac
```

Appen blir lagt i `dist/`. På en Apple Silicon Mac er den forventede plasseringen:

```text
dist/mac-arm64/Innesykkel.app
```

Åpne appen med:

```bash
open dist/mac-arm64/Innesykkel.app
```

Lag DMG- og ZIP-pakker med:

```bash
npm run dist:mac
```

Kjør testene med:

```bash
npm test
```

Appikonet lages fra `build/icon.svg`:

```bash
brew install librsvg
```

```bash
bash scripts/create-icon.sh
```

Byggene er ikke signert eller notarized med en Apple Developer ID. macOS kan derfor vise en sikkerhetsadvarsel ved første oppstart. Dette er forventet for den nåværende utviklingsbyggen. Distribusjon til andre krever signering og notarisering, se [electron-builders veiledning](https://www.electron.build/docs/mac). Ikke legg signeringsnøkler i `package.json` eller Git.

## Komme i gang med trening

1. Start Innesykkel.
2. Koble til smarttrainer og sensorer med knappene øverst i appen.
3. Angi FTP og maks puls under ⚙. Appen bruker FTP i treningsberegninger og ERG-styring.
4. Velg Fri tur, Treningsøkt eller Puls-ERG.
5. Velg en økt fra Intervals.icu kalenderen, det forhåndslagrede biblioteket eller importer en `.zwo`- eller `.mrc`-fil.
6. Start økten.
7. Trykk Stopp og «Avslutt og lagre». FIT-filen lagres automatisk, og sammendraget gir de andre formatene.

Trykk `?` for hurtigtastene.

Du kan koble til bare sensorene du trenger. Appen viser ikke målinger som sensoren ikke leverer.

## Data og personvern

Treningsdata og innstillinger lagres lokalt på enheten. Appen har ingen egen Innesykkel-server eller brukerkonto.

Hvis du kobler til Intervals.icu, sender appen forespørsler til Intervals.icu med API-nøkkelen din for å hente kalenderdata og øktfiler. API-nøkkelen lagres kryptert med Electron safeStorage. Synkroniserte kalenderdata lagres i en lokal cache.

| Hva | Hvor |
| --- | --- |
| Automatisk lagrede FIT-filer | `~/Documents/Innesykkel/` |
| Historikk og pågående økt | appens `userData`-mappe (`~/Library/Application Support/innesykkel/`) |
| Manuelle eksporter | der du velger i lagringsdialogen |

## Kjente begrensninger

- Appen er utviklet og pakket for macOS med Electron. Andre operativsystemer er ikke dokumentert eller testet.
- Bluetooth-tilkobling og sensordata avhenger av macOS, Electron og enheten.
- Appen er ikke signert eller notarized med Apple Developer ID.
- Intervals.icu krever nettverk for ny synkronisering. Uten nettverk kan appen bruke sist lagrede kalenderdata.
- Innholdet i en Intervals.icu økt avhenger av at tjenesten leverer en støttet ZWO-fil eller en beskrivelse som appen kan tolke.
- CORE-data omfatter kjernetemperatur, hudtemperatur, datakvalitet, reservert verdi og HSI (Heat Strain Index) når sensoren sender disse feltene. HSI krever CORE-fastvare 0.8.7 eller nyere. Eksporten tar med HSI i FIT og CSV. TCX legger HSI og hudtemperatur i utvidelsesfeltene.
- FIT-filen bruker Garmin-relaterte metadata og felt, men er ikke en garanti for identisk oppførsel med en ekte Garmin Edge-enhet.
- Virtuell GPS er beregnet og skal ikke brukes som dokumentasjon på faktisk posisjon eller tilbakelagt utendørs rute.
- Prosjektet er under utvikling. Kontroller eksportfilene før du bruker dem som eneste kilde til treningsanalyse.

## Prosjektstruktur

```text
Innesykkel/
├── app/                    # Nettsiden
│   ├── index.html
│   ├── styles.css
│   ├── workouts.json       # Lokalt øktbibliotek
│   ├── fonts/
│   └── js/
│       ├── core.js         # Felles hjelpere, tilstand og varsler
│       ├── workouts.js     # Tolking av ZWO, MRC og Intervals-tekst
│       ├── metrics.js      # NP, TSS, soner og analyseberegninger
│       ├── export.js       # FIT, TCX og CSV
│       ├── sensors.js      # Web Bluetooth
│       ├── hr.js           # Puls-ERG-regulatoren
│       ├── session.js      # Øktmotor, lagring og gjenoppretting
│       ├── view.js         # Hovedskjerm og diagram
│       ├── analysis.js     # Analysevisningen
│       ├── library.js      # Øktbibliotek, Intervals, historikk, sammendrag
│       └── app.js          # Oppstart, knapper og hurtigtaster
├── electron/               # Vindu, Bluetooth-valg, fillagring, Intervals.icu
├── build/                  # Ikon og macOS-rettigheter
├── docs/                   # Gjennomgangsrapport
├── scripts/                # Lager appikonet
├── tests/                  # `npm test`
└── package.json
```

Skriptene i `app/js/` er vanlige `<script>`-filer som deler samme globale skop. Rekkefølgen i `index.html` betyr derfor noe.

## Status

Innesykkel er et personlig prosjekt under aktiv utvikling. Funksjoner, eksportformat og brukergrensesnitt kan endres.
