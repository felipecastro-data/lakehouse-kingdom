// The level checker: tries every possible build of a round and lists the ones that win.
import { hasCounters } from './gold';
import { hasRules } from './quality';
import { type Build, type Level, type Round, choose, costOf, isReady, run, stationById } from './simulation';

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
  const builds = hasCounters(round) || hasRules(round) ? withSettings(level, round.start) : round.road ? allSettings(level, round.start[0]!).map((id) => [id]) : round.inputs.length === 1 ? allBuilds(round.stations, round.start.length).flatMap((build) => withSettings(level, build)) : allGateBuilds(level, round);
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

/** With gates in between, it matters which plot a station is on. So this fills every plot, and tries every setting of every gate. */
function allGateBuilds(level: Level, round: Round): Build[] {
  let builds: Build[] = [[]];
  for (const [plot, start] of round.start.entries()) {
    const isGate = round.inputs.some(({ gate }) => gate === plot);
    const gates = isGate ? allSettings(level, start!) : [];
    builds = builds.flatMap((build) => {
      const slots = isGate ? gates : [null, ...round.stations.filter((id) => !build.includes(id))];
      return slots.map((slot) => [...build, slot]);
    });
  }
  return builds;
}

/** The same build with every choice of settings. */
function withSettings(level: Level, build: Build): Build[] {
  return build.reduce<Build[]>((builds, id) => builds.flatMap((before) => allSettings(level, id!).map((choice) => [...before, choice])), [[]]);
}

function allSettings(level: Level, gate: string): string[] {
  let gates = [gate];
  for (const [i, { options }] of (stationById(level, gate).settings ?? []).entries()) {
    gates = gates.flatMap((id) => options.map((option) => choose(level, id, i, option.id)));
  }
  // A setting that does not count gives the same gate more than once.
  return [...new Set(gates)].filter((id) => isReady(level, id));
}
