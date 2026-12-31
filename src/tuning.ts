// The time model of a tuned run: how long each stage takes with the chosen settings, and what slows it down.
// The minutes are invented. What the settings do is Spark's behaviour with Adaptive Query Execution off.
import type { Goods, Issue, Outcome, Row, Run, Step } from './simulation';

/** The settings on the foreman's desk. */
export interface Tuning {
  type: 'tune';
  /** spark.sql.shuffle.partitions */
  partitions: number;
  /** spark.sql.autoBroadcastJoinThreshold, as text for the code and in GB. */
  threshold: string;
  thresholdGb: number;
  /** broadcast(customers): overrides Spark's own size check. */
  hint: boolean;
  /** spark.default.parallelism. DataFrames ignore it, so nothing here reads it except the code. */
  parallelism?: number;
  workers: number;
  /** spark.executor.memory */
  memoryGb: number;
  /** The price of one worker. */
  credits: number;
}

/** How much data a shipment brings, and when it must be there. */
export interface Load {
  ordersGb: number;
  /** The table that is joined, if there is one. */
  customersGb?: number;
  deadline: number;
}

export interface Stage {
  name: string;
  tasks: number;
  cores: number;
  gbPerTask: number;
  /** One task per core at a time, so the tasks go in waves. */
  waves: number;
  minutes: number;
  spills: boolean;
  /** Customers is copied to every worker instead of shuffled. */
  broadcast?: boolean;
}

export const CORES_PER_WORKER = 4;
/** Spark's own limit for a table that is broadcast. */
const MAX_BROADCAST_GB = 8;
/** Of the executor's memory, the part Spark uses for work: spark.memory.fraction. */
const MEMORY_FRACTION = 0.6;
/** A file is read in parts of this size. */
const READ_GB = 0.125;
/** One wagon on the board. */
const BLOCK_GB = 8;

// Invented, so the game can be played with a clock.
const READ_MINUTES_PER_GB = 1;
const SHUFFLE_MINUTES_PER_GB = 2;
const SEND_MINUTES_PER_GB = 1;
const TASK_START_MINUTES = 1 / 60;
const SPILL_FACTOR = 3;

/** The memory one task can work with. */
export function memoryPerTask({ memoryGb }: Tuning): number {
  return (memoryGb * MEMORY_FRACTION) / CORES_PER_WORKER;
}

/** The tasks that run at the same time in the first wave, which is the fullest. */
export function busyCores({ tasks, cores, broadcast }: Stage): number {
  // With a broadcast, the tasks that have the orders also add the names.
  return broadcast ? cores : Math.min(tasks, cores);
}

export function isBroadcast({ hint, thresholdGb }: Tuning, customersGb: number): boolean {
  return hint || customersGb <= thresholdGb;
}

export function stagesOf(tuning: Tuning, { ordersGb, customersGb }: Load): Stage[] {
  const cores = tuning.workers * CORES_PER_WORKER;
  const shuffle = (name: string, gb: number): Stage => {
    const tasks = tuning.partitions;
    const gbPerTask = gb / tasks;
    const waves = Math.ceil(tasks / cores);
    const spills = gbPerTask > memoryPerTask(tuning);
    return { name, tasks, cores, gbPerTask, waves, spills, minutes: waves * (gbPerTask * SHUFFLE_MINUTES_PER_GB * (spills ? SPILL_FACTOR : 1) + TASK_START_MINUTES) };
  };
  const reads = Math.ceil(ordersGb / READ_GB);
  const stages: Stage[] = [
    { name: 'Read orders', tasks: reads, cores, gbPerTask: READ_GB, waves: Math.ceil(reads / cores), spills: false, minutes: (ordersGb * READ_MINUTES_PER_GB) / cores },
    shuffle('Remove repeats', ordersGb),
  ];
  if (customersGb === undefined) return stages;
  if (!isBroadcast(tuning, customersGb)) return [...stages, shuffle('Add names', ordersGb + customersGb)];
  return [...stages, { name: 'Add names', tasks: tuning.workers, cores, gbPerTask: customersGb, waves: 1, spills: false, minutes: customersGb * SEND_MINUTES_PER_GB, broadcast: true }];
}

export function minutesOf(stages: Stage[]): number {
  return stages.reduce((sum, { minutes }) => sum + minutes, 0);
}

/** The run in the form that the board plays back. The rows are always right, so only time and memory can go wrong. */
export function tunedRun(tuning: Tuning, load: Load, stations: Step['station'][]): Run {
  const { ordersGb, customersGb } = load;
  const block = (id: string, tag: string, goods: Goods): Row => ({ id, name: `Block ${tag}`, tag, goods, values: {} });
  const orders = Array.from({ length: Math.ceil(ordersGb / BLOCK_GB) }, (_, i) => block(`block ${i + 1}`, String(i + 1), 'ore'));
  const inputs: Run['inputs'] = [{ rows: orders, types: {} }];
  const customers = block('customers', 'C', 'scrolls');
  if (customersGb !== undefined) inputs.push({ rows: [customers], types: {}, gate: stations.length - 1 });

  const stages = stagesOf(tuning, load);
  const refused = customersGb !== undefined && isBroadcast(tuning, customersGb) && customersGb > MAX_BROADCAST_GB;
  const steps = stages.map((stage, plot): Step => {
    const joins = plot === 2;
    const outcomes = orders.map((row): Outcome => ({ status: joins && refused ? 'stopped' : 'passed', before: row, after: row }));
    if (joins) outcomes.push({ status: refused ? 'error' : 'used', side: 1, before: customers, after: customers });
    return { plot, station: stations[plot], outcomes, types: {}, stage };
  });
  return { inputs, steps, output: refused ? [] : orders, stopped: refused, issues: refused ? [broadcastIssue(tuning, customersGb)] : findDelays(tuning, load, stages) };
}

function broadcastIssue({ hint, threshold }: Tuning, customersGb: number): Issue {
  const why = hint ? 'broadcast() overrides Spark\'s own size check.' : `A threshold of ${threshold} allows it.`;
  return { kind: 'refused_broadcast', step: 2, message: `Cannot broadcast the table that is larger than ${MAX_BROADCAST_GB} GB: customers is ${size(customersGb)}. ${why}` };
}

/** Nothing is wrong with a run that is on time, however it got there. A late one gets every cause, the slowest stage first. */
function findDelays(tuning: Tuning, { customersGb, deadline }: Load, stages: Stage[]): Issue[] {
  const total = minutesOf(stages);
  if (total <= deadline) return [];
  const causes = stages.flatMap((stage, step): (Issue & { minutes: number })[] => {
    const { name, tasks, cores, gbPerTask, minutes, spills } = stage;
    const found: string[] = [];
    if (busyCores(stage) < cores) found.push(`"${name}" had only ${tasks} tasks, so ${cores - tasks} of the ${cores} cores had nothing to do.`);
    if (spills) found.push(`"${name}" gave each task ${size(gbPerTask)}, but a task has ${size(memoryPerTask(tuning))} of memory. The rest spilled to disk.`);
    if (gbPerTask * SHUFFLE_MINUTES_PER_GB < TASK_START_MINUTES) found.push(`"${name}" cut the work into ${tasks} tiny tasks. Starting them took longer than the work.`);
    if (step === 2 && !stage.broadcast && customersGb! < BLOCK_GB) found.push(`Customers is only ${size(customersGb!)}, but every order was shuffled again to meet it.`);
    return found.map((message) => ({ kind: 'slow', step, message, minutes }));
  });
  causes.sort((a, b) => b.minutes - a.minutes);
  const slowest = stages.indexOf(stages.reduce((a, b) => (b.minutes > a.minutes ? b : a)));
  if (!causes.length) causes.push({ kind: 'slow', step: slowest, message: 'Every core was busy and nothing spilled. There are too few of them for this much data.', minutes: 0 });
  return [
    { kind: 'late', step: causes[0].step, message: `The orders arrived after ${total.toFixed(1)} minutes. The deadline was ${deadline}.` },
    ...causes.map(({ kind, step, message }) => ({ kind, step, message })),
  ];
}

export function size(gb: number): string {
  return gb < 1 ? `${Math.round(gb * 1000)} MB` : `${Number(gb.toFixed(1))} GB`;
}

export function tuningCode(tuning: Tuning | undefined, target: string, joins: boolean): { text: string; plot?: number }[] {
  if (!tuning) return [{ text: '# The foreman\'s desk still needs its settings' }];
  const { partitions, threshold, hint, parallelism, workers, memoryGb } = tuning;
  const conf = (name: string, value: string | number) => ({ text: `spark.conf.set("${name}", ${typeof value === 'number' ? value : `"${value}"`})` });
  return [
    { text: '# Set when the compute starts' },
    { text: `# ${workers} workers with ${CORES_PER_WORKER} cores each` },
    { text: `# spark.executor.memory ${memoryGb}g` },
    ...(parallelism ? [{ text: `# spark.default.parallelism ${parallelism}` }] : []),
    { text: '' },
    conf('spark.sql.adaptive.enabled', 'false'),
    conf('spark.sql.shuffle.partitions', partitions),
    ...(joins ? [conf('spark.sql.autoBroadcastJoinThreshold', threshold)] : []),
    { text: '' },
    { text: 'orders = spark.read.table("bronze.orders")', plot: 0 },
    { text: 'silver = orders.dropDuplicates(["order_id"])', plot: 1 },
    ...(joins
      ? [
          { text: 'customers = spark.read.table("silver.customers")', plot: 2 },
          { text: `silver = silver.join(${hint ? 'broadcast(customers)' : 'customers'}, "customer_id", "left")`, plot: 2 },
        ]
      : []),
    { text: `silver.write.mode("overwrite").saveAsTable("${target}")` },
  ];
}
