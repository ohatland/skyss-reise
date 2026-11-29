import type { PlannedTrip, TripCard } from '@/engine/trips';
import { log, type LogProperties, type LogValue } from '@/logging/logger';
import type { StopRef, TripId } from '@/model/types';
import type { OnBoardState } from '@/onboard/store';

/**
 * «Merk»: the flag button that saves a moment worth looking at later, with what
 * the app showed. One press sends `mark_created` at once; category and note are
 * optional and follow as `mark_noted` with the same `mark_id`.
 * See docs/design/merk-og-logg.md.
 */

/** The categories the user confirmed on 13 November 2026. */
export const MARK_CATEGORIES = ['Feil tid', 'Mangler alternativ', 'Uklart', 'Treg app', 'Idé'] as const;
export type MarkCategory = (typeof MARK_CATEGORIES)[number];

export type MarkScreen = 'before_departure' | 'on_board';

/**
 * The name of a stop, but not of the traveller's own places: home and work have
 * ids of the form `place:<id>` (see `placeRef`), and their names are addresses.
 */
export function publicStopName(stop: StopRef | null | undefined): string | null {
  return stop && !stop.id.startsWith('place:') ? stop.name : null;
}

/**
 * One card as the screen showed it: vehicles, stops and times, never the
 * traveller's own places. Of a one-off trip, what tells where it goes is left
 * out too: the stops, the headings, the journeys, and the walks, which tell
 * how far the traveller is from a stop.
 */
export function cardSnapshot(card: PlannedTrip | TripCard, best: boolean, tripType?: TripId): LogValue {
  const hidden = tripType === 'oneOff';
  const trip = card;
  return {
    best,
    left: trip.left,
    leaveAt: hidden ? null : trip.leaveAt,
    departure: trip.departure.expected,
    departureAimed: trip.departure.aimed,
    departureMarking: trip.departureMarking.kind,
    arrival: trip.arrival,
    arrivalRealtime: trip.arrivalRealtime,
    alternatives: 'alternatives' in card ? card.alternatives.length : 0,
    rides: trip.rows.flatMap((row) =>
      row.kind === 'ride'
        ? [
            {
              line: row.line,
              mode: row.mode,
              destination: hidden ? null : row.destination,
              from: hidden ? null : publicStopName(row.from),
              fromPlatform: hidden ? null : row.fromPlatform,
              to: hidden ? null : publicStopName(row.to),
              toPlatform: hidden ? null : row.toPlatform,
              departure: row.departure.expected,
              departureAimed: row.departure.aimed,
              arrival: row.arrival.expected,
              started: row.started,
              marginSeconds: row.transfer?.marginSeconds ?? null,
              marginStatus: row.transfer?.status ?? null,
            },
          ]
        : [],
    ),
    walkSeconds: hidden ? null : trip.rows.flatMap((row) => (row.kind === 'walk' ? [row.seconds] : [])),
  };
}

export interface FrontPageView {
  tripType: TripId;
  /** The plan on the screen, with the time it is for. */
  plan: { at: string; trips: TripCard[]; hidden: TripCard[]; left?: TripCard[] } | null;
  noRoutes: boolean;
  failed: boolean;
  showHidden: boolean;
  /** Which engine made the cards: the search in the route network, or the saved alternatives of the old front page. */
  engine?: 'network' | 'saved';
}

/** What the front page shows at this moment. */
export function frontPageSnapshot(view: FrontPageView): LogProperties {
  const shown = view.plan?.trips ?? [];
  const hidden = view.plan?.hidden ?? [];
  return {
    screen: 'before_departure' satisfies MarkScreen,
    tripType: view.tripType,
    engine: view.engine ?? 'saved',
    planAt: view.plan?.at ?? null,
    noRoutes: view.noRoutes,
    failed: view.failed,
    showHidden: view.showHidden,
    hiddenCards: hidden.length,
    justLeft: view.plan?.left?.length ?? 0,
    cardList: [...shown, ...(view.plan?.left ?? []), ...(view.showHidden ? hidden : [])].map((card, index) =>
      cardSnapshot(card, index === 0 && shown.length > 0, view.tripType),
    ),
  };
}

/** What the on-board screen shows at this moment. */
export function onBoardSnapshot(state: OnBoardState, showHidden: boolean): LogProperties {
  const { session, plan, question } = state;
  const vehicle = plan?.vehicle ?? null;
  // Where a one-off trip goes is not logged.
  const oneOff = session.tripType === 'oneOff';
  const cards = plan ? [...plan.trips, ...(showHidden ? plan.hidden : [])] : [];
  return {
    screen: 'on_board' satisfies MarkScreen,
    tripType: session.tripType,
    planAt: plan?.at ?? null,
    failed: state.failed,
    over: state.over,
    showHidden,
    hiddenCards: plan?.hidden.length ?? 0,
    session: {
      line: vehicle?.line ?? state.boarded.line,
      destination: oneOff ? null : (vehicle?.destination ?? state.boarded.destination),
      serviceJourneyId: oneOff ? null : session.following.serviceJourneyId,
      date: session.following.date,
      boardedAt: vehicle?.boarding && !oneOff ? publicStopName(vehicle.boarding.stop) : null,
      gotOffAt: vehicle?.gotOff && !oneOff ? publicStopName(vehicle.gotOff.stop) : null,
      gotOff: Boolean(session.following.gotOffAt),
      started: vehicle?.started ?? null,
      live: vehicle?.live ?? null,
      answers: session.answers.length,
      question: question ? { kind: question.kind, stop: question.kind === 'gotOff' && !oneOff ? publicStopName(question.stop) : null } : null,
      planHolds: plan?.planHolds ?? null,
      planReason: plan?.planReason ?? null,
    },
    cardList: cards.map((card) => cardSnapshot(card, card === plan?.activePlan, session.tripType)),
  };
}

/** A short id that ties a note to its mark. Not secret and not tied to the user. */
export function newMarkId(now: Date = new Date()): string {
  return `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** The press: saves the moment at once, before any sheet is shown. Returns the id the note will use. */
export function sendMark(snapshot: LogProperties, now: Date = new Date()): string {
  const markId = newMarkId(now);
  log.event('mark_created', { ...snapshot, markId, markedAt: now.toISOString() });
  return markId;
}

/** The optional category and note, from the sheet or later. Sends nothing when both are empty. */
export function sendMarkNote(markId: string, category: MarkCategory | null, note: string, now: Date = new Date()): boolean {
  const text = note.trim();
  if (!category && !text) return false;
  log.event('mark_noted', { markId, category, note: text || null, notedAt: now.toISOString() });
  return true;
}
