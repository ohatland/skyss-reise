# Kartet

Godkjent 28. november 2026. Skissen ble lagt fram i samtalen; den er ikke lagret som egen fil.

## Hvorfor

Brukerens ønske: «jeg vil også ha et kart som viser busser i sanntid og hvor forsinket den bussen er».

## Regler

Lagt fram som forslag, og godkjent med ordene «ja gå videre, men endre symbolet for bussen, den kar være vanskelig å skille ut fra bakgrunnen».

- **Overskrift:** «Busser nå».
- **Bussene er merker med linjenummer.** Er bussen forsinket, står minuttene i samme merke: «50E +4».
- **Merket er fylt med farge etter forsinkelsen,** med hvit tekst, hvit kant og skygge, så det skiller seg fra kartet uansett hva som ligger under: grønt i rute (under ett minutt), gult for forsinket, rødt fra fem minutter. I skissen var merket mørkt med forsinkelsen som løs tekst ved siden av; det var det brukeren ba om å få endret.
- **Bare linjene fra de lagrede alternativene,** begge veier.
- **Holdeplassene alternativene bruker,** står som små prikker. Et trykk viser navnet.
- **Brukerens egen posisjon** vises når han har gitt appen lov. Appen spør første gang kartet åpnes. Posisjonen vises bare på kartet og logges ikke.
- **Et trykk på en buss** viser en rad under kartet med linje, retning og forsinkelse.
- **Inngangen** er kartknappen øverst på forsiden, ved siden av tannhjulet.
- **Oppdatering** hvert 15. sekund mens kartet er åpent.

## Endret 28. november 2026, etter bruk på telefonen

Brukerens ord: «i kartet som viser busser vil jeg skille forsinkelsen bedre fra hvilket nummer bussen har, og jeg vil se hvilken rettning bussen kjører, enten med å vise navnet på hvor ruten går, eller en indikator på rettning».

- **Linjenummeret står alene** i merket, hvitt på mørkt med hvit kant.
- **Forsinkelsen er et eget lite merke** oppe til høyre, i fargen til forsinkelsen: «+4». En buss i rute har ikke noe slikt merke.
- **En pil viser retningen** bussen kjører, på den siden av merket den er på vei mot. Retningen er den bussen selv melder.
- Navnet på hvor ruten går, står fortsatt i raden under kartet når bussen er valgt. *Mitt valg:* pil i stedet for navn på kartet, siden navn på hver buss ville dekket kartet.

Sett på telefonen 29. november, og endret igjen (se under).

## Endret 29. november 2026: skive med merkelapp

Brukerens ord: «den sorte pilen er vanskelig å se, og tallet med forsinkelsen kan dekke over pilen, og senterpunktet på kart markøren er feil, markøren flytter seg relativt til kartet når jeg zoomer inn og ut». Tre alternativer ble skissert (todelt pille, dråpe, skive med merkelapp), og brukeren valgte skiven: «senter anker skal være på skiven, teksten med nr og forsinkelse behandler vi som en label».

- **Skiven er bussens posisjon.** Den er farget etter forsinkelsen (grønn, gul, rød) med hvit kant, og har en hvit pil som peker den veien bussen kjører. En buss som ikke melder retning, har skive uten pil.
- **Merkelappen henger til høyre for skiven** og påvirker ikke hvor markøren sitter: linjenummeret hvitt på mørkt, og forsinkelsen etter det i lys gul eller lys rød («600 +2»). En buss i rute har bare linjenummeret.
- **Senterpunktet.** På iPhone fester kartbiblioteket markøren etter midten av rammen dens, og regner rammen feil når den endrer størrelse (react-native-maps, sak 5965 og 5918, begge åpne). Derfor er rammen på iPhone bare så stor som skiven og endrer seg aldri, og merkelappen tegnes utenfor rammen. På Android er rammen like bred til venstre som til høyre for skiven.
- Bare skiven kan trykkes på iPhone, ikke merkelappen.

Ikke sett på telefon. Om markøren fortsatt flytter seg ved zoom, er ikke kjent: feilen i biblioteket har ingen bekreftet omvei.

## Hvor tallene kommer fra

Enturs posisjonstjeneste (`https://api.entur.io/realtime/v2/vehicles/graphql`) gir posisjon, retning, forsinkelse i sekunder og turen bussen kjører. Tjenesten filtrerer på høyst én linje, så appen henter alle Skyss sine kjøretøy som har meldt seg de siste to minuttene (ca. 180 kjøretøy og 64 kB en lørdagskveld) og plukker ut linjene selv. Bybanen og båtene melder ikke posisjon.

Reisen i kartet spør bare etter reisens egne turer (`serviceJourneyIdAndDates`), som gir noen hundre byte i stedet for alle kjøretøyene.

## Mine valg, ikke brukerens ord

- Grensene: i rute under ett minutt, rødt fra fem minutter.
- En buss som er tidlig ute, eller som venter på å starte, vises som «i rute».
- Raden for valgt buss viser ikke når bussen er på neste holdeplass, slik skissen gjorde. Det krever et eget oppslag og er ikke bygget.
- I nettleseren finnes ikke kartet; der vises bussene som en liste.

## Ikke prøvd

Kartet er aldri sett på en telefon. Biblioteket (`react-native-maps`) er med i Expo Go ifølge Expos dokumentasjon for SDK 58.

## Kartet på rutenettet (29. november 2026)

- **Linjene er de i kortene på forsiden,** for reisetypen forsiden sto på da kartet ble åpnet: kortene som vises, de bak «Vis flere» og bussene som nettopp har passert. Det erstatter «bare linjene fra de lagrede alternativene, begge veier». Rutenettet har 94 linjer, og alle på en gang ville fylt kartet.
- **Holdeplassene** er dem kortene går på og av ved.
- Markøren er ikke endret.

*Mine valg:*

- Kartet viser én reisetype, ikke begge veier, siden kortene gjelder én.
- Linjene tas fra kortene forsiden viste sist når de er under to minutter gamle; ellers søkes det på nytt. Mens kartet står åpent, følger linjene dermed kortene.
- Uten rutenett står det «Rutenettet er ikke bygget ennå, så det er ingen linjer å vise.», og uten kort «Ingen reiser akkurat nå, så det er ingen linjer å vise.»

Ikke sett på telefon. I nettleseren viste listen fire busser på 50E og 400 natt til 29. november.

## Endret 29. november 2026: fast kart, hel merkelapp og alle busser

Ønsket av brukeren: «det fulle navnet på bussen og om den er i rute eller ikke, gjør at kartet hopper opp og ned når den blir vist, unngå det, og label på teksten blir ofte bare 4... […] og jeg vil ha en mulighet for å se alle bussene».

- **Kartet hopper ikke.** Raden om bussen som er trykket på, lå under kartet og tok plass fra det. Den ligger nå oppå kartet, nederst, så kartet har samme størrelse hele tiden.
- **Merkelappen kuttes ikke.** Merkelappen henger utenfor markørens ramme på iPhone, og fikk der ingen bredde å skrive på. Bredden regnes nå fra teksten (`labelWidth`).
- **«Mine linjer» og «Alle busser».** To valg over kartet. «Mine linjer» er som før: linjene og holdeplassene i kortene på forsiden. «Alle busser» viser alle Skyss-busser som har meldt posisjon de siste to minuttene, uten holdeplasser. Bybanen og båtene melder ikke posisjon.

Ikke prøvd på telefon da det ble skrevet.

Samme dag, ønsket av brukeren: «for alle busser i kartet, ikke vis bussstoppene, det blir bare støy». Holdeplassene vises derfor bare under «Mine linjer».

## Reisen i kartet (29. november 2026)

Brukerens ord: «når jeg trykker på en reise, enten på tiljobb, eller når jeg venter på en holdeplass, ønsker jeg å se reisen i kartet, i stedet for at den registrerer at jeg har gått om bord».

De fire valgene under ble lagt fram og godkjent av brukeren før byggingen.

- **Et trykk på et kort åpner reisen i kartet** (`/reise`), og starter ikke lenger om bord. Det gjelder kortene på forsiden (Til jobb, Fra jobb og Annen) og kortene på om bord-skjermen.
- **Bare reisens busser.** Kartet viser akkurat de kjøretøyene kortet gjelder: turen (`serviceJourneyId`) og datoen på hver etappe mot det kjøretøyene selv melder. Markøren er den samme som i «Busser nå», og er ikke endret. En buss som ikke har startet eller ikke melder posisjon, vises ikke; en liten tekst over kartet sier hvorfor: «410 har ikke startet ennå. 1 melder aldri posisjon (bybane og båt).»
- **Ruten langs veien.** Strekningene brukeren sitter på, tegnes slik kjøretøyet kjører, bare mellom der han går på og der han går av. Gangen til første holdeplass, mellom to holdeplasser ved bytte og fra siste holdeplass er stiplet og rett.
- **Holdeplassene i reisen** står som prikker med navn: der han går på, bytter og går av.
- **«Gå om bord» nederst** gjør det trykket på kortet gjorde før: starter om bord på reisens første buss. Knappen «Gå om bord» på forsiden, med listen over busser, er som før.
- Kartet åpner rundt hele ruten, henter bussenes posisjon hvert 15. sekund, og har samme rad oppå kartet for en buss som trykkes.
- **I nettleseren** finnes ikke kartet. Der er reisen en liste: etappene med holdeplasser og tider, reisens busser med forsinkelse (eller hvorfor de ikke vises), og knappen.

### Hvor ruten kommer fra

Enturs reiseplanlegger har veien for hver tur delt opp holdeplass for holdeplass: `serviceJourney(id) { journeyPattern { stopToStopGeometries { fromQuay toQuay pointsOnLink { points } } } }`. Punktene er en kodet linje («encoded polyline», fem desimaler). Appen spør én gang når kartet åpnes, med alle reisens turer i samme kall, og klipper ut delene fra holdeplassen brukeren går på til den han går av. `ServiceJourney.pointsOnLink` finnes også, men gir hele turen som én linje uten holdeplasser å klippe etter.

Får appen ikke veien, for hele reisen eller for én etappe, tegnes den etappen som rette streker mellom holdeplassene linjen har i rutenettet (`network.patterns`). Finnes ikke linjen der med de to holdeplassene i riktig rekkefølge, blir det én rett strek mellom dem.

### Mine valg, ikke brukerens ord

- **Egen skjerm**, ikke en modus i «Busser nå». Den skjermen er urørt.
- **Kortet sendes i minnet**, ikke i adressen: en reise er for stor for adressen, og stedene i en engangsreise hører ikke hjemme der. Lastes siden på nytt i nettleseren, er kortet borte, og skjermen går til forsiden.
- **Kortene om bord åpner kartet også mens brukeren sitter på en buss.** Da vises hele reisen, med bussen han sitter på, og det er ingen «Gå om bord»-knapp, siden han alt er om bord. Mens han venter på en holdeplass, vises det som er igjen etter bussen han gikk av, og «Gå om bord» fortsetter reisen på bussen han venter på (det samme som et ja på «Er du på 410 nå?»). Slutter resten av reisen til fots, er det ingen knapp.
- **Holdeplassens prikk ligger på linjen**, der veien til kjøretøyet begynner eller slutter (plattformen), ikke i midten av holdeplassen. Stoppes to busser på hver sin plattform ved samme holdeplass, knyttes de sammen med en kort stiplet strek.
- **Navnet henger til venstre for prikken**, så det ikke havner under merkelappen til en buss som står på holdeplassen; den henger til høyre. Navnet er bygget som merkelappen til bussen: utenfor markørens ramme på iPhone, med bredde regnet fra teksten.
- **Farger og strek:** bussens vei er blå (samme blå som en valgt buss) og fem punkter bred; gangen er tre punkter bred og stiplet 6–6, mørk på lyst kart og lys på mørkt.
- **Kartet venter på veien** før det tegnes, så det åpner rundt hele ruten med en gang. Svarer ikke Entur, kommer rette streker i stedet.
- **Reisen på kartet er kortet slik det var da det ble trykket.** Bussene flytter seg, men tidene og etappene oppdateres ikke mens kartet står åpent.
- **Overskriften** er linjene i reisen («Reisen: 51 → 400»), med «Fremme 20:27» under.
- **Logging:** `trip_map_opened` sier reisetype, hvor kortet sto, antall etapper og hvor mange som fikk vei langs veien. Verken holdeplasser, linjer eller geometri logges, heller ikke for Til jobb og Fra jobb.

### Prøvd og ikke prøvd

Prøvd i nettleseren ved 375 px 29. november 2026: et trykk på et kort på forsiden åpner listen for reisen; «Gå om bord» derfra starter om bord som før; et kort om bord, mens brukeren sitter på et kjøretøy, åpner listen uten knapp; et kort mens han venter på en holdeplass (etter «Jeg har gått av») åpner listen for resten av reisen, og «Gå om bord» derfra fortsetter reisen på kjøretøyet han venter på; etter ny lasting av `/reise` går skjermen til forsiden. Entur ga vei langs veien for alle etappene i reisene som ble prøvd (også Bybanen).

**Ikke sett på telefon:** selve kartet, strekene, den stiplede gangen, navnene ved holdeplassene og utsnittet kartet åpner med. `lineDashPattern` er dokumentert for Apple Maps i `react-native-maps` 1.29.11, men ikke sett. Navnet ved holdeplassen bygger på samme omvei som merkelappen til bussen, og kan være kuttet eller forskjøvet.
