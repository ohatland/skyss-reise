import { departureMarking } from '@/core/departure-marking';
import { marginStatus } from '@/core/transfer';
import { keepsTimetable } from '@/engine/rides';
import type { RideRow, TripCard, TripRow } from '@/engine/trips';
import { TRIP_TYPES } from '@/model/places';
import { placeRef, type TripTypeId } from '@/model/types';
import { momentAt, type FoundRide, type NextBusCard } from '@/network/search';

/**
 * A card from the search in the network in the shape the app's cards have,
 * so that the same card is drawn whichever engine made it. The platform is
 * there for a vehicle whose forecast has been looked up. Entur's walking times
 * at a change are not known to the network, and are left out.
 */
export function toTripCard(card: NextBusCard, tripType: TripTypeId, date: string, nowSeconds = -Infinity): TripCard {
  const at = (seconds: number) => momentAt(date, seconds);
  const type = TRIP_TYPES[tripType];
  const [from, to] = [placeRef(type.from), placeRef(type.to)];
  const stopRef = (stop: { id: string; name: string }) => ({ id: stop.id, name: stop.name });

  const rideRow = (ride: FoundRide): RideRow => {
    const departure = { aimed: at(ride.aimedDeparts), expected: at(ride.departs), realtime: ride.live };
    const marking = departureMarking({ aimedTime: departure.aimed, expectedTime: departure.expected, realtime: true });
    return {
      kind: 'ride',
      line: ride.line,
      mode: ride.mode,
      destination: ride.destination,
      serviceJourneyId: ride.journeyId,
      date,
      from: stopRef(ride.from),
      fromPlatform: ride.fromPlatform,
      to: stopRef(ride.to),
      toPlatform: ride.toPlatform,
      departure,
      arrival: { aimed: at(ride.aimedArrives), expected: at(ride.arrives), realtime: ride.live },
      // A forecast that agrees with the timetable is real time only for a vehicle that is under way.
      marking: marking.kind === 'realtime' && !ride.live ? { kind: 'scheduled' } : marking,
      started: ride.live,
      precise: !ride.live && keepsTimetable(ride.mode),
      predictionInaccurate: false,
      typicalDelay: { departure: null, arrival: null },
      transfer:
        ride.marginSeconds === null
          ? null
          : {
              marginSeconds: ride.marginSeconds,
              status: marginStatus(ride.marginSeconds),
              walkSeconds: ride.walkSecondsBefore,
              // The only walk the network knows at a change is the one between two stops, and that one is counted.
              walkCounted: ride.walkSecondsBefore > 0,
              arrivalIfMissed: null,
            },
    };
  };

  const rows: TripRow[] = [];
  const [first] = card.rides;
  const last = card.rides[card.rides.length - 1];
  if (card.walkSecondsBefore > 0) rows.push({ kind: 'walk', position: 'start', from, to: stopRef(first.from), seconds: card.walkSecondsBefore });
  card.rides.forEach((ride, k) => {
    if (k > 0 && ride.walkSecondsBefore > 0) {
      rows.push({ kind: 'walk', position: 'between', from: stopRef(card.rides[k - 1].to), to: stopRef(ride.from), seconds: ride.walkSecondsBefore });
    }
    rows.push(rideRow(ride));
  });
  if (card.walkSecondsAfter > 0) rows.push({ kind: 'walk', position: 'end', from: stopRef(last.to), to, seconds: card.walkSecondsAfter });

  const firstRow = rows.find((row): row is RideRow => row.kind === 'ride')!;
  const scheduledStart = first.aimedDeparts - card.walkSecondsBefore;
  const scheduledEnd = last.aimedArrives + card.walkSecondsAfter;
  return {
    id: card.rides.map((ride) => `${ride.journeyId}@${date}:${ride.from.id}>${ride.to.id}`).join('|'),
    // One card per vehicle to board next.
    cardKey: `${first.journeyId}@${date}`,
    rows,
    from: card.walkSecondsBefore > 0 && card.leaveAt >= nowSeconds ? from : stopRef(first.from),
    to: card.walkSecondsAfter > 0 ? to : stopRef(last.to),
    // Once the traveller should have set out, the card tells when the vehicle leaves and not when to go.
    leaveAt: card.walkSecondsBefore > 0 && card.leaveAt >= nowSeconds ? at(card.leaveAt) : null,
    left: false,
    departure: firstRow.departure,
    departureMarking: firstRow.marking,
    arrival: at(card.arrival),
    arrivalRealtime: last.live,
    durationSeconds: card.arrival - card.leaveAt,
    scheduledDurationSeconds: scheduledEnd - scheduledStart,
    typicalArrivalDelay: null,
    alternatives: [],
  };
}
