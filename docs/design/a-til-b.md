# Reise fra A til B

En engangsreise mellom to steder brukeren velger. Skissert og godkjent 29. november 2026 («Ja, bygg den»).

Brukerens ord, 28. november 2026: «jeg vil også planlege en reise fra a til b, en "on off" reise». På spørsmål om stedene, 29. november: «Adresser og holdeplasser».

## Godkjent i skissen

- **Inngangen** er et tredje valg øverst på forsiden, «Annen», ved siden av «Til jobb» og «Fra jobb».
- **To felt, Fra og Til.** Mens brukeren skriver, kommer forslag fra Enturs stedsøk: holdeplasser (bussikon) og adresser (nålikon), med kommunen i liten skrift under. Under forslagene står «Sist brukt» med de siste stedene.
- **«Min posisjon»** er forhåndsvalgt i Fra-feltet. Posisjonen brukes bare til søket og logges ikke.
- **Bygging:** når begge stedene er valgt, bygges et rutenett for paret. Mens det bygges, står «Finner linjene mellom stedene…» og under, i liten skrift, «Tar noen sekunder første gang».
- **Kortene** er de samme som på forsiden, med samme regler, «Vis flere» og «Gå om bord». Over kortene står reisen på én linje («Min posisjon → Åsane terminal») med en knapp for å endre stedene. I feltene kan de to stedene byttes om.
- **Bare «nå».** Det kan ikke velges et senere avgangstidspunkt.
- **Siste reise huskes.** «Annen» viser den siste reisen som ble søkt, til brukeren bytter steder. Rutenettet for jobbreisene berøres ikke.
- **Stedene logges ikke.** Loggen får vite at en engangsreise ble søkt og hvor lang tid det tok, ikke adressene eller holdeplassene.
- **Gange fra en adresse** regnes som for hjemmeadressen: holdeplasser innen 2 km.

## Bygget 29. november 2026

På grenen `reise-a-til-b`. Det som står over, er fulgt. Hva som ble prøvd, står i [plan.md](../plan.md), «Steg 3».

### Målt: byggingen av nettet

På utviklingsmaskinen, i nettleseren mot Entur, søndag 29. november 2026 ca. kl. 15:20. Tiden er hele søket, fra begge stedene er valgt til reisen er klar. Rutetidene for døgnet hentes i tillegg første gang kortene vises.

| Fra | Til | Tid |
|---|---|---|
| Torgallmenningen 8 | Åsane terminal | 5,8 s (75 linjer, 444 varianter, 1469 holdeplasser, 0,52 MB lagret) |
| Bergen busstasjon (simulert posisjon) | Torgallmenningen 8 | 5,1 s (31 linjer) |
| Åsane terminal (simulert posisjon) | Torgallmenningen 8 | 6,8 s |
| Åsane terminal (simulert posisjon) | Bergen busstasjon | 7,5 s og 8,1 s |
| Åsane terminal (simulert posisjon) | Åsane i Stad, ingen vei | 8,7 s |
| Samme par, stedene byttet om | | 4 ms, nettet brukes om igjen |

Tiden på telefonen er ikke målt. Den logges som `one_off_searched`.

### Mine valg, ikke brukerens ord

- **Søket starter av seg selv** når begge stedene er valgt, uten egen knapp. Skal begge byttes, må «Endre» trykkes to ganger.
- **Tekstene** «Endre», «Avbryt», «Adresse eller holdeplass», «Finner posisjonen din…», «Ingen steder funnet», «Fant ingen vei mellom stedene.», «Fikk ikke posisjonen din. Skriv stedet selv.», «Fikk ikke posisjonen din. Kortene gjelder der du søkte fra.» og, på kartet, «Ingen reise er valgt ennå, så det er ingen linjer å vise.»
- **Uten tilgang til posisjonen** står Fra tomt, som foreslått i skissen. Appen spør om tilgang første gang «Annen» åpnes.
- **Posisjonen leses på nytt** hver gang «Annen» kommer fram når reisen går fra eller til «Min posisjon». Har brukeren flyttet seg mer enn 500 m fra der nettet ble bygget, bygges det på nytt. En posisjon som er mer unøyaktig enn 1 km, brukes ikke.
- **Posisjonen lagres på telefonen** sammen med nettet for siste reise, for å kunne se om brukeren har flyttet seg. Den sendes ikke til Entur og logges ikke, og «Min posisjon» står ikke under «Sist brukt».
- **Nettet brukes om igjen** for samme par, også med stedene byttet om, i inntil sju dager.
- **En holdeplass er alle stoppestedene med samme navn** innen 500 m. Enturs stedsøk gir for eksempel Bergen busstasjon som ett sted ingen linje stopper på; linjene stopper på delene. En holdeplass ingen av linjene stopper på, regnes som en adresse.
- **Forslagene** er inntil åtte, bare i Vestland. Butikker, bydeler og grupper av holdeplasser er utelatt. «Sist brukt» har inntil fem steder.
- **Reisen om bord beholder sitt eget nett.** Et nytt søk mens en engangsreise er i gang, endrer ikke turen.
- **Merket fra en engangsreise** har linjer og tider, men ikke holdeplasser, retning, plattformer, turens id eller gangtider. *Linje og klokkeslett sammen kan likevel slås opp i rutetidene og fortelle hvilken holdeplass det var.*
- **Loggen ellers** får `one_off_searched` (om det gikk, om nettet ble bygget, om det fantes en vei, og tidsbruk) og de vanlige hendelsene for oppdateringer, uten linjen brukeren er på.

## Ikke avgjort

- Hvor lang tid byggingen tar på telefonen.
- Om merker fra en engangsreise også skal være uten linjer og tider, se over.
