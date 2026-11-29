# Bussbytte: konsept og faseplan

Konseptet ble godkjent 13. november 2026. Fase 1 (design) ble ferdig samme dag. Fase 2 er påbegynt; se status under fasen.

## Formål

En app for iPhone og Android som gjør pendlingen mellom Krokåsskiftet og Birkelandsskiftet / Grana enklere å styre, særlig valget av bytte mens man sitter på bussen. Appen er til eget bruk.

### Navn og logo

Appen heter **Bussbytte** (valgt av brukeren 17. november 2026). Arbeidsnavnet var Skyss-reise, og mappen og repoet heter fortsatt `skyss-reise`.

- Brukerens krav: appen er et alternativ til Skyss sin reiseplanlegger, ikke en konkurrent, og skal ikke kunne tas for å etterligne den. Navnet bruker derfor ikke «Skyss». Det skal samtidig være tydelig at appen handler om bussreiser.
- Logoen er to busser forskjøvet for hverandre, en lys og en grønn, på mørk flate (`#2C2C2A`). Det grønne er fargen for god overgangstid. Kilden er `assets/logo/bussbytte-*.svg`, og ikonfilene i `assets/images/` er laget fra den.
- App-identifikatoren er `dev.hatland.bussbytte`.

## Konsept

### Reisetyper og alternativer

- To reisetyper: Til jobb og Fra jobb, hver med faste start- og målholdeplasser.
- Jobben ligger i Lønningsflaten 22. Grana er nærmeste holdeplass, men det går sjelden buss derfra, så brukeren må ofte gå til eller fra Birkelandsskiftet. Det er grunnen til at reisetypene har to holdeplasser i jobbenden. Gangen mellom jobben og holdeplassen er dermed en del av reisen.
- Reisen regnes fra dør til dør (avgjort 13. november 2026): Til jobb viser når brukeren er fremme på jobben, Fra jobb viser når brukeren må gå fra jobben. Hvert sted har holdeplasser med gangtid.
- Periodebilletten gjelder buss, bybane, båt og tog innenfor sonen. Appen søker derfor bare hos Skyss og Vy tog. Flybussen er privat, dekkes ikke, og skal aldri vises: den står først i listen «Linjer du aldri vil ha», som brukeren styrer selv (se [design/mine-reiser.md](design/mine-reiser.md)). Sonegrensen kontrolleres ikke.
- Hva appen er til for, med brukerens ord 13. november 2026: som busspassasjer bryr brukeren seg om hvor og når bussen går. Appen skal forenkle reisekombinasjonene, slik at brukeren slipper å sammenligne mange alternativer selv og får enkel oversikt ved å se på appen.
- Hver reisetype har lagrede alternativer: kjeder av etapper. En etappe har fra-holdeplass, til-holdeplass og én eller flere ruter, eller er gange.
- Alternativene finnes i en kartleggingsøkt: appen søker hos Entur på flere måter gjennom et tidsrom, slår sammen funnene, og brukeren huker av dem som skal lagres. De kan også bygges manuelt etappe for etappe. Etter lagring skal brukeren ikke trenge å forholde seg til dem igjen.
- Buss, bybane og båt. Askøybåten (linje 490, Kleppestø–Strandkaien) bygges manuelt fordi Entur ofte utelater den fra reiseforslag.
- Egen gangtid per bytte. Enturs anslag er utgangspunktet og kan overstyres.
- Plattformbokstav vises på terminalene, både for avstigning og påstigning.

### Før avreise

- Neste avganger per alternativ med sanntid, ankomsttid og om byttene holder.
- Reisetid nå ved siden av rutetid. Avgjort 14. november 2026: vises ikke på forsiden; tallet regnes ut og beholdes til trafikkbildet.
- For busser som ikke har startet: Enturs typiske forsinkelse (median og «dårlig dag»).

### Om bord-modus

- Brukeren velger bussen de sitter på, og appen følger den.
- For hvert byttested fremover: ankomst dit, neste avgang derfra, margin etter gangtid og ankomst ved målet.
- Margin vises med sekunder (`9:18`) og merkes trygg, knapp eller tapt.
- Beste alternativ står øverst og oppdateres omtrent hvert 20.–30. sekund.
- Brukeren trykker «byttet», og appen fortsetter med neste buss i kjeden.

### Hvor tidene kommer fra

- Enturs sanntidsprognose for alle tider og marginer på busser som er underveis.
- Enturs typiske forsinkelse (`empiricalDelay`, p50 og p90) for busser som ikke har startet.
- Bybanen og båten regnes som presise og vises med rutetid. Entur har ikke sanntid for dem.
- Appen lager ingen egne ankomsttider.

### Trafikkbilde

- For strekninger med mye trafikk (for eksempel rv. 555 Bergen–Storavatnet): kjøretid nå mot normalt, hvor køen står, og om den øker eller minker.
- Bygger på faktiske passeringstider for alle linjer som kjører de samme delstrekningene.
- Tabellen over linjer per delstrekning lages automatisk fra rutedataene.
- Trafikkbildet beskriver og advarer. Det spår ikke ankomsttider.

### Logging og overvåking

Målet er å fange feil, mangler og forbedringer fra telefonen mens appen utvikles.

Dette logges:

- **Bruk:** skjermer som åpnes, valgt reisetype og alternativ, valgt buss, «byttet», og om anbefalingen ble fulgt.
- **Beslutningsgrunnlag:** hver anbefaling appen viser, med tallene bak (prognose, margin, gangtid), og hver gang anbefalingen endrer seg.
- **Fasit:** faktiske ankomst- og avgangstider hentet i ettertid, slik at anbefalingene kan vurderes.
- **Teknisk:** Entur-kall (svartid, feil, gamle data), JavaScript-feil og krasj, appversjon og nettverkstilstand.
- **Egne notater:** en «merk»-knapp som lagrer et notat sammen med et øyeblikksbilde av det appen viste.
- **GPS-posisjon:** under en aktiv reise, omtrent hvert tiende sekund og ved hver hendelse (valgt buss, «byttet», «merk»), med nøyaktighet, fart og retning.

Slik lagres det:

- Loggen sendes til PostHog med lagring i EU (valgt 13. november 2026). EU-regionen velges ved oppsett og kan ikke endres etterpå.
- PostHogs SDK mellomlagrer hendelser på telefonen og sender dem når det er dekning.
- Skjermopptak av økter og feilrapporter med krasj hører med, siden appen kjøres som eget bygg på telefonen.
- Claude Code kobles til PostHog, slik at logg og feil kan leses direkte under utviklingen.

GPS-loggen brukes til å måle faktisk gangtid på byttene, kontrollere hvilken buss brukeren satt på, og som grunnlag for automatisk gjenkjenning senere.

Loggen gir også prognosene underveis på ekte reiser, noe Enturs historikk mangler. Dermed kan den svare på det åpne spørsmålet om hvor godt sanntidsprognosen treffer i kø.

### Rammer

- Expo (React Native + TypeScript). iPhone er daglig telefon; Android skal også støttes.
- Appen bygges og installeres som eget bygg på iPhonen fra første versjon. Det krever Apple-utviklerkonto, som brukeren oppretter. Bygget lages i skyen, siden utviklingsmaskinen er Linux.
- Ingen egen server i første versjon. Appen snakker direkte med Entur og må være åpen for å oppdatere seg.
- Buss og bytte velges manuelt i første versjon.

### Bekreftet 13. november 2026

- Bare lagrede alternativer vises og rangeres. Kan ingen av dem brukes, vises et vanlig Entur-søk som reserve.
- Gangtiden lagres per byttested og gjelder alle alternativer som bruker det.
- GPS logges bare under en aktiv reise, fra om bord-modus starter til brukeren er fremme, ikke ellers i døgnet.
- Appen velger reisetype etter posisjon ved åpning, med klokkeslett som reserve. Det krever posisjon også når appen åpnes, men den posisjonen logges ikke.

### Åpent

- Hvor godt Enturs sanntidsprognose treffer i tung kø. Måles med loggen fra fase 5.
- Hvor ofte prognosen oppdateres, altså hvor mye sekundene hopper.

## Faser

Rekkefølgen er avtalt slik: faser, deretter design sammen, deretter implementasjon.

### Fase 1: Design

Skjermskisser utvikles sammen før noe bygges.

- Om bord: godkjent 13. november 2026, se `docs/design/om-bord.md`
- Før avreise: godkjent 13. november 2026, se `docs/design/for-avreise.md`
- Hjem med reisetyper: utgår. Før avreise er forsiden, med bryter mellom Til jobb og Fra jobb.
- Alternativer: kartleggingen godkjent 13. november 2026, se `docs/design/alternativer.md`. Skjermene for å justere lagrede alternativer er tegnet, men ikke uttrykkelig godkjent.
- Trafikkbilde: godkjent 13. november 2026, se `docs/design/trafikkbilde.md`
- «Merk», logg og turrapport: godkjent 13. november 2026, se `docs/design/merk-og-logg.md`

Alle skjermene er dermed tegnet og fase 1 er ferdig. De åpne valgene ble avklart med brukeren samme dag og står i hver designfil. Det som fortsatt er åpent, er smått og står under «Ikke avgjort» i filene.

De andre skjermene skal låne uttrykket fra om bord-skjermen.

Ferdig når skissene for alle skjermene er godkjent.

### Fase 2: Grunnmur og logging

- Expo-prosjekt og git i `skyss-reise`.
- Eget bygg installert på iPhonen, med oppdateringer uten nytt bygg for endringer i JavaScript.
- Entur-klient med typer og tester for kjernelogikken.
- PostHog koblet til: hendelser, feil og krasj, skjermopptak, «merk»-knapp.
- GPS-logging under aktiv reise, også med låst skjerm.
- Claude Code koblet til PostHog.

Ferdig når appen viser en ekte avgangstavle for Krokåsskiftet på telefonen uten å være koblet til utviklingsmaskinen, og hendelser, feil og GPS-spor fra telefonen kan leses i PostHog.

Status 13. november 2026:

- Gjort: git, Expo-prosjekt (SDK 58), Entur-klient, kjernelogikk for overgangstid og avgangsmerking med tester, og en avgangstavle for Krokåsskiftet som er kontrollert i nettleser mot ekte Entur-data.
- Gjenstår: eget bygg på iPhonen, PostHog, «merk»-knapp, GPS-logging og kobling fra Claude Code til PostHog. Alt dette venter på kontoer hos Apple, Expo og PostHog, som brukeren oppretter.
- Loggen går til konsollen og, med nøkkel i `.env.local`, til PostHog (EU), gjennom `src/logging/logger.ts`. Se «Status 17. november 2026» under.
- `ET-Client-Name` mot Entur er en nøytral standardverdi. Brukeren bør sette sin egen i `EXPO_PUBLIC_ENTUR_CLIENT_NAME`.
- Lint er ikke satt opp.

Status 17. november 2026 (grenen `fase-2-posthog`, ikke committet):

- Gjort: PostHog-sink (`src/logging/posthog.ts`) som legges ved loggeren når `EXPO_PUBLIC_POSTHOG_KEY` er satt, med EU-verten `https://eu.i.posthog.com` som standard. Uten nøkkel logger appen bare til konsollen, som før. Uncaught feil og avviste løfter fanges av SDK-en; feil appen selv fanger går gjennom `log.error` til `captureException`. «Merk»-knappen (`src/components/mark-button.tsx`, `src/logging/mark.ts`) står nederst på forsiden og på om bord-skjermen: ett trykk sender `mark_created` med skjermen, reisetype, kortenes kjøretøy og tider og om bord-øktens tilstand; kategori og notat fra arket sendes som `mark_noted` med samme `markId`.
- Ikke gjort: skjermopptak (PostHogs dokumentasjon sier ikke at det fungerer med Expo SDK 58, og det krever et eget bygg), krasjfangst i native kode (`nativeCrashes`, krever `@posthog/react-native-plugin` og et eget bygg), posisjon i merket (GPS-loggingen kommer senere), logg-skjermen bak tannhjulet der notatet kan skrives senere, og koblingen fra Claude Code.
- Prøvd i nettleseren, ikke på telefon. Alt som bare gjelder iPhone-bygget, står i rapporten fra økten.

Status 28. november 2026: etter halvannen uke i bruk ble loggen i PostHog lest. 34 feilmeldinger, hvorav 32 er appens egne avbrutte kall logget som feil (ikke rettet) og 2 et nettbrudd. Fem merker; to av dem gjaldt at bussen brukeren nettopp hadde gått på, var borte fra forsiden. Rettet: forsiden beholder busser som har gått, i fem minutter (`JUST_LEFT_SECONDS`, `plan.left`), se `docs/design/for-avreise.md`. Ikke sett på: merket «Tidene henger» om bord. Ønsker fra brukeren samme dag: en egen velger for å gå om bord uten GPS, som er bygget (`src/app/ga-om-bord.tsx`, `plan.boarding`, se `docs/design/ga-om-bord.md`), og et kart med busser i sanntid og forsinkelsen deres, som er bygget men ikke sett på telefon (`src/app/kart.tsx`, `src/entur/vehicles.ts`, se `docs/design/kart.md`).

Status 17. november 2026 (grenen `fase-2-iphone-bygg`, ikke committet): eget bygg satt på vent, Expo Go brukes inntil videre.

- Oppsatt: Expo-prosjektet `@nedoverbakke/bussbytte` (id i `app.json`), `expo-updates` med `runtimeVersion` `{ "policy": "sdkVersion" }` (gir `exposdk:58.0.0`, slik at Expo Go kan laste oppdateringene), og `eas.json` med profilen `preview` (intern distribusjon, kanal og miljø `preview`) for et eget bygg senere. `ios.bundleIdentifier` er `dev.hatland.bussbytte`. `EXPO_PUBLIC_POSTHOG_KEY` ligger i Expo-miljøet `preview` (synlighet `sensitive`) og er verifisert lagt inn i den publiserte pakken.
- Stoppet: bygget til iPhone ble avvist av Apple under arbeidsgiverens team (Admmit As) da app-id'en `dev.hatland.bussbytte` skulle registreres: «Apple 403 detected - Access forbidden… Please check with one of your Team Admins». Innlogging, tofaktor og registrering av telefonen (`eas device:create`) gikk fint. Rollen på kontoen mangler trolig tilgang til «Certificates, Identifiers & Profiles». Ingen app-id, sertifikat eller bygg er opprettet. Telefonen står som enhet under arbeidsgiverens team (fjernes med `eas device:delete`).
- Slik publiserer du en oppdatering til Expo Go: `npx eas-cli@latest update --branch preview --platform ios --environment preview --message "…"`. `--environment` er påkrevd fra SDK 55, og lokale `.env`-filer leses ikke, så nøkkelen må ligge i Expo-miljøet (`npx eas-cli@latest env:set --name EXPO_PUBLIC_POSTHOG_KEY --environment preview --visibility sensitive`). Første oppdatering ble publisert samme dag (oppdateringsside: `https://expo.dev/accounts/nedoverbakke/projects/bussbytte/updates/af194f5d-9286-4b62-86be-abf92fb9a9d8`).
- Slik lages et eget bygg senere (krever at Apple-kontoen kan opprette app-id, sertifikat og profil): bytt `runtimeVersion` til `{ "policy": "fingerprint" }` (eller `appVersion`), kjør `npx eas-cli@latest device:create`, og så `npx eas-cli@latest build --platform ios --profile preview`. Oppdateringer publiseres da som over.
- Ved flytting til egen Apple-konto: ny innlogging, valg av det personlige teamet og ny registrering av telefonen (`device:create`); app-id, sertifikat og provisjoneringsprofil opprettes på nytt under det teamet, og appen må bygges og installeres på nytt (samme `dev.hatland.bussbytte` kan bare brukes hvis den ikke allerede er registrert under arbeidsgiveren). Sertifikatet fra arbeidsgiverens team kan fjernes med `eas credentials`.
- Bekreftet 17. november 2026: brukeren åpnet appen i Expo Go på iPhonen, og hendelser fra telefonen kom i PostHog (`Application Installed`, `Application Opened`, `entur_call` og `mapping_run`, med `$app_name` «Expo Go», `$os` iOS, `$device_name` «iPhone 16» og `platform` ios; kontrollert med SQL mot prosjektet). Ikke bekreftet: at en oppdatering publisert etterpå nådde telefonen uten utviklingsmaskinen, og at appen kjørte med utviklingsmaskinen av. I Expo Go har appen Expo Gos navn og ikon. Skjermopptak, krasjfangst i native kode og GPS med låst skjerm krever uansett eget bygg.

### Fase 3: Reisetyper og alternativer

- Datamodell for reisetyper, alternativer, etapper og bytter, med flere ruter per etappe.
- Kartlegging: søk hos Entur på flere måter, sammenslåing, gruppering og lagring av valgte.
- Bygge og justere alternativer manuelt, inkludert båten.
- Gangtid per bytte og plattformvisning.

Ferdig når de faktiske alternativene for Til jobb og Fra jobb er lagret i appen.

Status 13. november 2026:

- Gjort: datamodell (`src/model`), kartleggingsmotor med tester (`src/mapping`), lagring (`src/storage`) og kartleggingsskjermen (`src/app/kartlegging.tsx`). En ekte kartlegging for Fra jobb er kjørt i nettleser: 56 søk ga 37 alternativer fra jobbadressen, og avkrysning og lagring virker.
- Gjort senere samme dag: listen over lagrede alternativer (`src/app/alternativer.tsx`), redigering av ett alternativ med egen gangtid per bytte (`src/app/alternativ.tsx`), og sletting. Kartleggingen tar vare på Enturs gangtid på hvert bytte. En kartlegging for Til jobb er kjørt i nettleser og ga 34 alternativer.
- Avgjort samme dag: appen kombinerer selv etapper på tvers av de lagrede alternativene. De lagrede alternativene utgjør et nett (`src/model/network.ts`), og motoren i fase 4 finner veiene gjennom det. En kombinasjon trenger derfor ikke være lagret som eget alternativ.
- Avgjort samme dag: gangtid ved bytte gjelder per par av plattformer, ikke per holdeplass. Se `docs/design/alternativer.md`.
- Gjort senere samme dag: tidsrom og via-holdeplasser kan endres i oppsettet og huskes per reisetype, «Søk via holdeplass» utvider et resultat med ett søk til, «Bygg selv» lager et alternativ etappe for etappe (`src/app/bygg.tsx`), og rutene på en etappe kan endres med forslag fra Entur (`src/app/etappe.tsx`). Alt er prøvd i nettleser mot Entur.
- Funksjonene i fase 3 er dermed på plass. Fasen er ikke ferdig etter sitt eget mål før brukeren har kjørt kartleggingen på telefonen og lagret sine alternativer, og det venter på bygget til iPhone i fase 2.
- Ikke laget: å endre holdeplassene på en etappe (bygg et nytt alternativ i stedet), og å slette en enkelt etappe.
- Avgjort: reiser som bare skiller seg i veien mellom jobben og første eller siste holdeplass, slås sammen til ett alternativ. Veiene lagres for seg per holdeplass, og appen velger selv. Det tok listen fra 37 til 21 alternativer. Se `docs/design/alternativer.md`.

### Fase 4: Før avreise

- Neste avganger per alternativ med sanntid.
- Margin per bytte med sekunder og status.
- Reisetid nå mot rutetid, og typisk forsinkelse for busser som ikke har startet.

Ferdig når appen kan brukes til å velge avgang hjemmefra og fra jobb.

Status 14. november 2026:

- Gjort: motoren (`src/engine` og `src/entur/calls.ts`) med tester, kjørt mot Entur for begge reisetyper. Inngangen er `planTrips(tripType, now)`. Den gir ett kort per siste kjøretøy før veien mellom holdeplassen og adressen, sortert på ankomst dør til dør.
- Avgjort samme dag: reglene for forsiden, blant annet hva «sanntid» betyr og hva som er ett kort. De står i `docs/design/for-avreise.md`.
- Gjort senere samme dag: forsiden (`src/app/index.tsx`, `src/components/trip-card.tsx`, `src/hooks/use-trip-plan.ts`) etter den godkjente skissen, med oppdatering hvert 30. sekund og «Vis flere». Prøvd i nettleser mot Entur for begge reisetyper.
- Gjenstår: prøve på telefon og i rushtid med ekte forsinkelser. «Merk»-knappen og knappen som starter om bord-modus kommer med resten av fase 2 og fase 5.

Endret 14. november 2026 (kveld), sammen med om bord-logikken på grenen `fase-5-om-bord-logikk`:

- Kort blir stående på forsiden: et bytte som faller under ett minutt eller går inntil tre minutter i minus, fjerner ikke kortet (ett minutt for et bytte som ikke har vært vist). Et kort som er fjernet, kommer ikke tilbake før overgangstiden er 0:00 eller bedre. `planTrips` tar imot og gir tilbake det som må huskes (`memory`), og `use-trip-plan.ts` holder på det per reisetype.
- Den beste øverst: tidligst fremme blant reisene med minst ett minutt på alle bytter. Resten sortert på ankomst, i hele minutter.
- Røde kort viser «Rekker du den ikke: fremme HH:MM».
- Reglene står i `docs/design/for-avreise.md`. `missedGraceSeconds` er ikke lenger et valg på `planTrips`.

### Fase 5: Om bord-modus

- Velge buss og følge den.
- Rangere bytter fremover og vise beste alternativ.
- «Byttet» og videre til neste buss.
- Reservesøk hos Entur når alle lagrede alternativer ryker.
- Turrapport fra loggen: hva appen anbefalte, hva som ble valgt, og hva som faktisk skjedde.

Ferdig når en hel reise til jobb med tre–fire bytter er gjennomført med appen, og turrapporten kan leses etterpå.

Status 14. november 2026:

- Gjort: logikken for om bord, uten skjerm (`src/onboard`, `src/entur/journey.ts`), med tester, kjørt mot Entur på busser som var underveis, for begge reisetyper. Inngangen er `followVehicle(tripType, following, now)`. Den gir kjøretøyet (linje, destinasjon, forventet ankomst til hver holdeplass videre der brukeren kan bytte) og alle reiser videre som kort, med planen først og resten sortert på ankomst dør til dør. Første rad i hver reise er kjøretøyet brukeren sitter på.
- Tapt bytte: motorens `missedGraceSeconds` er ett minutt om bord. «Rekker du den ikke: fremme HH:MM» regnes nå fra neste mulige reise videre uansett vei (også gange), ikke bare neste avgang på samme vei.
- Bytte av kjøretøy: appen kaller `followVehicle` på nytt med det nye kjøretøyet. `nextVehicleOf(kort, kjøretøy)` gir neste kjøretøy i et kort. `gotOffAt` holder på reisene videre fra holdeplassen mens brukeren venter der.
- Turlogg (`src/onboard/trip-log.ts`): `startLog`, `observe`, `finishLog` og `tripReport` gir data til turrapporten: rutetid mot faktisk tid per kjøretøy, vist overgangstid (første og siste gang) mot faktisk per bytte, bytter som røk, og ankomst mot første anslag.
- Entur lister noen avganger som to turer, der bare den ene rapporterer etter start. Den andre står på rutetiden og får «faktisk ankomst» lik rutetiden, men aldri faktisk avgang. `followVehicle` bytter til turen som rapporterer, og `plan.following` sier hvilken det er.
- Gjort samme kveld: om bord-skjermen (`src/app/om-bord.tsx`) og veien inn fra forsiden. Knappen nederst på forsiden («Jeg er på 400 fra 07:09») gjelder det øverste kortet, og et trykk på et kort starter om bord for kortets første kjøretøy. Økten ligger utenfor skjermen (`src/onboard/store.ts`, `src/hooks/use-on-board.ts`) og oppdateres mot Entur hvert 20. sekund mens skjermen er åpen. Skjermen viser overskriften, spørsmålet med Ja og Nei, kortene med planen øverst (`TripCard` med `onBoard`), «Vis flere» og «Jeg har gått av». Turloggen føres i minnet. Når brukeren har gått av der reisen ender, går appen tilbake til forsiden. Ny hendelse i logikken: `gotOffHere` og `stopVehicleIsAt` i `session.ts` for «Jeg har gått av», og `tripIsOver`. Valgene som ble gjort under byggingen, står i `docs/design/om-bord.md` under «Skjermen slik den er bygget».
- Ikke med: økten og turloggen lagres ikke, så de er borte når appen startes på nytt. Forsiden har knappen «Tilbake til reisen» mens en reise pågår (lagt inn 15. november 2026). Flaggknappen «merk» kom med fase 2 (17. november 2026).
- «Jeg har gått av» på en holdeplass uten lagrede reiser videre gir «Ingen lagrede reiser videre fra {holdeplass}.» og knappen «Avslutt reisen» (avgjort av brukeren samme kveld). Reservesøk derfra kommer senere.
- Gjenstår: lagring av økten og turloggen, reservesøk hos Entur, turrapportskjermen, gjenkjenning med GPS og hastighet, og prøve på telefon og i rushtiden.
- Avgjort av brukeren samme dag, og lagt inn i logikken (reglene står i `docs/design/om-bord.md` under «Avgjort 14. november 2026»):
  - Aktiv plan: tidligst fremme blant reisene der hvert bytte har minst ett minutt. `plan.activePlan` er planen og står først i `plan.trips`. Kort som er fremme mer enn 30 minutter etter planen, ligger i `plan.hidden`.
  - Appen spør «Gikk du av på {holdeplass}?» og «Er du på {linje} nå?». `src/onboard/session.ts` holder tilstanden: `startSession`, `refresh` (gir plan og aktuelt spørsmål) og `answer` (svar som hendelse med kilde).
  - Turrapporten holder det som skjedde opp mot planen ved påstigning (`report.plan`).
  - GPS og hastighet skal senere svare på spørsmålene. Ikke bygget.
  - Appen holder på planen: den byttes bare når en annen reise som holder, er et helt minutt tidligere fremme, eller når planen ikke holder lenger. `plan.planReason` sier hvorfor planen er den den er.
  - Et bytte som har vært vist og så er tapt med mer enn tre minutter, kommer ikke tilbake før overgangstiden er 0:00 eller bedre. Økten husker dette (`session.memory`).
- Rettet i motoren samme dag: `ridesOnLeg` velger turen som er underveis når Entur lister samme avgang som to turer. Nye i motoren: `minMarginSeconds`, som brukes til å finne den beste reisen, og `allowTransfer`, som brukes til å holde bytter som er gitt opp, ute. Forsiden bruker dem også, se under fase 4.

### Fase 6: Trafikkbilde

- Tabell over linjer per delstrekning, laget fra rutedataene.
- Kjøretid nå mot normalt og hvor køen står.
- Advarsel på bytter som trues av kø.

Ferdig når trafikkbildet for rv. 555 vises i appen og stemmer med faktiske passeringer.

### Fase 7: Android

- Android-bygg og test på en Android-telefon.

### Senere

- Avgangsvarsel med grenseverdi («57 går fra Grana om 6 min»). Krever en liten server for push til iPhone.
- Visning på låseskjermen.
- Automatisk gjenkjenning av buss og bytte med GPS.

## Rutenettet: kartlegging i to runder

Konsept foreslått av brukeren 28. november 2026, etter halvannen uke med appen i bruk. Ikke påbegynt. Fasene under er et forslag og skal godkjennes før noe bygges.

### Hvorfor

Brukerens ord: «jeg ser flere ganger at når jeg sitter på en buss og kan gå av flere steder, blir det i appen vist som helt forskjellige reiser, selv om det er å ta samme buss».

Sjekket mot loggen samme dag. Merket fra om bord-skjermen 27. november 07:30 (brukeren satt på 410 mot Frieda Fasmer) viste åtte kort. Fem av dem var den samme 23E-avgangen 07:33 fra Frieda Fasmer, og skilte seg bare på hvor brukeren gikk av (Dolvik terminal, Sandslivegen eller Kokstadskiftet) og hva som kom etterpå. De tre andre var to 24-avganger og én til. Det brukeren opplever, er altså nettopp «samme buss, ulikt sted å gå av», ikke en feil i dataene fra Entur.

Årsaken ligger i modellen: en etappe er et fast par av holdeplasser («23E fra Frieda Fasmer til Dolvik»), og et kort er ett siste kjøretøy. Appen vet ikke at 23E til Dolvik og 23E til Sandslivegen er samme buss som kjører videre. Kartleggingen arvet dette fra Enturs reiseforslag, som er ferdige reiser med faste byttepunkter.

### Konseptet

Brukerens ord: «vi kan prøve å ta kartleggingen i to runder, den første runden ser ikke appen på avgangstider, kun lag et vektorkart eller lignende av hvordan forskjellige bussruter går i terenget og hvilke tid de bruker, deretter vil jeg se på avgangstider langs de akuelle mulige kominasjonene vi har laget fra steg en».

**Runde 1: rutenettet, uten avgangstider.** Appen henter fra Entur hvordan hver linje kjører: holdeplassene i rekkefølge for hver retning og variant, kjøretiden mellom dem etter ruten, og traseen i terrenget. Byttepunktene er holdeplasser der to linjer møtes eller ligger i gangavstand fra hverandre. En reise er da en rekke av linjer («410, så 23E, så 51»), ikke en rekke av faste etapper. Hvor brukeren bytter, er ikke en del av reisen, men noe appen velger.

**Runde 2: avgangstidene langs kombinasjonene.** For hver linjerekke fra runde 1 slår appen opp avgangene og finner det beste byttepunktet akkurat nå. Går en buss forbi tre steder der neste linje kan tas, er det ett kort, og kortet viser stedet som gir best overgangstid.

### Hva det gir

- Samme buss er én reise, uansett hvor brukeren kan gå av.
- Om bord kan appen si at brukeren bør bli sittende til et senere byttepunkt når det er blitt bedre.
- Kartet kan tegne linjene, siden traseene er kjent.
- Runde 1 trenger bare å kjøres ved ruteendring.

### Det vanskelige

- **Avgrensning.** Uten avgangstider finnes det svært mange linjerekker mellom hjem og jobb. Det trengs en regel for hvilke som er aktuelle, for eksempel høyst fem kjøretøy (som i dag) og en øvre grense for kjøretid målt mot den raskeste rekken.
- **Varianter.** En linje kjører ikke samme trasé hele dagen, og noen avganger snur tidlig. Nettet må holde variantene fra hverandre.
- **Sjeldne linjer.** En rekke som er rask etter kjøretid, kan ha to avganger i døgnet. Runde 2 avgjør om den er brukbar akkurat nå.
- **Hva et kort er.** I dag er et kort ett siste kjøretøy. I den nye modellen må det avgjøres på nytt, se spørsmålene under.

### Avgjort

- Brukerens lagrede linjevalg og egne gangtider trenger ikke å overleve overgangen (28. november 2026: «mine linjevalg og gangtider trenger ikke å overleve»).
- **Runde 1 avgrenser nettet, og runde 2 søker i avgangene i nettet** i stedet for å liste linjerekker. Brukeren ble spurt «Skal runde 1 avgrense nettet, og runde 2 søke i avgangene i stedet for å liste rekker?» og svarte: «Ja, søk i nettet» (28. november 2026), etter funnene i fase 1 under.
- **Gangtid mellom plattformer på samme holdeplass regnes ikke.** Brukeren 28. november 2026: «gangtid mellom plattformer er svært liten, det trenger vi ikke ta hensyn til». Nettet holder seg derfor til holdeplasser, og et bytte på samme holdeplass koster bare minstetiden for et bytte.
- **Gange ved bytte regnes ikke inn i reisen, men vises.** Brukeren 28. november 2026, etter sammenligningen i fase 3: «problemet med enturs gangtid, er at når jeg har dårlig tid løper jeg og forflytter meg mye raskere enn tiden til entur oppgir, jeg vil ha reisekalkulasjonen ikke skal telle med gange, men at gangtid skal vises i liten skrift på overgangstiden». På Møhlenpris bruker han ca. 40 sekunder når han løper, mot Enturs 152. Overgangstiden er dermed hele tiden fra bussen er fremme til neste går, og gangtiden står ved siden av som opplysning. Visningen ble godkjent samme kveld: gangtiden står i liten skrift under overgangstiden, med et ikon av en person som går i stedet for ordet («ja, vis det slik, men i stedet for teksten gange, bruk et ikon av en person som går»), og blir gul når den er lengre enn overgangstiden. Da byttes ikonet også til en person som løper (brukeren senere samme kveld: «og når jeg må løpe, vis et ikon av en person som løper i stedet for en som går»). Gange mellom to ulike holdeplasser regnes fortsatt inn. Søket i nettet regner allerede slik. Dagens motor trekker fortsatt gangen fra; å endre den berører 72 tester og er ikke gjort.
- **Et kort er neste buss brukeren skal ta,** med den beste veien videre under. Brukeren ble spurt «Skal et kort være «neste buss du skal ta», med det beste videre under?» og svarte: «Ja, neste buss» (28. november 2026). De fem 23E-kortene fra 27. november blir da ett kort: 23E 07:33 fra Frieda Fasmer.

### Forslag til faser

1. **Utforsking.** Finne ut hva Entur gir om linjenes holdeplassrekkefølge, kjøretider, varianter og trasé, og hvor stort nettet blir for brukerens to adresser med ulike avgrensninger. Ingen endring i appen. Ferdig når tallene er lagt fram og avgrensningen er valgt.
2. **Runde 1.** Bygge nettet og lagre det. Ferdig når linjerekkene mellom hjem og jobb kan listes, og de dekker alle reisene brukeren faktisk har tatt (fra loggen).
3. **Runde 2 før avreise.** Ny motor for forsiden på nettet, kjørt ved siden av dagens motor. Ferdig når den gir like gode eller bedre kort enn dagens for de samme tidspunktene.
4. **Runde 2 om bord.** Samme for om bord, med valg av byttepunkt underveis. Ferdig når merket fra 27. november ville gitt ett kort per neste buss i stedet for fem.
5. **Bytte over.** Den gamle kartleggingen og de faste etappene fjernes, og skjermene for alternativer bygges om til å vise linjerekker.

### Fase 1: funn fra utforskingen (28. november 2026)

Gjort med skript mot Enturs reiseplanlegger, utenfor appen. Regnet for mandag 30. november 2026, fra Krokåsskiftet til jobbadressen, med holdeplasser innen 2 km fra jobben som mål, bytte til fots inntil 300 m, og ett minutt per bytte.

**Entur gir det runde 1 trenger.**

- Alle Skyss sine linjer med holdeplassrekkefølge for hver variant: 684 linjer og 4363 varianter, hentet på 10 sekunder (15 MB). Feltet er `line.journeyPatterns.quays`.
- Traseen i terrenget finnes (`pointsOnLink`), men er ikke hentet ennå.
- Kjøretider finnes bare som rutetider for en konkret avgang (`serviceJourney.passingTimes`). Én avgang per variant, for de 648 variantene i Bergensområdet som kjører den dagen, tok 12 sekunder.
- Linjene har få varianter: 2 til 8 for linjene brukeren bruker.

**Nettet dekker reisene brukeren har tatt.** Loggen viser 410, 24, 50E, 400, 23E, 57, 53, 56 og 1. Alle rekkene som ble prøvd, finnes i nettet.

**Raskeste rekke uten ventetid er 41 minutter:** 410, 23E, 51, 57. De ti raskeste går alle via 23E.

**Men 23E har fire avganger i døgnet.** Til sammenligning har 400 hundre, 50E 112 og linje 1 339. Kjøretid alene sier altså lite om hva som er brukbart.

**Antall linjerekker vokser fort med grensen:**

| Høyst kjøretøy | Innen 1,35 × raskeste (55 min) | 1,5 × (61 min) | 2,0 × (81 min) |
|---|---|---|---|
| 2 | 1 | 1 | 7 |
| 3 | 18 | 33 | 208 |
| 4 | 229 | 598 | 5083 |

Med fire kjøretøy og 2,0 × er det 86 ulike linjer; med 2,25 × er det 93 linjer, 10 621 rekker og 1705 holdeplasser.

**Reisene via sentrum ligger langt ute.** 400 så 50E er 86 minutter uten ventetid, altså 2,1 × raskeste, og 400 så linje 1 er 90 minutter. Det er reiser brukeren har lagret og bruker når ekspressene ikke går. En grense som tar dem med, tar også med over ti tusen rekker.

**Hva det betyr for konseptet.**

- Å liste linjerekker og slå opp avganger for hver av dem, slik konseptet først ble beskrevet, går ikke: det er for mange rekker så snart reisene via sentrum skal med.
- Runde 1 bør i stedet avgrense *nettet*: hvilke linjer og holdeplasser som er med. Runde 2 søker da i nettets avganger etter den reisen som er tidligst fremme for hver neste buss, uten å gå veien om ferdige rekker.
- Det krever at runde 2 har rutetidene for hele nettet. De kan hentes én gang i døgnet, og sanntid bare for bussene som inngår i reisene som vises. Hvor mye data det er, og hvor raskt telefonen søker i det, er ikke målt.
- Ikke sett på: tog (Vy) og gangtid fra dør til holdeplass hjemme. Tallet for avganger per døgn er talt per linje for begge retninger.

**Målt etterpå: datamengde og søketid for runde 2.**

- Rutetidene for et helt døgn for de 93 linjene: 6335 avganger og 156 000 passeringer. Enturs svar er 24,8 MB og tok 10,5 sekunder å hente fra utviklingsmaskinen. Pakket sammen til det appen trenger, er det 2,9 MB (0,7 MB komprimert).
- Ett søk etter tidligste ankomst fra Krokåsskiftet til jobben, i JavaScript på utviklingsmaskinen: 0,4 millisekunder. Å lese inn dataene tok 10 ms og å bygge søkestrukturen 45 ms. Telefonen er tregere, men det er god margin; dagens motor bruker 300–500 ms per oppdatering på telefonen.
- Søket fant reisene brukeren kjenner, og noen han ikke har lagret: 06:00 gir 410, 23E, 50E, 57 med ankomst 07:02; 07:30 gir 410 til Møhlenpris, 50E, 57 med ankomst 08:52; 06:30 gir en rekke via 460E, 600 og 53.
- Enturs svar er stort utpakket (25 MB), se rettelsen under for hva som går over nettet.
- **Rettet samme kveld: nedlastingen er ikke 25 MB.** Det var størrelsen utpakket. Entur komprimerer svaret, og over nettet går det 1,0 MB for et døgn (24 forespørsler, 6,3 sekunder). En slankere spørring, som henter holdeplassene én gang per variant og bare avgangstiden per holdeplass, går på 0,4 MB over nettet (6,6 MB utpakket, 12 forespørsler, 4,8 sekunder). Det er lite nok til å hentes daglig over mobilnett. Ikke sjekket: at telefonen faktisk ber om komprimert svar (det er vanlig oppførsel), og hvor lang tid utpakkingen av 6,6 MB tar der.
- Søket i målingen bruker bare rutetider. Sanntid, regelen om ett minutt på hvert bytte og kort per neste buss er ikke med.

**Forslag til avgrensning, ikke godkjent:** alle linjer som inngår i en rekke med høyst fire kjøretøy og høyst 2,25 × raskeste kjøretid (93 linjer). Da er alt brukeren har reist med, og det han har lagret.

### Fase 2: status 28. november 2026

Bygget, på grenen `fase-2-rutenett`: runde 1 i appen.

- `src/network/build.ts`: `buildNetwork()` henter alle variantene av Skyss- og Vy-linjene med holdeplassene deres (ca. 350 kB over nettet, 9 MB utpakket), kjøretidene for én avgang per variant i området, og velger linjene som fører fram.
- `src/network/delimit.ts`: avgrensningen. Den lister ikke rekkene. For hvert antall kjøretøy regner den ut hvor tidlig hver holdeplass kan nås og hvor mye som gjenstår derfra, og en linje er med når det å gå på og av den et sted passer mellom de to innenfor grensen.
- Grensene er de foreslåtte (`DEFAULT_LIMITS`): høyst fire kjøretøy, 2,25 × raskeste, bytte til fots inntil 300 m, ett minutt per bytte, holdeplasser innen 2 km fra adressen.
- Nettet lagres (`src/storage/network.ts`) og vises på skjermen «Rutenett», som åpnes fra alternativskjermen. Ingenting bruker nettet til kortene ennå.

Kjørt mot Entur fra utviklingsmaskinen: 94 linjer, 510 varianter, 1770 holdeplasser, 0,62 MB lagret, 6,3 sekunder. Raskest til jobb uten venting 41 minutter, fra jobb 34. Det er de samme 93 linjene som utforskingen fant for veien til jobb, pluss linje 459 for veien hjem.

Underveis: Enturs søk etter holdeplasser i et område mangler omtrent hundre av holdeplassene linjene faktisk stopper på rundt Bergen. Med det søket ble nettet 69 linjer. Posisjonene hentes derfor sammen med linjene.

Ikke gjort: traseene i terrenget (`pointsOnLink`), tog er hentet men ikke sett på, gangtid fra døren hjemme, og bygging på telefonen er ikke prøvd. Enturs egne gangtider er ikke brukt; gange er regnet fra luftlinje.

### Fase 3: status 28. november 2026

Påbegynt, på grenen `fase-3-sok`. Bygget: søket i nettet etter rutetid, og en sammenligning med dagens motor. Forsiden bruker fortsatt dagens motor.

- `src/network/timetable.ts`: `fetchTimetable` henter et døgns rutetider for nettets linjer (holdeplassene én gang per variant, én avgangstid per holdeplass).
- `src/network/search.ts`: `nextBusCards` gir ett kort per buss brukeren kan gå på den neste timen, hvert med veien videre som er tidligst fremme. Søket går én gang gjennom avgangene i rekkefølge. Et bytte krever minst ett minutt, etter gange inntil 300 m til en annen holdeplass. `worthShowing` setter til side kort som et annet kort slår, som på forsiden.
- `src/network/compare.ts` og knappen «Sammenlign med dagens motor» på Rutenett-skjermen kjører begge motorene på samme tidspunkt. Dagens motor måles på kortene der hvert bytte har minst ett minutt, siden søket ikke tar knappere bytter.

Sammenligning for mandag 30. november, etter rutetid, tidligst fremme:

| Til jobb | Dagens | Nettet | | Fra jobb | Dagens | Nettet |
|---|---|---|---|---|---|---|
| 06:00 | 07:01 | 07:01 | | 14:30 | 15:55 | 15:55 |
| 06:30 | 08:01 | 07:47 | | 15:00 | 16:15 | 16:15 |
| 07:00 | 08:15 | 08:12 | | 15:30 | 17:07 | 17:07 |
| 07:30 | 09:10 | 08:51 | | 16:00 | 17:27 | 17:27 |
| 08:00 | 09:11 | 09:11 | | 16:30 | 18:07 | 18:07 |
| 08:30 | 10:25 | 10:12 | | 17:00 | 18:47 | 18:27 |
| 09:00 | 10:45 | 10:25 | | 17:30 | 19:07 | 19:07 |

Nettet er aldri senere fremme, og tidligere i seks av fjorten tilfeller. Det gir også færre kort: 4 til 8 mot 3 til 20.

**Men sammenligningen er ikke rettferdig på ett punkt.** Dagens motor regner med gangtid ved bytter slik Entur anslår den: 183 sekunder på Bergen busstasjon, 90 på Lagunen terminal, 152 over veien på Møhlenpris. Søket i nettet regner null gange på samme holdeplass og tar bytter med ett minutt, etter brukerens ord om at gangtid mellom plattformer ikke trenger å regnes. Flere av seirene bygger på slike bytter: 06:30 har tre bytter på rad med 1:00 og ingen gange (460E til 600 på Bergen busstasjon 07:09–07:10). Om de holder i virkeligheten, er ikke prøvd.

Første kjøring målte dagens motor på alle kort, også dem med bytter under ett minutt. Da så nettet dårligere ut i fire tilfeller; det var kort brukeren neppe ville rukket.

**Lagt til samme kveld, på grenen `fase-3-sanntid`:**

- Sanntid i søket (`src/network/realtime.ts`, `src/network/plan.ts`): `planInNetwork` søker først på rutetidene, henter så Enturs prognose for bussene i kortene som vises, og søker på nytt, to ganger. En forsinket buss flytter dermed kortene, og en innstilt buss faller ut. En buss som ikke er i noe vist kort, står på rutetiden.
- Kortene fra søket gjøres om til appens egne kort (`src/network/cards.ts`), så de tegnes likt uansett motor.
- Skjermen «Ny forside, forhåndsvisning» (`src/app/neste-buss.tsx`), åpnet fra Rutenett-skjermen: ett kort per buss brukeren kan gå på den neste timen. Et trykk gjør ingenting ennå. Nederst står tiden søket, sanntiden og rutetidene tok, og det samme logges som `network_planned`.
- Sett i nettleseren lørdag kveld, fra jobb: 2 kort og 17 bak «Vis flere»; søk 64 ms, sanntid 88 ms for 5 busser, rutetider 2 sekunder første gang (3964 avganger en lørdag).

Kjente mangler i forhåndsvisningen: plattform og Enturs gangtid ved bytte vises ikke, siden nettet ikke har dem. En gange mellom to holdeplasser med samme navn står som «fra Bergen busstasjon til Bergen busstasjon». Rutetidene hentes for dagens dato, så en tur som startet før midnatt, er ikke med etter midnatt. «Rekker du den ikke», busser som nettopp har gått, og regelen om at kort blir stående, er ikke med.

Ikke gjort: hastighet på telefonen (måles når brukeren åpner forhåndsvisningen), og å la forsiden bruke søket. Om bord på nettet kom i fase 4, se under.

### Fase 4: status 29. november 2026

Bygget, på grenen `fase-4-om-bord-nett`: om bord på rutenettet. Ikke committet. Hva som ble avgjort og valgt underveis, står i [design/om-bord.md](design/om-bord.md), «Om bord på rutenettet».

- `src/network/onboard.ts`: `planOnBoardInNetwork`, ren logikk. Fra bussen brukeren er på, slik Entur følger den, gir den ett kort per buss han kan bytte til på en holdeplass foran, hvert med veien videre fra søket (`earliestWith`), og kortet for å bli sittende og gå. Byttestedet velges av søket. Planen, «hold på planen», røde kort med minnet om oppgitte bytter, «Rekker du den ikke» og 30-minuttersgrensen er overført fra `src/onboard/follow.ts`.
- `src/network/follow.ts`: `followInNetwork` henter turen fra Entur, søker på rutetidene, henter prognosen for bussene i kortene som vises, og søker på nytt, to ganger.
- `src/network/boarding.ts`: bussene som går fra holdeplassen brukeren venter på, for velgeren «Gå om bord».
- Økten (`src/onboard/session.ts`) har fått et felt for hvilken motor som planlegger. Spørsmålene, «Jeg har gått av», ventetilstanden, turloggen og skjermen er de samme for begge motorene, siden planen har samme form.
- Et trykk på et kort i forhåndsvisningen (`src/app/neste-buss.tsx`) starter om bord på nettet. Dagens forside starter fortsatt om bord på de lagrede alternativene.
- Merket fra 27. november er en test (`src/network/__tests__/onboard.test.ts`): 410 mot Frieda Fasmer, en 23E som kan forlates tre steder, to 24 og én til gir fire kort, ett per neste buss, mot åtte før.

Avgjort av brukeren underveis: kort som et annet kort slår, ligger bak «Vis flere», og ved lik overgangstid flere steder sier kortet den første holdeplassen.

Sett i nettleseren natt til søndag 29. november ca. 00:55–01:15, 375 px bred, mot Entur, med busser som faktisk var underveis:

- Om bord på linje 12 fra Bergen busstasjon (til jobb): 3 kort, ett per bybane fra Florida (01:06, 01:21, 01:36), og 31 bak «Vis flere». Kortene sto like over 22 oppdateringer, og planen ble holdt hele veien.
- Da bussen var på Florida, kom «Gikk du av på Florida?». Ja ga «Du venter på Florida» med de samme tre bybanene.
- «Gå om bord» listet det som går fra Florida og Nygård (bybanen begge veier og linje 12, med den som nettopp hadde passert). Valget av bybanen 01:06 ga «Du er på 1 mot Bergen lufthavn», og planen fulgte med.
- «Jeg har gått av» etter Danmarks plass ga «Du venter på Danmarks plass» med neste bybane som plan.
- På en bybane som var fremme på Bergen lufthavn 01:13, kom «Gikk du av på Bergen lufthavn?». Ja avsluttet reisen og gikk til forsiden.
- En oppdatering tok 220–430 ms på utviklingsmaskinen (søk 55–130 ms, prognoser ca. 180 ms for 2–15 busser), med enkelte opp mot 760 ms. Den første etter at appen er lastet, tok 1,9 sekunder, siden rutetidene for døgnet da hentes.
- Turloggen hadde hendelsene i rekkefølge: om bord, gått av, byttet.

Prøven fant én feil, som er rettet: kort som går av tidligere enn kortet for å bli sittende og er fremme senere, ble ikke regnet som slått.

Om bord ble startet rett i økten, ikke ved trykk på et kort: forhåndsvisningen hadde ingen kort om natten. Trykket er koblet og typesjekket, men ikke prøvd. Nettet ble bygget på nytt på port 8082, siden lagringen der er en annen enn på 8081.

Ikke gjort og ikke prøvd: telefon, rushtid, en start fra et kort i forhåndsvisningen, «Er du på {linje} nå?» mot Entur (dekket av en test), og røde kort mot Entur (ingen bytter var knappe om natten). Dagens motor er ikke fjernet.

Kjente mangler: forhåndsvisningen henter rutetidene for dagens dato, så etter midnatt finner den ikke nattens busser, som hører til døgnet før. Om bord har ikke den mangelen, siden rutetidene der følger datoen bussen startet. Plattform vises bare for busser som er slått opp hos Entur, og Enturs gangtid mellom plattformer er ikke med. I velgeren er «mot …» siste holdeplass på turen, ikke skiltet (linje 12 sto som «Mannsverk garasje», mens skiltet sa «Lægdene - Montana»).

### Ønsket 28. november 2026: bare den nye motoren, og reise fra A til B

Brukerens ord: «jeg vil også planlege en reise fra a til b, en "on off" reise, deaktivere dagens motor, og kun bruke den nye motoren vår for å kalkulere reiser».

Forslag til rekkefølge, ikke godkjent:

1. **Om bord på nettet** (fase 4 over). Bygget 29. november 2026, se statusen over. Måtte komme først: et trykk på et kort fra søket starter i dag om bord på de lagrede alternativene, som ikke kjenner bussene søket finner.
2. **Forsiden, velgeren og kartet over på nettet.** Bygget 29. november 2026, se «Steg 2» under. Forhåndsvisningen er blitt forsiden.
3. **Reise fra A til B.** Skissert, godkjent og bygget 29. november 2026, se «Steg 3» under og [design/a-til-b.md](design/a-til-b.md): et tredje valg «Annen» på forsiden, med adresser og holdeplasser i begge ender. En skjerm der brukeren velger to holdeplasser eller adresser. Nettet bygges for det paret (`buildNetwork` tar allerede to vilkårlige steder; ca. seks sekunder) og søkes i som ellers.
4. **Rydde bort dagens motor:** kartleggingen, alternativskjermene, «Bygg selv», de lagrede alternativene og motoren i `src/engine`. Gjort 29. november 2026, se «Steg 4» under.

### Steg 2: forsiden, velgeren og kartet på rutenettet (29. november 2026)

Bygget på grenen `forside-pa-rutenettet`. Ikke committet. Reglene står i [design/for-avreise.md](design/for-avreise.md), «Forsiden på rutenettet», med valgene som er mine merket.

- `src/network/front.ts`: `planFrontPage`, ren logikk. Ett kort per buss brukeren kan gå på, med reglene fra dagens forside: kortet står til bussen har gått, «passert» i fem minutter, kort som blir stående i gult og rødt, beste kort øverst, og kort et annet slår bak «Vis flere». Rangeringen og regelen for tapte bytter er de samme funksjonene som dagens motor bruker (`cardsBestFirst`, `hideBeaten`, `transfersThatMayBeCaught`).
- `src/network/plan.ts`: `planInNetwork` henter sanntid for bussene i kortene som vises, og for inntil 20 busser som etter rutetiden gikk de siste ti minuttene og kan være forsinket.
- **Etter midnatt:** rutetidene for døgnet før hentes også før klokken 05, og for døgnet etter når en reise kan gå over midnatt (fra klokken 21). Turene flyttes inn i samme tidsregning og beholder sin egen dato (`joinTimetables`), så om bord følger nattbussen på riktig døgn.
- **Samme avgang to ganger hos Entur** er ett kort. Funnet i prøven: nattbussen 400 fra Krokåsskiftet sto som to turer med samme rutetid, og ga to like kort.
- `src/app/index.tsx` er forsiden på nettet. Den gamle ligger i `src/app/gammel-forside.tsx` og åpnes fra tannhjulet som «Gammel forside». `src/app/neste-buss.tsx` og «Forhåndsvis ny forside» er fjernet.
- Velgeren (`src/app/ga-om-bord.tsx`) leser alltid fra nettet: bussene i forsidens kort før en reise, og bussene fra holdeplassen mens brukeren venter.
- Kartet (`src/hooks/use-vehicle-map.ts`) viser linjene i forsidens kort for reisetypen forsiden sto på, de bak «Vis flere» og de som nettopp har passert medregnet.
- Merket fra forsiden sier nå hvilken motor som laget kortene (`engine`).

Sett i nettleseren natt til søndag 29. november ca. 01:36–01:45, 375 px bred, mot Entur:

- Til jobb: ett kort, nattbussen 400 fra Krokåsskiftet 01:57 med sanntid. Turen hører til 28. november og ble funnet etter midnatt. Dagens motor (Gammel forside) viste «Ingen reiser akkurat nå».
- Fra jobb: 3 kort og 11 bak «Vis flere». Bybanen 01:41 fra Bergen lufthavn sto som «Avgang Bergen lufthavn» med gul gangtid og løpe-ikon da gangen dit var lengre enn tiden igjen, og gikk over til neste holdeplass innen rekkevidde (Kokstadflaten 01:42) da den hadde gått.
- Et trykk på kortet startet om bord på nettet: «Du er på 1 mot Bergen sentrum» med kort videre. Tilbake på forsiden sto «Tilbake til reisen».
- «Gå om bord» listet bybanene fra Bergen lufthavn og Kokstadflaten.
- Kartet (som liste i nettleseren) viste fire busser på 50E og 400, ikke hele nettet.
- Prøvd på port 8082, der lagringen er en annen enn på 8081. Ingenting er lagret eller endret der.

Ikke prøvd: telefon, rushtid, et kort med «passert» mot Entur (banen var fortsatt innen rekkevidde av jobben da prøven sluttet), røde kort mot Entur, forsiden uten rutenett, og kartet på telefon. «Passert» og røde kort er dekket av tester; skjermen uten rutenett og kartet er det ikke.

Kjente mangler:

- Om natten gir søket kort med flere timers venting (400 til Ravnanger, så 210 minutter til første buss om morgenen). Forsiden har ingen grense for hvor lenge en reise kan vare.
- Jobben har holdeplasser innen 2 km som start. En buss står derfor som kort til den har gått fra den siste av dem, og blir først da «passert». Hjemme er Krokåsskiftet eneste start. I prøven sto bybanen 01:41 øverst som «Avgang Kokstadflaten», så «Birkelandsskiftet terminal», så «Kokstad», med et halvt minutt igjen og 17 til 31 minutters gange, altså et kort brukeren ikke rekker. Det sto øverst fordi alle byttene i det er grønne, og kortet han rakk, hadde et bytte på 1:03.
- Om bord viste tre nesten like kort for samme 400-avgang (to turer hos Entur med samme rutetid). Forsiden slår dem sammen; om bord gjør det bare for bussen brukeren sitter på.
- Et bytte som første gang sees som tapt, vises ikke, se designnotatet.
- `src/engine/` brukes fortsatt av nettmotoren for kortenes form, rangeringen og regelen for tapte bytter. Det må flyttes før steg 4 fjerner mappen.

### Steg 3: reise fra A til B (29. november 2026)

Bygget på grenen `reise-a-til-b`. Ikke committet. Reglene, målingene og valgene som er mine, står i [design/a-til-b.md](design/a-til-b.md).

- `src/network/one-off.ts`: når nettet som finnes, kan brukes for en reise, og «Sist brukt». Ren logikk.
- `src/network/trip.ts`: hvor en reise i nettet starter og slutter. `TripId` er reisetypene og `oneOff`; nettet for en engangsreise bærer stedene sine selv (`Network.ends`).
- `buildNetwork` tar `ends` for en engangsreise og finner delene av en holdeplass (`resolveStop`).
- `src/storage/one-off.ts`: lagres som `one-off-network:v1` og `recent-places:v1`. `network:v1` skrives aldri herfra.
- `searchPlaces` i `src/entur/stops.ts` gir holdeplasser og adresser. `src/location/position.ts` leser posisjonen.
- `src/hooks/use-one-off.ts` og `src/components/place-fields.tsx`: søket og feltene. Forsiden, velgeren, kartet og om bord tar reisen `oneOff`.

Sett i nettleseren 29. november 2026 ca. 15:15–15:25, 375 px bred, mot Entur, på port 8082:

- «Annen» fikk plass ved siden av «Til jobb» og «Fra jobb», med kartknappen og tannhjulet.
- Torgallmenningen 8 til Åsane terminal: forslag mens det ble skrevet, «Finner linjene mellom stedene…», og kort med sanntid og «Vis flere».
- Byttet om stedene: kort med en gang, uten ny bygging.
- Et trykk på kortet for linje 4 startet om bord: «Du er på 4 mot Hesjaholtet», fremme Torgallmenningen 8. Et nytt søk underveis endret ikke turen.
- «Gå om bord» og kartet (som liste i nettleseren) viste bussene for engangsreisen.
- Omlasting: siste reise sto der. Bergen busstasjon ble funnet som tre stoppesteder. En reise uten vei, Entur nede og «Prøv igjen» ga meldingene sine.
- `network:v1` og `alternatives:v4` på 8082 var uendret etter prøven. 8081 ble ikke rørt.
- «Min posisjon» ble bare prøvd med en simulert posisjon i nettleseren: forhåndsvalgt, flyttet mer enn 500 m, uten tilgang, og tilgang uten svar.

Ikke prøvd: telefon, ekte posisjon og spørsmålet om tilgang, kartet på telefon, tastaturet over feltene, rushtid, en reise fulgt om bord til den er fremme, og «Gå om bord» mens man venter på en holdeplass i en engangsreise.

Kjente mangler:

- Kortet øverst kan være et brukeren ikke rekker: fra Torgallmenningen 8 sto linje 4 fra Skutevikstorget øverst med 0:05 igjen og 18:46 gange. Det er samme mangel som i steg 2, men merkes mer fra en adresse i sentrum, der det er mange holdeplasser innen 2 km.
- Om bord mot sentrum gir mange nesten like kort (113 bak «Vis flere» i prøven).
- Stedsøket gir også holdeplasser i resten av Vestland som Skyss ikke kjører til. De gir «Fant ingen vei mellom stedene.»
- Rydding i steg 4: det gamle navnet `fastestSeconds.toWork` betyr fra–til i nettet for en engangsreise.

### Steg 4: den gamle motoren er fjernet (29. november 2026)

Gjort på grenen `fjern-gammel-motor`. Ikke committet. Appen regner nå bare reiser med søket i rutenettet (`src/network/`). Oppførselen er ikke endret: det som er fjernet, var det ingen vei til fra forsiden lenger, bortsett fra bak tannhjulet.

**Fjernet:**

- `src/engine/`: den gamle motoren (veiene gjennom de lagrede alternativene, avgangene per etappe, turene langs veiene, planen for forsiden og velgeren).
- `src/mapping/`: kartleggingen av alternativer mot Enturs reisesøk.
- Skjermene `alternativer`, `alternativ`, `etappe`, `bygg` («Bygg selv»), `kartlegging` og `gammel-forside`, med `src/components/stop-search.tsx` og holdeplassøket `searchStops`.
- `src/storage/alternatives.ts` og `src/storage/mapping-settings.ts`, `src/model/network.ts`, `src/model/walks.ts`, `src/hooks/use-trip-plan.ts`, og typene for etapper, alternativer og gangtid mellom plattformer i `src/model/types.ts`.
- Den gamle om bord-planleggeren i `src/onboard/follow.ts` (`planOnBoard`, `followVehicle`) og det den brukte i `src/onboard/vehicle.ts`.
- `src/network/compare.ts` og knappen «Sammenlign med dagens motor» på Rutenett-skjermen. Det er ingen motor å sammenligne med.
- Valget av motor i om bord-økten (`Engine`, `session.engine`, `plan.engine`). `startSession` og `onBoardStore.start` tar ikke lenger motoren.

**Flyttet:**

| Hva | Fra | Til |
|---|---|---|
| Kortenes form (`PlannedTrip`, `TripCard`, `RideRow`, `Transfer` …) og rangeringen (`rankTrips`, `cardsOf`, `cardsBestFirst`, `beats`, `hideBeaten`, `holdsWithMargin`, `isComfortable`) | `src/engine/trips.ts` | `src/core/trips.ts` |
| `keepsTimetable` (bybane og båt holder rutetiden) | `src/engine/rides.ts` | `src/core/trips.ts` |
| Regelen for tapte bytter og minnet om dem (`transfersThatMayBeCaught`, `TransferMemory`, `transferKey`, `transfersOf`) | `src/engine/transfers.ts` | `src/network/transfers.ts` |
| Velgerens typer (`BoardingChoice`, `BoardingStop`, `BOARDING_AHEAD_SECONDS`) | `src/engine/boarding.ts` | `src/core/boarding.ts` |
| `lineIdsFor` (linjenes id-er hos Entur, slått opp én gang) | `src/engine/plan.ts` | `src/entur/calls.ts` |
| `sortLines` | `src/mapping/pattern.ts` | `src/network/build.ts` |
| `TICKET_AUTHORITIES` | `src/mapping/query.ts` | `src/config.ts` |
| Testdata for anløp (`journey`, `at`, `stop`) | `src/engine/__fixtures__/calls.ts` | `src/entur/__fixtures__/calls.ts` |

`src/onboard/follow.ts` har igjen planens form (`OnBoardPlan`, `PlanMemory`), `cardsAroundPlan`, `heldFrom`, `planHolds` og `reportingTwin`, som rutenettet bruker.

**Testene:** 31 suiter og 462 tester, mot 42 og 839 før. Det som er borte, er testene av koden som er fjernet. Testene for det som er flyttet, er med:

- Rangeringen testes i `src/core/__tests__/trips.test.ts` med de samme tilfellene som før. Turene bygges nå for hånd i testen, ikke av den gamle motoren. Tilfellene som handlet om hva den gamle motoren regnet som ett kort (siste buss før veien til adressen), er ikke med.
- Regelen for tapte bytter har fått en egen test (`src/network/__tests__/transfers.test.ts`). Før var den bare prøvd gjennom motorene.
- Testene for om bord-økten, lageret, «Jeg har gått av», turloggen og merkene laget planene sine med den gamle motoren. De lager dem nå med søket i rutenettet (`src/onboard/__fixtures__/network.ts`). Lageret, «Jeg har gått av» og merkene gikk uten endring. I økten og turloggen er forventningene endret der rutenettet er annerledes: ett kort per buss å bytte til, ingen gangtid mellom plattformer på samme holdeplass (0 mot 152 sekunder), og gangen mellom to holdeplasser regnet fra avstanden.
- `reportingTwin` (samme avgang to ganger hos Entur) testes direkte i `src/onboard/__tests__/follow.test.ts`.

**Mine valg:**

- **Tannhjulet går rett til Rutenett.** Det var den eneste skjermen som sto igjen bak det.
- **`alternatives:v4` og `mapping-settings:v1` slettes ikke fra telefonen.** Appen leser dem ikke lenger, og de ligger igjen (ca. 60 kB i nettleseren på utviklingsmaskinen). Det er det enkleste, det krever ingen kode ved oppstart, og en eldre versjon av appen finner alternativene sine om den skulle bli lagt inn igjen.
- **Om bord-økten lagres ikke på telefonen**, bare i minnet mens appen er åpen. Det finnes derfor ingen lagret økt fra den gamle motoren å forkaste.
- **Loggen:** merker og `vehicle_followed` har fortsatt feltet `engine: 'network'`, så de kan leses sammen med dem fra før. `trips_planned` og `engines_compared` sendes ikke lenger.
- **«Ingen lagrede reiser videre fra …»** er borte som tekst. Om bord har siden steg 1 sagt «Ingen reiser videre fra …».

Sett i nettleseren søndag 29. november 2026 ca. 17:30–17:40, 375 px bred, mot Entur, på port 8081:

- Fra jobb: 4 kort med sanntid og 26 bak «Vis flere». Til jobb: 3 kort og 4 bak «Vis flere». Annen: den lagrede reisen (C. Sundts gate → Tertneskrysset) med kort.
- Tannhjulet åpnet Rutenett, uten sammenligningsknappen. Kartet (som liste i nettleseren) viste tolv busser på 50E, 51, 53, 400 og 600.
- «Gå om bord» listet bussene fra Ådlandsflaten, Bergen lufthavn, Kokstadflaten, Birkelandsskiftet terminal og Kokstad, med én som «passert». Valget av bybanen ga «Du er på 1 mot Bergen sentrum» med kort, som sto like etter en oppdatering.
- Et trykk på øverste kort på forsiden ga det samme, og forsiden viste «Tilbake til reisen» etterpå.
- De gamle adressene (`/alternativer`) finnes ikke lenger.
- `network:v1`, `one-off-network:v1`, `recent-places:v1`, `alternatives:v4` og `mapping-settings:v1` var uendret etter prøven (samme lengde og sjekksum). Ingen feil i konsollen. Ingen merker ble sendt.

Ikke prøvd: telefon, et nytt søk under «Annen» og «Bygg på nytt» (begge skriver til lageret, som ikke skulle røres), velgeren mens man venter på en holdeplass, spørsmålene om bord («Gikk du av …», «Er du på …»), «Jeg har gått av», og kartet på telefon. Spørsmålene og «Jeg har gått av» er dekket av tester.

Står igjen:

- De kjente manglene fra steg 2 og 3 er ikke rørt.
- `src/entur/departures.ts` og `src/hooks/use-departures.ts` (avgangstavlen fra fase 2) hadde ingen bruker før dette steget heller, og ligger igjen. Det samme gjelder holdeplassene i `STOPS` i `src/config.ts` som ingen bruker.
- Navnet `fastestSeconds.toWork` betyr fortsatt fra–til for en engangsreise. Det er lagret i `network:v1` og `one-off-network:v1`, så et nytt navn krever at de lagrede nettene leses om.
- Designnotatene i `docs/design/` og fasene over beskriver fortsatt alternativene og kartleggingen slik de var. De er historikk og er ikke skrevet om.

### Kjente svakheter rettet (29. november 2026)

Gjort på grenen `rett-svakheter` (fra `main` `0c1afd0`). Ikke committet. Ni punkter, med brukerens svar der han ble spurt. 33 suiter og 497 tester, mot 31 og 462.

**1. Gangtid fra telefonens posisjon.** Brukerens ord: «vis den, bruk gps posisjonen til telefonen for å vurdere hvor lang gåtid det er igjen, poenget med å spare den var å ikke ta bort reiser jeg var på vei til».

- `startOf` (`src/network/trip.ts`) regner gangen til hver startholdeplass fra posisjonen når den er kjent og brukeren er der reisen starter: innen 2 km fra adressen, eller fra holdeplassen når reisen starter på en holdeplass (hjemme). Ellers, og uten posisjon eller tilgang, er alt som før.
- Posisjonen leses i `positionForWalk` (`src/location/position.ts`) ved hver oppdatering av forsiden og velgeren. Kortene venter høyst 1,5 sekunder på den. Den ligger bare i minnet, og logges og sendes ikke.
- *Mine valg:* Et kort der gangen fra posisjonen er lengre enn tiden som er igjen, vises fortsatt, men under kortene man rekker, med gul gangtid og løpefigur som før. Holdeplassene er de samme som fra adressen; holdeplasser nær posisjonen, men utenfor adressens 2 km, kommer ikke med. Under 60 sekunders gange regnes som at man står på holdeplassen. Kortet sier «Gå fra min posisjon». En posisjon som er mer unøyaktig enn 150 m, brukes ikke. Forsiden spør nå om tilgang til posisjonen første gang den åpnes, ikke bare «Annen». I et merke fra et kort som starter på posisjonen, er gangen dit og «gå»-tiden utelatt.

**2. Nattkort.** Et kort vises ikke når reisen varer mer enn dobbelt så lenge som den raskeste som finnes nå, og minst 30 minutter mer (`TOO_LONG_FACTOR`, `TOO_LONG_SECONDS` i `src/network/front.ts`). Det første kortet vises alltid. Gjelder forsiden og engangsreisen. *Mine valg:* varigheten regnes fra nå for et kort man burde ha gått til, ellers fra når man må gå. Kortet ligger heller ikke bak «Vis flere», men bussen står fortsatt i «Gå om bord». «Raskeste» er den korteste blant kortene nå, ikke nettets raskeste vei uten venting.

**3. «passert».** Årsaken: et kort ble boardet på den holdeplassen innen rekkevidde som bussen ennå ikke hadde gått fra, og bussen var først passert når den hadde gått fra alle. Nå boardes bussen der brukeren kan gå senest hjemmefra, blant alle holdeplassene innen rekkevidde, og er passert når den har gått derfra (`boardingPoints` i `src/network/search.ts`). For hver holdeplass etter den måtte brukeren uansett ha gått enda tidligere.

**4. Tapt bytte ved første blikk.** Et bytte som mangler inntil 1:00, vises nå i rødt også første gang det sees. På forsiden gjelder det når ingen vei har ett minutt på hvert bytte (som i den gamle motoren); om bord gjelder det byttene etter det første. Et bytte som er oppgitt, tas ikke igjen før det rekkes.

**5. Samme avgang to ganger om bord.** Om bord og velgeren på en holdeplass slår dem sammen som forsiden (`oneOfEachRun` i `src/network/timetable.ts`): turen som melder sanntid, og begge spørres om.

**6. Skiltet.** Prognosen fra Entur henter nå `destinationDisplay`, og velgeren, kortene og overskriften om bord viser skiltet der bussen boardes. En buss uten oppslått prognose står med siste holdeplass som før; velgeren slår opp alle bussene den lister.

**7. Merker fra en engangsreise** sender bare at merket ble laget, reisetypen, skjermen og overgangstidene per kort. Ingen linjer, klokkeslett, datoer, holdeplasser eller turer. Teksten og kategorien følger som før i `mark_noted`.

**8. Avbrutte kall.** Årsaken: på iPhone kaster `fetch` en vanlig `Error` («Fetch request has been canceled») ved avbrudd, ikke `AbortError`, så de ble logget som feil (`stop_calls`, `stop_search`, `vehicle_positions`, `network_expected`). `isAborted` (`src/entur/client.ts`) spør nå signalet først. I tillegg: rutetidene for døgnet deles mellom skjermene, og ble avbrutt sammen med den skjermen som spurte først. En annen skjerm som ventet på samme svar, fikk da en feil («Fikk ikke oppdatert fra Entur»). De hentes nå uten den enes signal.

**9. Merket «Tidene henger»** (27. november kl. 07:28, om bord, til jobb, kategori «Treg app»). Funnet i PostHog:

- Brukeren hadde gått av 410 på Frieda Fasmer kl. 07:23:34 og ventet der. Appen oppdaterte hvert 20. sekund hele tiden, uten feil, og planen var 1,5 sekunder gammel da merket ble laget. Oppdateringen hang altså ikke.
- Kortet viste 23E med overgangstid 9:32, regnet fra da han gikk av. Da merket ble laget, var det 4:26 igjen til bussen gikk. To minutter senere viste kortet 9:57. Tallet sto stille eller økte mens han ventet.
- Rettet: mens brukeren venter på en holdeplass, viser første rad hvor lenge det er til bussen går, og teller ned hvert sekund (`cardLines` med `waiting`, `src/hooks/use-now.ts`). Reglene for planen er ikke endret.
- *Hvor sikker:* at tallet sto stille, er sikkert fra loggen. At det var dette brukeren mente, er min tolkning. Appen hadde vært i bakgrunnen 07:25:23–07:27:06 og 07:28:00–07:28:19, og hentet nytt med en gang den kom fram begge ganger.

Sett i nettleseren søndag 29. november 2026 ca. 18:30–18:40, 375 px bred, mot Entur, på port 8081:

- Til jobb, Fra jobb og Annen viste kort. Uten posisjon var kortene som før.
- Med en simulert posisjon på Bryggen under «Annen» sto kortene som «Avgang Bryggen» uten gange, 950 fra Bergen busstasjon (2:49 igjen, 21:03 gange) lå nederst blant kortene i stedet for øverst, og et kort fra Bradbenken sa «Gå fra min posisjon».
- «Gå om bord» viste skiltet: bybanen som «Bergen sentrum» (siste holdeplass er Byparken) og 53 som «Hjellestad-Milde». Linje 12 ble slått opp hos Entur: skiltet er «Lægdene - Montana», siste holdeplass «Mannsverk garasje».
- Om bord på bybanen: kort med bytter i rødt på −0:57 og −1:00 ved første blikk, med «Rekker du den ikke». «Jeg har gått av» ga «Du venter på Kokstadflaten», og tiden til neste bane gikk fra 8:52 til 8:45 på sju sekunder.
- `network:v1`, `one-off-network:v1` og `recent-places:v1` var uendret etter prøven (samme lengde og sjekksum). Ingen feil i konsollen. Ingen merker ble sendt.

Ikke prøvd: telefon, ekte posisjon og spørsmålet om tilgang på forsiden, «passert» fra jobb mot Entur over tid, nattkortene om natten, samme avgang to ganger mot Entur, et merke fra en engangsreise (ingen merker skulle sendes), og avbrutte kall på iPhone. Alt dette er dekket av tester, men ikke sett.

Står igjen:

- Uten posisjon kan kortet øverst fortsatt være et brukeren ikke rekker (sett: 950 med 3:19 igjen og 24:46 gange). Det er som avtalt, men nettleseren på utviklingsmaskinen har ingen posisjon.
- Regelen i punkt 4 gir flere røde kort om bord om kvelden, der mange bytter mangler under ett minutt.
- Tiden til første buss på forsiden oppdateres bare hvert 30. sekund. Den kan telle ned hvert sekund som om bord, om brukeren vil.
- Om bord mot sentrum gir fortsatt svært mange kort bak «Vis flere» (135 i prøven).
- Gangtiden er luftlinje ganger 1,3 i 1,25 m/s. Et kort med litt lengre gange enn tid rangeres ned selv om det rekkes med raske skritt.

### Reisen i kartet (29. november 2026)

Bygget på grenen `reisen-i-kartet` (fra `main` `9b7c384`). Ikke committet. Reglene og valgene står i [design/kart.md](design/kart.md), «Reisen i kartet».

- Et trykk på et kort, på forsiden og om bord, åpner reisen i kartet (`src/app/reise.tsx`) i stedet for å starte om bord. «Gå om bord» nederst på kartet gjør det trykket gjorde før.
- `src/core/trip-map.ts`: ren logikk. Reisens busser blant dem som melder posisjon, utsnittet av veien mellom to holdeplasser, tilbakefall til rette streker fra rutenettet, holdeplassene, og teksten om busser som ikke vises.
- `src/entur/geometry.ts`: veien for hver tur fra reiseplanleggeren (`journeyPattern.stopToStopGeometries`), alle reisens turer i ett kall.
- `src/hooks/use-trip-map.ts`: kortet som vises (holdt i minnet), veien hentet én gang, og bussenes posisjon hvert 15. sekund.
- `src/components/vehicle-map.tsx`: streker (`Polyline`), utsnitt rundt gitte punkter og holdeplasser med navn. Markøren for bussen er ikke endret, og «Busser nå» bruker komponenten som før.
- 35 suiter og 533 tester, mot 33 og 498.

Prøvd i nettleseren ved 375 px. Kartet selv er ikke sett på telefon.

### Mine reiser (29. november 2026)

Bygget på grenen `mine-reiser` (fra `main` `06ead33`). Ikke committet. Skissen, brukerens ord og valgene står i [design/mine-reiser.md](design/mine-reiser.md).

- Skjermen bak tannhjulet er «Mine reiser» (`src/app/mine-reiser/index.tsx`): listen over lagrede reiser, «Ny reise» og «Linjer du aldri vil ha». En reise åpnes i `src/app/mine-reiser/[id].tsx`: navn, Fra og Til, «Lagre», «Bygg rutenettet på nytt» og «Slett reisen». `src/app/rutenett.tsx` er fjernet.
- Forsiden har ett valg per lagret reise og «Annen», og «Snu» i stedet for fanene «Til jobb» og «Fra jobb».
- `src/storage/trips.ts`: de lagrede reisene, ett rutenett per reise, og overgangen fra `network:v1`. `src/storage/network.ts` er fjernet.
- `src/network/lines.ts` og `src/storage/excluded-lines.ts`: listen over linjer brukeren aldri vil ha. Flybussen er første innslag og hentes fra Entur bare når den er tatt av listen.
- `src/model/places.ts`: `COMMUTE` er reisen som sto i koden. `TRIP_TYPES` er borte. `TripId` er `toWork`, `fromWork`, `out`, `back` og `oneOff`: retning og hva som kan logges.
- Hvert rutenett bærer stedene sine (`Network.ends`) og listen det ble bygget med (`Network.excluded`). Reisen om bord tar med seg nettet sitt.
- 38 suiter og 585 tester, mot 35 og 533.

Prøvd i nettleseren ved 375 px, fra de ekte dataene der (kopi tatt først, lagt tilbake etterpå): overgangen fra `network:v1`, forsiden med «Snu», listen, ny reise, endring av navn (ingen bygging), av sted (bygging) og stedene byttet om (ingen bygging), sletting, den tomme forsiden, «Annen» uten lagrede reiser, og for en lagret reise: trykk på kort, kartet og «Gå om bord» til om bord-skjermen. I listen over linjer: lagt til 50E, tatt av Flybussen (FB50 og FB51 kom inn i nettet), og lagt tilbake.

Ikke prøvd: på telefon; overgangen på brukerens telefon; et kort som faktisk går med flybussen; bygging som feiler; fullt lager; mer enn to lagrede reiser.

### Åpne spørsmål til brukeren

- Skal appen vise hvor du bør gå av som en del av kortet, eller først når du nærmer deg?
- Skal du selv kunne velge bort linjerekker, slik du i dag velger alternativer, eller skal appen bare vise det som er raskt nok? Enkeltlinjer kan nå holdes ute i «Linjer du aldri vil ha».

## Modeller og økter for videre arbeid

Lagt til 13. november 2026. Appen selv bruker ingen AI-modell. Dette gjelder hvilken Claude-modell som brukes til å utvikle den i Claude Code.

Modellene som er aktuelle, med listepris per million tokens (inn / ut) per 3. november 2026. Alle har kontekstvindu på én million tokens.

| Modell | ID | Pris | Brukes til |
|---|---|---|---|
| Fable 5.2 | `claude-fable-5-2` | 8 / 40 USD | Det vanskeligste: logikk der en feil gir gale tall til brukeren |
| Opus 5.5 | `claude-opus-5-5` | 4 / 20 USD | Vanlig utvikling av skjermer og funksjoner |
| Sonnet 5.5 | `claude-sonnet-5-5` | 2 / 10 USD | Oppsett og arbeid som følger dokumentasjon |
| Haiku 5.5 | `claude-haiku-5-5` | 0,10 / 0,50 USD | Små rettelser og oppslag |

Forslag per oppgave:

| Oppgave | Modell | Hvorfor |
|---|---|---|
| Fase 4: motoren (avganger per etappe, overgangstid, dør til dør) | Fable 5.2 | Kjernen i appen. Tidsregning over flere bytter med sanntid er lett å få subtilt feil |
| Fase 4: forsiden etter godkjent skisse | Opus 5.5 | Skissen og reglene er ferdige; dette er gjennomføring |
| Fase 5: om bord-logikken (rangere bytter, følge bussen, tapt bytte) | Fable 5.2 | Samme slags logikk som motoren, med flere tilstander |
| Fase 5: om bord-skjermen og turrapporten | Opus 5.5 | Gjennomføring etter skisse |
| Fase 6: trafikkbildet | Opus 5.5 | Oppsummering av passeringstider, uten egne spådommer |
| Resten av fase 2: bygg til iPhone, PostHog, «merk», GPS | Sonnet 5.5 | Mest oppsett etter Expos og PostHogs dokumentasjon |
| Fase 7: Android | Sonnet 5.5 | Bygg og testing |
| Kodegjennomgang | Fable 5.2, egen økt | Skal finne feil den som skrev koden overså |
| Rette funn fra gjennomgang | Opus 5.5 | Avgrensede endringer med tester |
| Skisser sammen med brukeren | Opus 5.5 | Mange små runder; kvaliteten ligger i brukerens tilbakemeldinger |
| Små tekst- og stilrettelser, oppdatere dokumenter | Haiku 5.5 eller Sonnet 5.5 | Krever lite |

Slik deles arbeidet i økter:

- Én fase, eller én tydelig del av en fase, per økt. Den første økten ble svært lang (over 800 000 tokens), og hver ny melding må da lese hele historikken.
- En ny økt starter med å lese denne filen og reglene i `docs/design/` for skjermen det gjelder. Alt som er avgjort, skal stå der og ikke bare i en samtale.
- Kodegjennomgang kjøres i egen økt uten historikken fra utviklingen, slik at den leser koden med friske øyne.
- Prisene er listepriser for API-et. Med et abonnement gjelder bruksgrenser i stedet, men forholdet mellom modellene er det samme.

## Referanse: Entur

Alle kall trenger headeren `ET-Client-Name`. Ingen API-nøkkel.

| Hva | Hvor |
|---|---|
| Reisesøk, avgangstavler, sanntid per avgang | `https://api.entur.io/journey-planner/v3/graphql` |
| Holdeplassøk | `https://api.entur.io/geocoder/v1/autocomplete` |
| Råstrøm sanntid for Skyss (maks 4 kall i minuttet) | `https://api.entur.io/realtime/v1/rest/et?datasetId=SKY` |
| Historikk: planlagt og faktisk tid per stopp fra 2020 | BigQuery-tabellen `realtime_siri_et_last_recorded`, se `https://data.entur.no/public/datasets/realtime_siri_et` |
| Historikk som CSV per dag og datakilde | `https://siri-data-exporter.entur.no/` |

Nyttige felt i reiseplanleggeren:

- `EstimatedCall.expectedArrivalTime` / `expectedDepartureTime`: sanntidsprognose med sekunder.
- `EstimatedCall.actualArrivalTime` / `actualDepartureTime`: faktisk tid, bare for avganger som er underveis.
- `EstimatedCall.empiricalDelay { p50 p90 }`: typisk forsinkelse per stopp for avgangen.
- `EstimatedCall.predictionInaccurate`: flagg for upålitelig prognose.
- `Quay.publicCode`: plattformbokstav.

Holdeplasser:

| Navn | ID |
|---|---|
| Krokåsskiftet | `NSR:StopPlace:32541` |
| Birkelandsskiftet terminal | `NSR:StopPlace:58537` |
| Grana | `NSR:StopPlace:29485` |
| Bergen busstasjon | `NSR:StopPlace:30810` |
| Møhlenpris | `NSR:StopPlace:30918` |
| Lagunen terminal | `NSR:StopPlace:59849` |
| Storavatnet terminal | `NSR:StopPlace:31984` |
| Kleppestø terminal | `NSR:StopPlace:30815` |
| Kleppestø båtkai | `NSR:StopPlace:32539` |
| Strandkaiterminalen | `NSR:StopPlace:59223` |

Gange fra jobben (Lønningsflaten 22), Enturs anslag 13. november 2026:

| Holdeplass | Gangtid | Avstand | Merknad |
|---|---|---|---|
| Grana | 4 min | 260 m | Linje 57 og 99, sjeldne avganger |
| Liland skole | 8 min | 510 m | Ikke undersøkt |
| Blomsterdalen | 10 min | 720 m | Linje 51, 53 og 65. Entur brukte den i flere morgenforslag |
| Bergen lufthavn | 18 min | 1300 m | Bybanens endestopp og flybussene |
| Birkelandsskiftet terminal | 20 min | 1470 m | |
| Kokstadskiftet | 22 min | 1590 m | |

Et søk helt fra og til adressen ga reisetider på 67–98 minutter dør til dør mandag 16. november 2026.

Funn fra utforskingen:

- Reiseplanleggeren beholder ikke sanntid for avganger som er ferdige. Historikk må hentes fra datasettet over.
- Bybanen (linje 1) og båten (linje 490) har ingen registrerte tider i historikken.
- 10. november 2026 var det tung kø på rv. 555 mellom Møhlenpris og Frieda Fasmer. Linje 400 brukte opptil 70 minutter fra Bergen busstasjon til Krokåsskiftet mot 35 i ruten. 12. november var en vanlig rushdag. De to dagene er gode testdata.
- Et eget anslag basert på bussene foran hang 20–30 minutter etter i køen, og er derfor tatt ut av konseptet.
