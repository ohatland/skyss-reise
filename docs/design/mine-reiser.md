# Mine reiser

Brukeren lager, endrer og sletter de lagrede reisene sine selv. Skissert med tre skjermer og godkjent 29. november 2026 («Ja, bygg den»). Skissen ble ikke lagret som fil; den er beskrevet her.

Brukerens ord, 29. november 2026: «på settings kan jeg ikke redigere eller slette Rutenett planen som allerede er lagt inn, jeg har kun et valg, bygg på nytt. hvordan bør denne skjermen fungere for å få full fleksibilitet i å lage, endre og slette».

Før dette sto hjem og jobb skrevet i koden, og skjermen bak tannhjulet kunne bare bygge det ene rutenettet på nytt.

## Godkjent i skissen

### Skjerm 1: Mine reiser (bak tannhjulet)

- **En liste over lagrede reiser.** Hver rad har navnet («Jobb»), stedene («Krokåsskiftet ↔ Lønningsflaten 22») og «94 linjer · bygget 29. nov.». Et trykk åpner reisen.
- **«Ny reise»** under listen.
- **«Linjer du aldri vil ha»** nederst: en liste brukeren styrer selv, felles for alle reisene, med «Legg til» og fjerning. Flybussen står i listen fra start, og brukeren kan se den der.

### Skjerm 2: en reise (ny eller endring)

- **Felt for navn, «Fra» og «Til»**, med samme stedsøk som «Annen»: holdeplass eller adresse.
- **«Lagre».** Endres et sted, bygges rutenettet på nytt («tar noen sekunder»). Endres bare navnet, bygges ingenting.
- **«Bygg rutenettet på nytt»**, for når ruteplanen endrer seg.
- **«Slett reisen»**, rød, med ett spørsmål om brukeren er sikker. Rutenettet slettes sammen med reisen.
- **Det skjermen «Rutenett» viste** om nettet (linjene, når det ble bygget) står her.

### Skjerm 3: forsiden følger listen

- **Ett valg per lagret reise**, pluss «Annen» som før.
- **«Snu»** ved linjen «Krokåsskiftet → Jobb» velger retningen, i stedet for de to fanene «Til jobb» og «Fra jobb».
- **Når appen åpnes** står retningen riktig vei etter klokken, som før, og forsiden åpner på reisen brukeren brukte sist. Kommer brukeren tilbake til appen etter at klokken har passert 12, settes retningen etter klokken på nytt.
- **Med én lagret reise** skal forsiden føles som før.

### Overgangen

- Den første reisen i listen blir «Jobb» med stedene som sto i koden, og rutenettet som var bygget, følger med uten at brukeren må bygge på nytt.

### Ikke med

- De tre tallene (antall bytter, hvor mye tregere, gangavstand ved bytte) kan ikke endres.
- «Min posisjon» kan ikke være et fast sted i en lagret reise.

## Bygget 29. november 2026

På grenen `mine-reiser`. Det som står over, er fulgt. Hva som ble prøvd, står i [plan.md](../plan.md), «Mine reiser».

## Mine valg, ikke brukerens ord

### Formen i koden

- **Hvert rutenett bærer stedene sine selv** (`Network.ends`), slik nettet for en engangsreise gjorde fra før. En lagret reise (`SavedTrip`) er et navn, to steder og en id; nettet ligger under sin egen nøkkel.
- **Reise-id-en sier retning og hva som kan logges, ikke hvilken reise det er.** `toWork` og `fromWork` er reisen mellom de to stedene som står i koden, slik den er lagret og snudd. `out` og `back` er enhver annen lagret reise, slik den er lagret og snudd. `oneOff` er engangsreisen. Hvilken lagret reise det gjelder, følger med som nettet selv eller som id i adressen (`?trip=…`).
- **Reisen i koden er den samme begge veier.** Lagres den fra jobb til hjem, er den fortsatt `toWork` og `fromWork`, og `toWork` er alltid fra hjem til jobb. Den blir ikke en privat reise av at «Fra» og «Til» byttes.
- **Navnene `toWork` og `fromWork` er beholdt** selv om de nå betyr «som lagret» og «snudd» for reisen i koden. Da leses loggen som før, og 533 tester kunne stå. `fastestSeconds.toWork` betyr fra–til i ethvert nett, som det gjorde for engangsreisen.
- **Reisen om bord tar med seg nettet sitt**, også en lagret reise. Endres eller slettes reisen mens brukeren er om bord, går turen videre som den var. Økten ligger bare i minnet, som før.

### Lageret

| Nøkkel | Innhold |
|---|---|
| `trips:v1` | Listen over lagrede reiser, i brukerens rekkefølge |
| `trip-network:v1:<id>` | Rutenettet for én reise, omtrent en halv megabyte |
| `excluded-lines:v1` | Linjene brukeren aldri vil ha. Finnes ikke før listen endres |
| `trip-built:v1` | Det listen viser om hvert rutenett: antall linjer, når det ble bygget og linjelisten det ble bygget med. Slik leser ikke listen selve rutenettene |
| `last-trip:v1` | Den lagrede reisen forsiden viste sist |
| `network:v1` | Det gamle nettet. Flyttes til `trip-network:v1:jobb` og slettes |

- **Overgangen kjører når listen mangler.** Da lages listen med «Jobb». Finnes listen, røres den aldri, heller ikke når den er tom: da har brukeren slettet alt.
- **Det gamle nettet flyttes første gang «Jobb» leses.** Det får stedene det var bygget mellom, skrives under den nye nøkkelen, og den gamle nøkkelen slettes etterpå. Kan det ikke skrives (fullt lager), blir det liggende og leses derfra til det går.
- **Det gamle nettet hører til «Jobb» og ingen annen reise.** Slettes «Jobb», slettes det også.
- **Kan ikke lageret leses**, vises ingen reiser, og ingenting skrives over.
- **I nettleseren** rommer lageret omtrent 5 MB, altså rundt åtte reiser. Grensen på telefonen er ikke målt.

### Lagring og bygging

- **Bygges først, lagres etterpå.** Går byggingen galt, er reisen som før, og skjemaet står med det brukeren skrev.
- **Stedene byttet om bygger ingenting:** nettet gjelder begge veier og snus.
- **Uten navn** får reisen navnet på stedet den går til.
- **Finnes det ingen vei** mellom stedene, lagres ikke reisen («Fant ingen vei mellom stedene. Reisen er ikke lagret.»).
- **Spørsmålet ved sletting** står i skjermen, ikke i en dialogboks, så det virker likt på telefon og i nettleser.
- **«Sist brukt»** under stedsfeltene er de samme stedene som for «Annen». Stedene i en lagret reise legges ikke til der.

### Linjer du aldri vil ha

- **Flybussen var ikke utelatt som linje, men ved at appen bare hentet linjene til Skyss og Vy.** Nå hentes flybussene (linjene med «Flybuss» i navnet hos Entur, FB50 og FB51 rundt Bergen) i tillegg når «Flybussen» ikke står i listen.
- **«Flybussen» i listen gjelder enhver linje som ikke kjøres for Skyss eller Vy,** uansett linjenummer. Flybussen Skyss selv kjører (FB59 i Førde) dekkes av billetten og regnes som en vanlig linje.
- **Andre innslag er linjenummer** slik det står på bussen. «23e» blir «23E».
- **En linje på listen er ute av kortene med en gang,** for alle reisene og for «Annen», uten bygging.
- **Rutenettene bygges likevel på nytt når listen endres,** av seg selv. En linje som tas av listen, finnes ikke i nettet før det er bygget på nytt. Og hvilke linjer som fører fram, regnes ut fra den raskeste veien, som ikke skal gå med en linje brukeren ikke vil ha.
- **Går byggingen galt,** står det «Fikk ikke bygget rutenettene på nytt.» med «Prøv igjen». Linjene på listen er ute av kortene uansett.
- **En engangsreise** søkes på nytt når listen er endret siden nettet ble bygget.
- **Tas Flybussen av listen,** står knappen «Legg til Flybussen» under feltet.

### Forsiden

- **Uten lagrede reiser** står «Mine reiser» der reisene ellers står, med teksten «Du har ingen lagrede reiser. Lag en, så står kortene for den her hver gang du åpner appen.» og knappen «Ny reise». «Annen» virker som før.
- **Mange reiser:** valgene deler bredden. Blir det for mange, rulles raden sideveis.
- **Retningen etter klokken gjelder alle lagrede reiser:** før kl. 12 fra «Fra» til «Til», etterpå motsatt vei. Skjermen for en reise sier det under feltene. «Fra» bør altså være der brukeren er om morgenen.
- **«Annen» huskes ikke som reisen brukt sist.** Appen åpner på den lagrede reisen som ble vist sist, og på den første når den er slettet.
- **Jobben heter «Jobb»** som sted, så kortene sier «Gå fra jobb» som før. I listen står adressen. Velges stedet på nytt i søket, får det navnet fra søket.
- **Tekstene** «Snu», «Mine reiser», «Ny reise», «Lagre», «Bygg rutenettet på nytt», «Slett reisen», «Er du sikker på at du vil slette «…»? Rutenettet slettes sammen med reisen.», «Linje, for eksempel 23E» og «Rutenettet for reisen er ikke bygget ennå.»

### Loggen

Stedene i en lagret reise logges ikke, og navnet på reisen logges ikke.

- **`tripType`** er `toWork` eller `fromWork` for reisen mellom de to stedene i koden, `out` eller `back` for enhver annen lagret reise, og `oneOff` for engangsreisen. Verdien sier bare retning.
- **Reisen mellom stedene i koden logges som før,** med linjer og tider. Stedene står i det offentlige repoet fra før. Endres ett av stedene, er reisen en annen og logges som under.
- **Andre lagrede reiser logges som engangsreisen:** et merke sender at det ble laget, teksten og overgangstidene; `vehicle_followed` sender ikke linjen. En linje og et klokkeslett sammen kan slås opp i rutetidene.
- **`network_built`** sendes når et nett for en lagret reise bygges: antall linjer, varianter, holdeplasser og kandidater, raskeste vei i sekunder hver vei, og tidsbruk. Ingen steder og ingen linjenummer.
- **Listen over linjer brukeren aldri vil ha,** logges ikke.
- **Id-en til en lagret reise** er tilfeldig og logges ikke.

## Ikke avgjort

- Om reisene skal kunne flyttes opp og ned i listen. De står i den rekkefølgen de ble laget.
- Om andre lagrede reiser enn jobbreisen skal logges fullt ut. Det ville røpe stedene.
- Om «Flybussen» også skal gjelde flybusser andre steder i landet, om en reise legges dit.

## Endret 29. november 2026: etter kodegjennomgang

- **Listen leser ikke rutenettene.** Linjetall, byggedato og linjelisten et rutenett ble bygget med, noteres i `trip-built:v1` når nettet lagres. For et nett fra før dette leses nettet én gang, og noteres.
- **Ombygging henter linjenettet én gang.** Når linjelisten endres, hentes hvordan alle linjene går én gang og deles av alle reisene som bygges på nytt.
- **Nøklene til den gamle motoren fjernes** fra telefonen ved oppstart: `alternatives:v1`–`v4` og `mapping-settings:v1`.
