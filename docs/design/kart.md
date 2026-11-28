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

Ikke sett på telefon.

## Hvor tallene kommer fra

Enturs posisjonstjeneste (`https://api.entur.io/realtime/v2/vehicles/graphql`) gir posisjon, retning, forsinkelse i sekunder og turen bussen kjører. Tjenesten filtrerer på høyst én linje, så appen henter alle Skyss sine kjøretøy som har meldt seg de siste to minuttene (ca. 180 kjøretøy og 64 kB en lørdagskveld) og plukker ut linjene selv. Bybanen og båtene melder ikke posisjon.

## Mine valg, ikke brukerens ord

- Grensene: i rute under ett minutt, rødt fra fem minutter.
- En buss som er tidlig ute, eller som venter på å starte, vises som «i rute».
- Raden for valgt buss viser ikke når bussen er på neste holdeplass, slik skissen gjorde. Det krever et eget oppslag og er ikke bygget.
- I nettleseren finnes ikke kartet; der vises bussene som en liste.

## Ikke prøvd

Kartet er aldri sett på en telefon. Biblioteket (`react-native-maps`) er med i Expo Go ifølge Expos dokumentasjon for SDK 58.
