# Innesykkel – gjennomgang (28.12.2026, branch `macos-app`)

## Status etter gjennomføring (28.12.2026)

Gjennomført: A1–A5, B1–B7, C1–C5, D1–D9, E1, E2, E4, F1–F5 og G1. E3 er beholdt uendret etter ønske. G2–G5 er ikke gjort.

Teksten under beskriver koden **før** endringene. Linjenumre og filnavn gjelder den gamle `index.html`.

Verdt å vite:

- **D1:** Mobiloppsettet er fjernet. Under 1100 px bredde skjules appnavnet og statusteksten på sensorknappene (statusprikken blir stående).
- **D2:** Minste skrift er 12 px, ikke 13–14, for å få plass i det minste vinduet.
- **F4:** Den parallelle regresjonsprognosen i Puls-ERG er beholdt, siden den er dokumentert og eksporteres. Den styrer ikke watten og kan fjernes om du ikke bruker den.
- **F5:** Innholdet i `dist/` er flyttet til papirkurven.

Må prøves med ekte utstyr: tilkobling og automatisk gjentilkobling (C1, C2, C4), ERG i økt nummer to (C5), puls-regulatoren, og import av FIT/TCX i Garmin, Strava eller Intervals.

**Merking:** 🧪 = gjenskapt i en testkopi med simulert trener og sensorer · 📖 = funnet ved kodelesing (ikke kjørt)
**Størrelse:** S = liten endring · M = middels · L = stor

## Kort oppsummert

Grunnmuren er god: Electron-oppsettet er trygt satt opp (sandbox, CSP, kryptert API-nøkkel, atomisk lagring), FIT-filen er strukturelt gyldig, bibliotekøktene tolkes riktig, og det visuelle uttrykket er helhetlig.

Det viktigste å fikse er at du kan **miste en økt med ett tastetrykk**, at **automatisk Bluetooth-tilkobling lager feilmeldinger i loop** når en lagret sensor er av, og at **en økt valgt fra biblioteket kan styre treneren i feil modus**.

---

## A. Kritisk – kan miste data eller ødelegge en økt

**A1. Mellomrom etter avsluttet økt sletter den** 🧪 · S
Etter «Avslutt og lagre» starter Mellomrom (eller «Start») en ny økt med en gang. Loggen og gjenopprettingskopien slettes uten spørsmål, også mens sammendraget med eksportknappene står åpent.
*Forslag:* Krev bekreftelse hvis økten ikke er eksportert. Slå av hurtigtaster mens dialoger er åpne. Se også G1.

**A2. «Uferdig økt» kan overskrives uten varsel** 📖 · S
Velger du modus og trykker Start uten å svare på gjenopprettingsboksen, slettes den lagrede økten.
*Forslag:* Spør først, eller arkiver den gamle.

**A3. Øktbiblioteket virker i alle modi og midt i en økt** 🧪 · S
Valgte en forhåndslagret økt i «Fri tur»: skjermen sier fortsatt fri tur, men treneren styres av øktens wattmål. Valg av ny økt midt i en løpende økt bytter programmet uten spørsmål. Fra startskjermen skjer det ingenting synlig.
*Forslag:* Å velge en økt skal bytte til «Treningsøkt». Spør før bytte under en økt.

**A4. Appen kan ikke lukkes under en økt, og sier ikke hvorfor** 📖 (hindringen i siden er testet) · S
`beforeunload` stopper lukkingen, men `main.js` håndterer ikke `will-prevent-unload`. I Electron betyr det at Cmd+Q og lukkeknappen bare ikke gjør noe.
*Forslag:* Vis en dialog: «Økten pågår – avslutte likevel?»

**A5. Lange økter kan sprenge lagringsplassen** 📖 (beregnet) · M
Hele loggen lagres i `localStorage` hvert minutt. Med Puls-ERG-feltene blir det ca. 380 tegn per sekund, så grensen (rundt 5 mill. tegn) nås etter omtrent 4 timer (ca. 7 timer ellers). Deretter lagres ingenting mer. Krasj kan i tillegg koste inntil 60 sekunder.
*Forslag:* Skriv økten fortløpende til fil via Electron.

## B. Feil i funksjonalitet

**B1. Gjenoppretting viser feil steg** 🧪 · S
`index.html:2776` bruker `x.el` i stedet for `S.el`. Etter gjenoppretting vises første stegs wattmål og «00:00 igjen» til du trykker Fortsett.

**B2. ERG kan bli stående av etter gjenoppretting** 🧪 · S
Gjenoppretter du en økt fra et fri-giring-steg, huskes ikke at ERG var på før steget. Resten av økten går uten ERG.

**B3. Intensitetsskalaen følger med til neste økt** 🧪 · S
Satt til 80 % én gang, er den 80 % også neste økt. Piltastene endrer den dessuten usynlig i Fri tur og Puls-ERG, der skalaen er skjult.

**B4. Feil API-nøkkel godtas tilsynelatende** 📖 · S
Intervals-dialogen lukkes selv om synkroniseringen feiler. Meldingen kan også havne bak øktbiblioteket. Det finnes heller ingen måte å fjerne nøkkelen på.

**B5. Gamle Intervals-økter blir hengende** 📖 · S
En tom kalender tolkes som en feil, så forrige kopi beholdes. Passerte økter filtreres heller ikke bort fra den lokale kopien.

**B6. Noen øktlinjer forsvinner stille ved tolking** 🧪 · S
`4m30` (uten s) og `1h` droppes, `1h30m` blir 30 min, og `220w` blir fri giring. Ingen av de 26 bibliotekøktene rammes, men Intervals-beskrivelser kan bli det.
*Forslag:* Støtt timer og watt, og meld fra om linjer som ikke forstås.

**B7. Puls 0 behandles som en ekte måling** 📖, ikke prøvd med belte · S
Sender beltet 0 ved dårlig kontakt, går det inn i snitt, og regulatoren kan avvise riktig puls i opptil 60 sekunder etterpå.
*Forslag:* Regn verdier under 30 som «ingen data».

## C. Bluetooth

**C1. Automatisk tilkobling gir feilmeldinger i loop** 🧪 (selve gjentakelsen er lest fra `main.js`) · S
`main.js:350` kaller `pair(k,{silent:true})`, men `pair` tar bare imot `k`. Er en lagret sensor av (f.eks. CORE), får du «Feil – se melding» og en rød NotFoundError-melding som blir stående. Hovedprosessen prøver igjen hvert 8. sekund, og **alle sensorknappene er deaktivert** mens den søker.
*Forslag:* La stille tilkobling være helt stille, ikke lås knappene, og øk ventetiden gradvis.

**C2. Du kan ikke bytte sensor mens den gamle er på** 📖 · S
Velgeren kobler automatisk til sist brukte enhet så snart den dukker opp.
*Forslag:* Marker den som «Sist brukt», men la brukeren velge. Legg til «Glem sensor».

**C3. «Mistet tilkoblingen» blir stående etter at den er tilbake** 🧪 · S
Røde meldinger fjernes aldri og kan ikke lukkes. Det vises bare én melding om gangen, så en viktig kan overskrives.

**C4. To parallelle systemer for automatisk tilkobling** 📖 · M
Ett i `index.html` og ett i `main.js`. Slå dem sammen til ett. Løses gjerne sammen med C1.

**C5. Sjekk med ekte trener: andre økt uten ny tilkobling** 📖, usikkert · S
Etter Stopp sendes «stopp» til treneren, men «start» sendes bare ved tilkobling. Test at ERG virker i økt nummer to.

## D. UI og UX

**D1. Minste vindusstørrelse gir mobiloppsett** 🧪 · S
Vinduet kan krympes til 900 px, og akkurat der slår `max-width:900px` inn. Klokker, graf og rundeliste forsvinner ut av syne.

**D2. Liten tekst for avstanden du sitter på** 🧪 · M
Mye står i 9–11 px i grått: tabelloverskrifter, regulatorstatus, grafforklaring. Det er vanskelig å lese fra sykkelsetet.
*Forslag:* Minst 13–14 px under økt, og lysere grå.

**D3. Dårlig plassbruk i hovedvisningen** 🧪 · M
Rundelisten tar en tredel av bredden og er nesten tom, mens grafen er lav. Toppraden brytes i to linjer ved 1280 px.
*Forslag:* Smalere rundeliste, høyere graf, FTP og maks puls inn i en innstillingsdialog.

**D4. Navnet på økten vises ikke** 🧪 · S
Etter at du har valgt en økt, står det ingen steder hva du sykler.

**D5. Varsler skjules av andre vinduer** 📖 · S
I analyse og øktbibliotek ser du ikke meldinger om tapt sensor eller puls.

**D6. Tastaturbruk** 🧪/📖 · S
+/− og ±5 W virker ikke med Enter (🧪). Mellomrom starter eller pauser økten selv om en knapp har fokus. Dialoger flytter ikke fokus, og Esc lukker ikke stoppdialogen.

**D7. Ingen myk start etter pause, ingen autopause** 📖 · M
«Fortsett» gir fullt wattmål umiddelbart, og slutter du å tråkke i ERG, går klokken videre.
*Forslag:* Trapp opp over 10 sekunder og pause automatisk ved 0 kadens.

**D8. Puls-ERG-statusen er tett og teknisk** 🧪 · S
«Puls 8 s 118.0 · trendprognose 118.0 · mål 125–130 …» er mye å lese på sykkelen.
*Forslag:* Én tydelig linje («Øker watten – pulsen er under målet»), detaljene bak et trykk.

**D9. Småting i tekst** 🧪 · S
«kJs» → «kJ», «ØPuls» → «Snittpuls», «Tot»-raden viser kJ under «Maks», «Puls 20%» er uklart, etiketter i analysen kuttes («1. halvdel (W…»), NP og TSS viser 0 i stedet for «–» de første 30 sekundene, «Kickr Core» brukes uansett hvilken trener du har, og kortet «Treningsøkt» nevner ikke biblioteket.

## E. Eksport og data

**E1. Pauser registreres ikke i FIT** 📖 · M
Bare start og slutt skrives, ingen stopp/start-hendelser ved pause. Andre tjenester kan regne bevegelsestid feil.

**E2. TCX mangler felt** 🧪 · S
Ingen `Calories` (påkrevd i formatet) og ingen distanse per punkt.

**E3. Virtuell GPS er på som standard** 📖 · S
Nye brukerprofiler får en tur i Bolivia uten å ha bedt om det. Behold hvis det er bevisst, ellers slå av.

**E4. Skjermen holdes våken så lenge appen kjører** 📖 · S
Også etter at vinduet er lukket (appen ligger i Dock). Hold den bare våken under økt, eller mens vinduet er åpent.

## F. Struktur og kodekvalitet

**F1. Alt ligger i én fil på 2800 linjer** · L
Del i moduler: Bluetooth, økttolking, regulator, eksport, visning, analyse. Koden er svært komprimert og vanskelig å feilsøke.

**F2. Ingen automatiske tester** · M
Økttolking, puls-regulator, FIT og gjenoppretting bør ha tester. B1 og C1 ville blitt fanget. Bør gjøres før F1.

**F3. Samme beregning finnes flere steder** 📖 · M
NP er skrevet fire ganger og TSS tre ganger, så tallene kan bli ulike.

**F4. Rester og utdatert innhold** · S
`ELECTRON_MACOS.md` sier at appen ikke er bygget og testet ennå. Varselteksten om Chrome/Bluefy gjelder en gammel nettversjon. `$`, `$2` og `$3` gjør det samme. FTP-standard er 300 i HTML og 310 i koden.

**F5. Ca. 1,8 GB gamle appkopier i `dist/`** · S
Rydd når du er sikker på at du ikke trenger dem. Jeg har ikke rørt noe.

## G. Nye funksjoner (valgfritt)

- **G1. Automatisk lagring av FIT** til en fast mappe, og en liste over tidligere økter. *Anbefales sterkt.* · M
- **G2. Last opp til Intervals.icu** rett fra sammendraget. · M
- **G3. Fullskjerm / «sykkelmodus»** med bare de største tallene. · M
- **G4. Husk sist brukte økt**, og vis dagens planlagte økt på startskjermen. · S
- **G5. Lydinnstillinger** og tydeligere nedtelling før nytt steg. · S

---

## Foreslått rekkefølge

| Runde | Punkter | Hvorfor |
| --- | --- | --- |
| 1 | A1–A4, B1–B3, C1 | Små endringer med størst gevinst |
| 2 | F2, A5, G1 | Sikre data og få tester på plass |
| 3 | C2–C4, B4–B7, E1–E4 | Resten av feilene |
| 4 | D1–D9 | UI-løft |
| 5 | F1, F3, F4, G2–G5 | Opprydding og nytt |

## Ikke testet

Ekte Bluetooth-utstyr, den pakkede appen, synkronisering mot Intervals.icu og import av eksportfiler i Garmin, Strava eller Intervals. Puls-regulatoren er lest gjennom og kjørt kort, men ikke prøvd mot en realistisk pulsrespons.
