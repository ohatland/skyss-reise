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
