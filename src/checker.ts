// The level checker: tries every possible build of a round and lists the ones that win.
import { type Build, type Level, type Round, costOf, run } from './simulation';

export interface Check {
  builds: Build[];
  /** Builds that get every shipment right. */
  winners: Build[];
  /** Winners that also fit the credit budget. */
  inBudget: Build[];
  /** Builds that get today right and fail a later shipment. */
  todayOnly: Build[];
}

export function checkRound(level: Level, round: Round): Check {
  const builds = allBuilds(round.stations, round.start.length);
  const isCorrect = (build: Build, shipment: number) => run(level, round, build, round.shipments[shipment]).issues.length === 0;
  const todayRight = builds.filter((build) => isCorrect(build, 0));
  const winners = todayRight.filter((build) => round.shipments.every((_, i) => isCorrect(build, i)));
  return {
    builds,
    winners,
    inBudget: winners.filter((build) => costOf(level, build) <= (round.budget ?? Infinity)),
    todayOnly: todayRight.filter((build) => !winners.includes(build)),
  };
}

/** Every order of every choice of stations, each used at most once. Empty plots do nothing, so only the order counts. */
export function allBuilds(stations: string[], plots: number): Build[] {
  const builds: Build[] = [[]];
  // The list grows while it is read: each build is followed by every longer build that starts with it.
  for (const build of builds) {
    if (build.length === plots) continue;
    for (const id of stations) if (!build.includes(id)) builds.push([...build, id]);
  }
  return builds;
}
