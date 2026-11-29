# Før avreise-skjermen

Godkjent 13. november 2026. Skissen ligger i [for-avreise.html](for-avreise.html).

Skjermen bruker de samme kortene og reglene som [om bord-skjermen](om-bord.md). Her står bare det som er annerledes.

## Regler

- **Dette er forsiden.** Appen har ingen egen hjem-skjerm og åpner rett her.
- **Bryter øverst** mellom Til jobb og Fra jobb erstatter overskriften.
- **Appen velger reisetype etter posisjon ved åpning** (bekreftet 13. november 2026): Til jobb når brukeren er på Askøy, Fra jobb når brukeren er nær jobben. Mangler posisjonen, eller er brukeren et annet sted, velges det etter klokkeslett: Til jobb før klokken 12, Fra jobb etter. Hvor nær «nær» er, er ikke fastsatt; forslaget er nærmeste startholdeplass innenfor tre kilometer.
- **Om bord-modus startes på to måter** (bekreftet 13. november 2026): knappen nederst gjelder alltid det øverste kortet, og et trykk på et annet kort starter om bord for den bussen.
- **Tannhjul** til høyre for bryteren fører til redigering av alternativer, gangtider og logg.
- **Avgangstid til venstre, ankomsttid til høyre** øverst i kortet. Ankomsttiden er halvfet, slik at den fortsatt er det viktigste tallet.
- **Den store avgangstiden er forventet avgang**, altså når bussen faktisk går.
- **Merking ved avgangstiden** (presisert 14. november 2026, se under):
  - Avviker Enturs forventede tid fra ruten, står rutetiden liten og gjennomstreket ved siden av (`07:09` og gjennomstreket `07:07`). Det gjelder både forsinket og for tidlig, og både for en buss som er underveis, og for en som ikke har startet.
  - Er bussen underveis og i rute, står det «sanntid».
  - Er bussen i rute, men har ikke startet på turen eller har ikke sanntid, står det «rutetid».
- **Merkingen er dempet og uten farge.** Farge er forbeholdt overgangstiden.
- **Første rad i tabellen er bussen brukeren går på**, med rute og holdeplass, men uten tall i kolonnen for overgangstid.
- **Busser som ikke har startet på turen** får en liten linje under tabellen med Enturs typiske forsinkelse: «Typisk fremme 6 min senere». Linjen står ikke når den typiske forsinkelsen er null minutter. Bybanen og båten regnes som presise og får den ikke.
- **«Avgang {startholdeplass}» og «Fremme {sluttstopp}»** følger samme regel som på om bord-skjermen: bare i første kort når alle kortene har samme holdeplass, ellers i alle.
- **Nederst:** flaggknapp for «merk» og en knapp som starter om bord-modus, for eksempel «Jeg er på 400 fra 07:09».

## Dør til dør (avgjort 13. november 2026)

Reisen regnes helt fra og til jobben, fordi gangen er en stor del av den: 4 minutter til Grana, 20 minutter til Birkelandsskiftet.

- **Gange er en egen rad** i tabellen: «Gå» i rutekolonnen, «til» eller «fra» holdeplassen i midten, og gangtiden i minutter til høyre, uten sekunder og uten farge.
- **Til jobb:** det store tallet til høyre er «Fremme jobb», med gangen fra siste holdeplass regnet inn. Gangen er siste rad. Venstre side er som før: bussens avgang fra Krokåsskiftet med merking.
- **Fra jobb:** det store tallet til venstre er «Gå fra jobb», altså når brukeren senest må gå. Gangen er første rad. Bussens avgangstid står liten under holdeplassnavnet på neste rad, med samme merking som ellers: «går 15:37, sanntid», «går 16:03, rutetid», eller gjennomstreket rutetid ved avvik.
- **Avganger brukeren ikke rekker** med gangtiden regnet inn, vises ikke.
- **Bare Skyss-linjer.** Flybussen er ikke med i periodebilletten og skal aldri vises.

Variant B, med bussens avgang stort også på Fra jobb og «fra jobb senest» i første rad, ble valgt bort.

Gangtid hjemmefra til Krokåsskiftet er ikke lagt inn. Settes den, kan Til jobb vise «Gå hjemmefra» på samme måte.

## Avvist og erstattet

- **Erstattet 14. november 2026 av «Kort blir stående» under:** «Et bytte prognosen sier er tapt, vises ikke før avreise. En reise der et bytte har negativ overgangstid, er ikke med blant kortene.» Regelen fra samme dag gjorde at kort forsvant og kom tilbake når overgangstiden lå rundt null.
- Et tall for tid til avgang i kolonnen for overgangstid på første rad. Det ble oppfattet som uforståelig, fordi det ikke er en overgang mellom to busser.
- Tekst som «2 min forsinket» etter avgangstiden. Gjennomstreket rutetid ble valgt i stedet.

## Ikke avgjort

- **Avstandsgrensen** for valg av reisetype etter posisjon.

## Avgjort 13. november 2026

- **Ett kort per reise.** En avgang som gir to ulike reiser videre, står i to kort. Kortene sorteres etter når brukeren er fremme. Hva som er én reise, ble presisert 14. november.

## Avgjort 14. november 2026

Avgjort av brukeren etter at motoren var bygget og kjørt mot Entur. Motoren ligger i `src/engine`.

- **«Sanntid» betyr at kjøretøyet er underveis på turen.** Entur setter sanntidsflagget også på avganger flere timer frem, for busser som ikke har startet, og tiden er da ikke målt. En avgang merkes derfor «sanntid» bare når Entur har registrert at kjøretøyet har gått fra turens første holdeplass. Har det ikke startet, merkes avgangen «rutetid», og Enturs typiske forsinkelse vises for den. Bybanen og båten regnes som presise som før.
- **Ett kort per siste kjøretøy.** Reiser som ender med samme kjøretøy på samme tur, konkurrerer med hverandre og er ett kort. De andre reisene i gruppen følger med bak kortet (`alternatives`), slik at en skjerm kan vise dem senere. Kortene sorteres på ankomst som før.
  - **Rekkefølgen innen et kort:** først en reise med minst ett minutt på alle bytter (tolkning, se «Den beste øverst» under), så den som er tidligst fremme dør til dør, så en reise med bare grønne bytter foran en med et gult, så den som går senest fra start, så den med størst minste overgangstid, så den med færrest bytter. Et bytte er grønt når overgangstiden er over 3:00. En reise uten bytter regnes som grønn.
  - Bakgrunn for at grønt går foran senest start: lørdag 14. november ble kortet med ankomst 16:07 reisen 53, Bybanen, 600, 400 (start 14:41, minste overgangstid 2:38), foran 50E, 400 (start 14:37, minste overgangstid 6:53).
  - **Veien mellom holdeplassen og jobben teller ikke.** Appen velger selv den veien, slik det er avgjort for alternativene («Appen velger selv veien når brukeren skal reise», [alternativer.md](alternativer.md)). Kortet avgjøres derfor av det siste kjøretøyet som ikke hører til forbindelsen mellom ankerholdeplassen og adressen. Til jobb er «Bybanen til Birkelandsskiftet og gå 20 min» og «Bybanen til Birkelandsskiftet, 56 til Ådlandsflaten og gå 11 min» samme kort.
  - Går samme kjøretøy forbi flere ankerholdeplasser (51 til Birkelandsskiftet eller Blomsterdalen), er det også ett kort. Appen velger selv hvor brukeren går av.
  - Fra jobb ligger forbindelsen i starten av reisen, så der avgjør det siste kjøretøyet til Krokåsskiftet.
  - Bakgrunn: en mandag morgen etter rutetid ga Til jobb 547 reiser. 168 av dem var de samme kjøretøyene med et annet byttested.
- **Avvik vises også for en buss som ikke har startet.** Entur gir av og til en forventet tid som avviker fra ruten for en buss som ikke har startet. I en måling 14. november 2026 gjaldt det 108 av 602 slike avganger, med opptil seks minutters avvik. Appen viser og regner med Enturs tid, og rutetiden står da gjennomstreket ved siden av, slik som for en buss underveis. Avgangen merkes aldri «sanntid» før bussen har startet. Linjen med typisk forsinkelse gjelder fortsatt.
- **Et kort som et annet kort slår, skjules.** Et kort skjules når et annet kort går samtidig eller senere fra start og er fremme samtidig eller tidligere dør til dør, og er bedre på minst ett av de to. «Start» er når brukeren må gå: avgangen fra Krokåsskiftet til jobb, og «Gå fra jobb»-tiden fra jobb.
  - **Unntak:** et kort med bare grønne bytter skjules ikke av et kort med et gult bytte.
  - **To kort som er helt like på start og ankomst,** skjuler ikke hverandre. Begge vises, i den rekkefølgen de er rangert: bare grønne bytter først, så størst minste overgangstid, så færrest bytter.
  - De skjulte kortene forsvinner ikke. `planTrips` gir dem i `hidden` ved siden av de viste i `trips`, slik at skjermen kan ha «Vis flere».
  - Følge: regelen fra 13. november om at en avgang som gir to ulike reiser videre, står i to kort, gjelder nå bare når ingen av de to slår den andre. I skissen ville kortet 07:09 med ankomst 08:27 være skjult bak kortet 07:09 med ankomst 08:16.
- **Typisk forsinkelse på null vises ikke.** Linjen «Typisk fremme N min senere» står ikke når Enturs median runder av til null minutter eller er negativ.
- **Gange mellom to holdeplasser underveis er en egen rad:** «Gå», fra og til, og minutter, slik gangen til og fra jobben vises. Overgangstiden på neste rad har gangen regnet inn.
- **Gange mellom plattformer på samme holdeplass regnes ikke inn, men vises** (avgjort 28. november 2026). Overgangstiden er hele tiden fra kjøretøyet er fremme til neste går. Brukeren: «problemet med enturs gangtid, er at når jeg har dårlig tid løper jeg og forflytter meg mye raskere enn tiden til entur oppgir, jeg vil ha reisekalkulasjonen ikke skal telle med gange, men at gangtid skal vises i liten skrift på overgangstiden». Gangtiden står i liten skrift under overgangstiden med et ikon av en person som går («ja, vis det slik, men i stedet for teksten gange, bruk et ikon av en person som går»), er gul når den er lengre enn overgangstiden, og vises ikke når den mangler eller er under et halvt minutt. Fram til denne datoen ble også denne gangen trukket fra. Se «Overgangstid» i [om-bord.md](om-bord.md).
- **Reisetid nå mot rutetid vises ikke på forsiden.** Motoren regner den ut (`durationSeconds` og `scheduledDurationSeconds`), og tallet beholdes til trafikkbildet i fase 6.
- **Busser som nettopp har gått, står igjen i fem minutter** (avgjort 28. november 2026). Loggen fra telefonen viste to merker, «Jeg gikk på 410 bussen 07:10 men får ikke opp valget får å gå på den bussen» og «Ser ikke 410 bussen»: forsiden fjernet bussen i det avgangstiden hadde passert, og brukeren kunne ikke si at han var om bord. Brukeren ble spurt «Skal busser som nettopp har gått, stå igjen på forsiden i fem minutter?» og svarte: «Ja, fem minutter».
  - Det er ett kort per buss som har gått, ikke ett per siste kjøretøy, siden kortet er til for å gå om bord. Veien videre regnes ut om bord.
  - Kortet viser når bussen gikk, med ordet «passert» ved siden av tiden, også der reisen ellers starter med gange. Ordet var først «gikk»; brukeren ba samme dag om «passert».
  - Kortene står under kortene brukeren fortsatt rekker, den som gikk sist øverst. De er aldri det beste kortet og skjuler ingen andre.
  - En buss uten sanntid regnes som gått når rutetiden har passert, og blir dermed stående gjennom en forsinkelse på inntil fem minutter.
  - *Mine valg, ikke brukerens ord:* plasseringen over «Vis flere», og at kortet har samme utseende som de andre.
- **Knappen nederst heter «Gå om bord»** og åpner velgeren, se [ga-om-bord.md](ga-om-bord.md). Den erstatter «Jeg er på 400 fra 07:09» (avgjort 28. november 2026). Et trykk på et kort starter fortsatt om bord for kortets første buss.
- **Gange har ikke egne rader** (avgjort 28. november 2026). Brukeren prøvde forhåndsvisningen av den nye forsiden og skrev at gå-radene var vanskelige å lese, og at reisevalget forsvant rett etter at han begynte å gå til en holdeplass ti minutter unna. Skissen ble godkjent med ordene «ja, bygg det slik, men ta også med overgangstid på den første reisen, så jeg ser hvor mange minutter det er til bussen går».
  - Kortet har én rad per buss. Gangen til en buss står i liten skrift under tiden til høyre, med gå-ikonet: gangen fra adressen til første holdeplass, gangen mellom to holdeplasser underveis, og gangen mellom plattformer.
  - Første buss har også en tid i kolonnen «Overgangstid»: hvor lenge det er til den går, regnet fra da kortet ble oppdatert. Fargene er de samme som for et bytte. Er gangen dit lengre enn tiden som er igjen, blir gangtiden gul og ikonet en person som løper.
  - Gangen fra siste holdeplass til adressen står på en egen liten linje under tabellen.
  - To holdeplasser med samme navn, som de to sidene av Lagunen terminal, regnes som samme sted: ingen gange vises eller trekkes fra (brukeren: «de kan regnes som samme sted»). Gjelder søket i rutenettet.
  - Et kort blir stående til bussen har gått, også etter at brukeren burde ha gått hjemmefra eller fra jobben. Det store tallet til venstre bytter da fra «Gå fra jobb» til «Avgang {holdeplass}». Først gjaldt det bare forhåndsvisningen; brukeren ble spurt om dagens forside skulle gjøre det samme og svarte: «ja, dagens forside skal ha samme regel».
  - En reise brukeren burde ha gått til, regnes fortsatt fra da han burde ha gått. Den står derfor bak en reise han rekker som er like tidlig fremme, og vises bare som eget kort når ingenting han rekker, er like bra.
  - *Mine valg, ikke brukerens ord:* gangen til første buss står under tiden til høyre, ikke under holdeplassen som i skissen, så all gange står på samme sted. Gangtid skrives som minutter og sekunder. Tiden til første buss oppdateres når kortene oppdateres, hvert halve minutt, og teller ikke ned i mellomtiden.
- **Kort blir stående** (avgjort senere samme dag, erstatter regelen om at tapt bytte ikke vises). Brukeren ble spurt «Skal samme regel om at kort blir stående, gjelde på forsiden?» og svarte: «Ja, også forsiden». Regelen er den samme som [om bord](om-bord.md):
  - Et kort blir stående selv om et bytte faller under ett minutt eller går litt i minus, med gul eller rød overgangstid.
  - Kortet fjernes først når et bytte er tapt med mer enn tre minutter. Grensen var først ett minutt. I en prøve mot Entur samme kveld sto et kort rødt i fire minutter, ble fjernet og kom tilbake seks minutter senere med 0:17. Brukeren ble spurt «Skal et kort bli stående til byttet er tapt med mer enn tre minutter, ikke ett?» og svarte: «Ja, tre minutter».
  - Et kort som er fjernet, kommer ikke tilbake før overgangstiden er 0:00 eller bedre. Mellom −3:00 og 0:00 skjer det ingenting.
  - *Tolkning, ikke brukerens ord:* de tre minuttene gjelder bytter som har vært vist. Et bytte som ikke har vært vist, og som er tapt med mer enn ett minutt, blir ikke et nytt rødt kort.
  - Forsiden husker hvilke bytter som er gitt opp, per reisetype, så lenge appen er åpen (`use-trip-plan.ts`).
  - Et rødt kort har linjen «Rekker du den ikke: fremme HH:MM» under tabellen, som om bord. Tiden gjelder det første tapte byttet i reisen, og regnes fra neste mulige reise videre.
- **Den beste øverst** (avgjort samme dag). Det som ble lagt fram for brukeren: «den beste reisen øverst (raskest med minst ett minutt på alle bytter), resten sortert på når du er fremme».
  - Øverste kort er den beste reisen: tidligst fremme dør til dør blant reisene der hvert bytte har minst ett minutt (`PLAN_MIN_MARGIN_SECONDS`).
  - Resten står under, sortert på ankomst. Et kort som er tidligere fremme enn det beste, men har et bytte under ett minutt, står dermed under det.
  - Før avreise finnes ingen plan å holde på, så forsiden holder ikke fast på det øverste kortet slik om bord gjør.
  - To kort som er fremme i samme minutt, skal stå i samme rekkefølge fra oppdatering til oppdatering. Ankomst og start sammenlignes derfor i hele minutter, slik de vises.
  - Har ingen reise ett minutt på alle bytter, er kortene bare sortert på ankomst.
  - For hver avgang regnes også reisen videre der hvert bytte har minst ett minutt, slik at den beste reisen alltid er blant kortene. Uten det ville en avgang med et knapt første bytte bare hatt den knappe reisen.
- *Tolkninger av hva de to reglene betyr for de andre reglene. Brukeren har ikke tatt stilling til dem:*
  - **Innen ett kort** går en reise med minst ett minutt på alle bytter foran en uten, før «tidligst fremme». Et kort viser dermed ikke et bytte på 0:00 når det ligger en tryggere reise bak det.
  - **Et kort der et bytte har under ett minutt, skjuler ingen andre kort.** Unntaket fra før står: et kort med bare grønne bytter skjules ikke av et kort med et gult.
  - **Det beste kortet skjules aldri,** heller ikke når et annet kort slår det på sekundene.
  - Mellom kort som er like i hele minutter på både ankomst og start, avgjør fortsatt bare grønne bytter og størst minste overgangstid. To slike kort kan derfor bytte plass når marginene endrer seg.
- **Holdeplassnavn vises fullt ut,** slik Entur skriver dem («Birkelandsskiftet terminal, plattform D»), også når de går over to linjer og kortet blir høyere enn i skissen. Forkortingen uten «terminal» brukes ikke på forsiden.

## Forsiden på rutenettet (29. november 2026)

Bygget på grenen `forside-pa-rutenettet`. Forsiden henter kortene fra søket i rutenettet (`src/network/front.ts`, `src/network/plan.ts`), ikke fra de lagrede alternativene. Reglene over står, med det som følger av at et kort nå er neste buss brukeren kan gå på (avgjort 28. november 2026, se [plan.md](../plan.md), «Rutenettet»). Den gamle forsiden åpnes fra tannhjulet som «Gammel forside» til dagens motor fjernes.

### Slik reglene er overført

- **Ett kort per buss brukeren kan gå på** den neste timen, med veien videre under. Det erstatter «ett kort per siste kjøretøy».
- **Kortet står til bussen har gått,** og merkes som for sent når brukeren burde ha gått, som før.
- **Den beste øverst, og kort et annet slår bak «Vis flere»:** samme regler og samme kode som før (`cardsBestFirst`, `hideBeaten`).
- **Kort blir stående.** Kortet husker veien det viste. Blir et bytte i den knapt eller tapt, står veien i gult eller rødt til byttet er tapt med mer enn 3:00, med «Rekker du den ikke: fremme HH:MM». Deretter viser kortet neste vei videre, og den oppgitte veien kommer tilbake først når byttet er 0:00 eller bedre.
- **Busser som nettopp har passert,** står i fem minutter med ordet «passert».
- **Gange** er som ellers i nettet, se «Gange har ikke egne rader» over.

### Mine valg, ikke brukerens ord

- **Kortet viser veien med minst ett minutt på hvert bytte** når det finnes en, også når en knappere vei er tidligere fremme. Det følger tolkningen over («Innen ett kort går en reise med minst ett minutt på alle bytter foran en uten»). Finnes ingen slik vei, viser kortet veien der alle bytter rekkes.
- **Et bytte som første gang sees som tapt med inntil 1:00, vises i rødt** når ingen vei har ett minutt på hvert bytte. Rettet 29. november 2026; før tok søket bare bytter prognosen sa ble rukket. Om bord gjelder det byttene etter det første.
- **«Rekker du den ikke»** regnes fra veien søket finner med samme første buss uten det tapte byttet.
- **En buss som har passert, står blant kortene bare når ingen annen slår den.** Ellers ligger den bak «Vis flere», også der med «passert». Med de lagrede alternativene var det få slike busser og alle ble vist; i nettet er hver buss fra hver holdeplass innen rekkevidde et kort.
- **En buss er passert når den har gått fra holdeplassen kortet starter på:** den som lar brukeren gå senest, blant alle innen rekkevidde. Rettet 29. november 2026; før sto bussen som kort fra neste holdeplass til den var forbi alle innen 2 km.
- **Gangen regnes fra telefonens posisjon** når den er kjent og brukeren er der reisen starter, og et kort man ikke rekker til fots, står under dem man rekker. Se [plan.md](../plan.md), «Kjente svakheter rettet».
- **Et kort vises ikke** når reisen varer mer enn dobbelt så lenge som den raskeste nå og minst 30 minutter mer (brukerens valg 29. november 2026). Det første kortet vises alltid.
- **Sanntid** hentes for bussene i kortene som vises, og for inntil 20 busser som etter rutetiden gikk de siste ti minuttene. En forsinket buss som ikke har gått, står da som vanlig kort og ikke som passert. Kortene bak «Vis flere» står på rutetiden.
- **Etter midnatt** søkes det også i rutetidene for døgnet før (til klokken 05), og fra klokken 21 i dem for døgnet etter.
- **Samme avgang to ganger hos Entur** er ett kort, med turen som melder sanntid.
- **Uten rutenett** sier forsiden «Rutenettet er ikke bygget ennå. Kortene kommer fra søk i det.» og har knappen «Bygg rutenettet», som åpner reisen under «Mine reiser» (se [mine-reiser.md](mine-reiser.md)). *Ordlyden er min.*
- **«Typisk fremme N min senere»** står ikke på kortene fra nettet: søket henter ikke Enturs typiske forsinkelse.
- **Den gamle forsiden** har ikke «Gå om bord», kart eller tannhjul. Et trykk på et kort der starter om bord på de lagrede alternativene.
