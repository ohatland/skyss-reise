import { formatClock } from '@/core/time';
import type { StopRef } from '@/model/types';
import type { Boarded, NextVehicle } from '@/onboard/session';

/** How far ahead the vehicles to board are listed. */
export const BOARDING_AHEAD_SECONDS = 30 * 60;

/** One vehicle the traveller can say they are on: where and when it is boarded. */
export interface BoardingChoice {
  serviceJourneyId: string;
  /** Service date of the journey. With the journey id it identifies the vehicle. */
  date: string;
  line: string;
  destination: string;
  stop: StopRef;
  /** Platform letter where the stop has one, otherwise null. */
  platform: string | null;
  /** Timetable, ISO 8601 with offset. */
  aimed: string;
  /** Entur's forecast, equal to the timetable when it has nothing better. */
  expected: string;
  /** The vehicle has passed the stop: its departure is behind the moment asked about. */
  passed: boolean;
}

/** The vehicles to board at one stop, in the order they leave. */
export interface BoardingStop {
  stop: StopRef;
  choices: BoardingChoice[];
}

/** The word for a vehicle that has passed the stop: "07:10 passert". */
export const PASSED_WORD = 'passert';

/**
 * The time of a vehicle in the picker: when it leaves the stop, and the
 * timetable time to strike through where the two differ. No words for
 * real time or timetable: the struck time alone tells that they differ.
 */
export function choiceTimes(choice: Pick<BoardingChoice, 'aimed' | 'expected'>): { clock: string; struck: string | null } {
  const clock = formatClock(choice.expected);
  const aimed = formatClock(choice.aimed);
  return { clock, struck: aimed === clock ? null : aimed };
}

/** Where the vehicle is headed, with the platform where the stop has several: "Bergen busstasjon · plattform D". */
export function choiceDestination(choice: Pick<BoardingChoice, 'destination' | 'platform'>): string {
  return choice.platform ? `${choice.destination} · plattform ${choice.platform}` : choice.destination;
}

/** The row read as a whole by a screen reader. */
export function describeChoice(choice: BoardingChoice): string {
  const { clock, struck } = choiceTimes(choice);
  return [
    `${choice.line} mot ${choiceDestination(choice)}`,
    `${clock}${choice.passed ? `, ${PASSED_WORD}` : ''}`,
    ...(struck ? [`rutetid ${struck}`] : []),
  ].join('. ');
}

/** What on board starts from when the traveller picks the vehicle. */
export function boardingOfChoice(choice: BoardingChoice): Boarded & { line: string; destination: string } {
  const { serviceJourneyId, date, line, destination } = choice;
  return { serviceJourneyId, date, boardedAt: choice.stop.id, line, destination };
}

/** The same vehicle as the one a trip that is going changes to, when the traveller picks it while waiting at a stop. */
export function nextVehicleOfChoice(choice: BoardingChoice): NextVehicle {
  const { serviceJourneyId, date, line, destination, stop, platform } = choice;
  return { serviceJourneyId, date, line, destination, stop, platform, departure: choice.expected };
}

/** A stop the traveller may have changed at, and the vehicles to pick there and at the stops around it. */
export interface BoardingPlace {
  /** The stop place where the traveller got off. */
  id: string;
  name: string;
  /** The trip told the traveller to change here. */
  told: boolean;
  stops: BoardingStop[];
}

/** The heading over the vehicles of later legs, in the picker before a trip. */
export const FURTHER_ALONG = 'Lenger fram på reisen';

/**
 * The place whose vehicles are shown: the one the traveller picked, otherwise
 * the last one the trip told them to change at, otherwise the last one. `places`
 * has the last one first. Null when there are none.
 */
export function placeShown(places: BoardingPlace[], picked: string | null): BoardingPlace | null {
  return places.find((place) => place.id === picked) ?? places.find((place) => place.told) ?? places[0] ?? null;
}
