// The level on screen: it keeps what the player has built and where the playback is, and draws the page around the board.
import type { BoardScene, Look } from './BoardScene';
import { isMuted, play, setMuted } from './sound';
import { roadStops } from './iso';
import { type Crystal, crystalsAt, lastMoment } from './playback';
import {
  type Build,
  type Issue,
  type Level,
  type Row,
  type Run,
  type Status,
  type Types,
  castFor,
  costOf,
  run as runPipeline,
  show,
  stationById,
  toCode,
} from './simulation';

const STEPS_PER_SECOND = 0.4;
const SPEEDS = [1, 2, 4];
/** A press that moves less than this many CSS pixels is a click, not a drag. */
const CLICK_DISTANCE = 5;
/** How close to a plot a station must be dropped, in world units. */
const SNAP_DISTANCE = 130;

const element = (id: string) => document.getElementById(id)!;

export function startGame(level: Level, scene: BoardScene): void {
  let roundIndex = 0;
  let round = level.rounds[0];
  let build: Build = [];
  let history: Build[] = [];
  let shipment = 0;
  let run: Run;
  let moment = 0;
  let playing = false;
  /** The run has been played to the end since the last change, so its problems may be shown. */
  let finished = false;
  let speed = 1;
  /** What the data panel shows: a crystal, a stop on the road, or whatever the playback is at. */
  let inspected: { row: number } | { stop: number } | undefined;
  let message = '';
  let drawnStep = -1;
  /** The frame in which the playback reaches the end still counts as playing. */
  let justEnded = false;

  scene.onFrame = (delta) => {
    if (playing) {
      const end = lastMoment(run);
      moment = Math.min(end, moment + (delta / 1000) * STEPS_PER_SECOND * speed);
      if (moment === end) {
        playing = false;
        finished = true;
        justEnded = true;
        drawPage();
        play(run.issues.length ? 'problem' : 'success');
      }
    }
    drawMoment();
  };
  scene.onView = placeLabels;
  scene.onHappening = play;
  scene.onCrystalClick = (row) => {
    inspected = { row };
    drawPage();
  };
  element('board').addEventListener(
    'wheel',
    (event) => {
      // Labels lie over the board, so pass scrolling on to it.
      if (event.target === document.querySelector('#game canvas') || element('banner').contains(event.target as Node)) return;
      event.preventDefault();
      document.querySelector('#game canvas')!.dispatchEvent(new WheelEvent('wheel', event));
    },
    { passive: false },
  );
  openRound(0);

  function openRound(index: number): void {
    roundIndex = index;
    round = level.rounds[index];
    history = [];
    message = '';
    scene.setRoad(roadStops(round.start.length));
    setBuild([...round.start]);
  }

  function setBuild(next: Build): void {
    build = next;
    openShipment(0);
    scene.setBuildings(build.map((id) => (id === null ? null : stationById(level, id).op)));
    drawPage();
  }

  function openShipment(index: number): void {
    shipment = index;
    run = runPipeline(level, round, build, round.shipments[index]);
    moment = 0;
    playing = false;
    finished = false;
    inspected = undefined;
  }

  // --- Building ---

  function change(next: Build): void {
    if (next.every((id, plot) => id === build[plot])) return;
    history.push(build);
    message = '';
    play(next.filter(Boolean).length < build.filter(Boolean).length ? 'removed' : 'placed');
    setBuild(next);
  }

  /** Puts a station on a plot. A station that is already there swaps places, or goes back to the tray. */
  function place(id: string, plot: number): void {
    const from = build.indexOf(id);
    const next = [...build];
    if (from >= 0) next[from] = build[plot];
    next[plot] = id;
    change(next);
  }

  function placeOnFirstEmpty(id: string): void {
    const plot = build.indexOf(null);
    if (plot >= 0) return place(id, plot);
    message = 'Every plot is taken. Remove a station first, or drag this one onto it.';
    drawPage();
  }

  function remove(id: string): void {
    change(build.map((other) => (other === id ? null : other)));
  }

  function undo(): void {
    const previous = history.pop();
    if (previous) setBuild(previous);
  }

  /** Lets the mouse drag a station from the tray or from a plot. A press without movement stays a click. */
  function draggable(source: HTMLElement, id: string): void {
    source.addEventListener('pointerdown', (down) => {
      if (down.button !== 0 || (down.target as HTMLElement).closest('.remove')) return;
      let ghost: HTMLElement | undefined;
      const listening = new AbortController();
      const { signal } = listening;
      const finish = () => {
        listening.abort();
        ghost?.remove();
        document.body.classList.remove('dragging');
        markTarget(undefined);
      };

      window.addEventListener('pointermove', (move) => {
        if (!ghost) {
          if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < CLICK_DISTANCE) return;
          ghost = h('div', { class: 'ghost' }, stationById(level, id).name);
          document.body.append(ghost);
          document.body.classList.add('dragging');
        }
        ghost.style.translate = `${move.clientX}px ${move.clientY}px`;
        markTarget(plotUnder(move));
      }, { signal });

      window.addEventListener('pointerup', (up) => {
        const dragged = ghost !== undefined;
        finish();
        if (!dragged) return;
        // The browser still sends a click after a drag that ends where it began.
        const swallow = (click: Event) => click.stopPropagation();
        window.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));

        const plot = plotUnder(up);
        if (plot !== undefined) place(id, plot);
        else if (build.includes(id) && element('controls').contains(document.elementFromPoint(up.clientX, up.clientY))) remove(id);
      }, { signal });

      window.addEventListener('pointercancel', finish, { signal });
      window.addEventListener('keydown', (key) => key.key === 'Escape' && finish(), { signal });
    });
  }

  function plotUnder({ clientX, clientY }: PointerEvent): number | undefined {
    const board = element('board').getBoundingClientRect();
    let nearest: number | undefined;
    let reach = SNAP_DISTANCE * scene.pageZoom();
    for (const plot of build.keys()) {
      const { x, y } = scene.stopOnPage(plot + 1);
      const distance = Math.hypot(clientX - board.left - x, clientY - board.top - y);
      if (distance < reach) [nearest, reach] = [plot, distance];
    }
    return nearest;
  }

  function markTarget(plot: number | undefined): void {
    for (const label of document.querySelectorAll('.stop')) {
      label.classList.toggle('target', plot !== undefined && label.getAttribute('data-stop') === String(plot + 1));
    }
  }

  // --- Playback ---

  function playOrPause(): void {
    message = '';
    if (!playing && moment === lastMoment(run)) moment = 0;
    playing = !playing;
    inspected = undefined;
    if (playing && matchMedia('(prefers-reduced-motion: reduce)').matches) moment = lastMoment(run);
    drawPage();
  }

  function goTo(next: number): void {
    playing = false;
    moment = Math.min(Math.max(next, 0), lastMoment(run));
    if (moment === lastMoment(run)) finished = true;
    inspected = undefined;
    drawPage();
  }

  /** Shows the moment just after something went wrong. */
  function goToIssue({ step, row }: Issue): void {
    goTo(step + 1);
    if (row !== undefined) inspected = { row };
    drawPage();
  }

  function lookOf({ row, state }: Crystal): Look {
    const issue = run.issues.find((candidate) => candidate.row === row.id);
    if (state === 'dropped' && issue?.kind === 'lost') return 'lost';
    if (issue?.kind === 'invented' && moment >= issue.step + 1) return 'wrong';
    return round.silver.some(({ name, required }) => required && row.values[name] === null) ? 'broken' : 'whole';
  }

  // --- Drawing ---

  /** Runs on every frame, so it only touches what moves. */
  function drawMoment(): void {
    scene.setCrystals(crystalsAt(run, moment, build.length + 1).map((crystal) => ({ ...crystal, look: lookOf(crystal) })), playing || justEnded);
    justEnded = false;
    const slider = document.querySelector<HTMLInputElement>('#slider');
    if (slider && slider.valueAsNumber !== moment) slider.value = String(moment);
    const step = Math.ceil(moment) + Math.floor(moment);
    if (step === drawnStep) return;
    drawnStep = step;
    drawData();
    drawCode();
  }

  function drawPage(): void {
    drawnStep = -1;
    keepFocus(() => {
      drawTop();
      drawLabels();
      drawTray();
      drawRunControls();
      drawGoal();
      drawBanner();
      drawMoment();
    });
  }

  function drawTop(): void {
    const cost = costOf(level, build);
    element('top').replaceChildren(
      h('h1', {}, 'Lakehouse Kingdom'),
      h('p', {}, `${level.region}: ${level.title}`),
      h('p', { class: 'chip' }, `Round ${roundIndex + 1} of ${level.rounds.length}: ${round.name}`),
      h('p', { class: 'chip' }, `Shipment: ${round.shipments[shipment].name}`),
      h(
        'p',
        { class: `chip credits ${round.budget !== undefined && cost > round.budget ? 'over' : ''}` },
        round.budget === undefined ? `${cost} credits` : `${cost} of ${round.budget} credits`,
      ),
    );
  }

  function drawLabels(): void {
    const stop = (index: number, name: string, kind: string, ...extra: HTMLElement[]) =>
      h(
        'div',
        { class: `stop ${kind}`, 'data-stop': String(index) },
        h('button', { class: 'name', 'data-key': `stop-${name}`, onclick: () => inspect(index) }, name),
        ...extra,
      );
    element('labels').replaceChildren(
      stop(0, 'Bronze mine', 'end'),
      ...build.map((id, plot) => {
        if (id === null) return h('div', { class: 'stop empty', 'data-stop': String(plot + 1) }, h('span', { class: 'name' }, `Plot ${plot + 1}`));
        const { name } = stationById(level, id);
        const label = stop(
          plot + 1,
          name,
          'station',
          h('button', { class: 'remove', 'aria-label': `Remove ${name}`, title: 'Remove', onclick: () => remove(id) }, '×'),
        );
        label.addEventListener('keydown', ({ key }) => {
          const to = plot + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0);
          if (to !== plot && to >= 0 && to < build.length) place(id, to);
          if (key === 'Delete' || key === 'Backspace') remove(id);
        });
        label.style.setProperty('--height', String(scene.heightOn(plot)));
        draggable(label, id);
        return label;
      }),
      stop(build.length + 1, 'Silver store', 'end'),
    );
    placeLabels();
  }

  function placeLabels(): void {
    const zoom = scene.pageZoom();
    for (const label of document.querySelectorAll<HTMLElement>('.stop')) {
      const { x, y } = scene.stopOnPage(Number(label.dataset.stop));
      label.style.translate = `${x}px ${y}px`;
      label.style.setProperty('--zoom', String(zoom));
    }
  }

  function inspect(stop: number): void {
    inspected = { stop };
    drawPage();
  }

  function drawTray(): void {
    // Placed stations keep their space here, so the board never changes size.
    element('tray').replaceChildren(
      ...round.stations.map((id) => {
        const { name, cost, op } = stationById(level, id);
        const placed = build.includes(id);
        // The wrapper around a cast is the same for every column, and it would push the part that matters off the card.
        const code = op.type === 'cast' ? castFor(op) : toCode(level, [id]).find(({ plot }) => plot === 0)!.text.trim();
        const card = h(
          'button',
          { class: 'card', 'data-key': `card-${id}`, title: code, disabled: placed, onclick: () => placeOnFirstEmpty(id) },
          h('strong', {}, name),
          h('span', { class: 'cost' }, placed ? 'placed' : `${cost} credits`),
          h('code', {}, code),
        );
        if (!placed) draggable(card, id);
        return card;
      }),
    );
  }

  function drawRunControls(): void {
    const end = lastMoment(run);
    const label = playing ? 'Pause' : moment > 0 && moment < end ? 'Resume' : finished ? 'Run again' : 'Run';
    const slider = h('input', {
      id: 'slider',
      type: 'range',
      min: '0',
      max: String(end),
      step: 'any',
      'aria-label': 'Position in the run',
      'data-key': 'slider',
      // Dragging to the end would show the result without a run, so the slider opens after the first one.
      disabled: !finished,
      oninput: () => {
        playing = false;
        moment = slider.valueAsNumber;
        inspected = undefined;
      },
      onchange: () => drawPage(),
    }) as HTMLInputElement;
    slider.valueAsNumber = moment;
    element('run').replaceChildren(
      h('button', { class: 'primary', 'data-key': 'run', onclick: playOrPause }, label),
      h('button', { 'data-key': 'back', disabled: moment === 0 && !playing, onclick: () => goTo(Math.ceil(moment) - 1) }, 'Step back'),
      h('button', { 'data-key': 'step', disabled: moment === end, onclick: () => goTo(Math.floor(moment) + 1) }, 'Step'),
      slider,
      h('button', { 'data-key': 'jump', disabled: !finished || !run.issues.length, onclick: () => goToIssue(run.issues[0]) }, 'Go to problem'),
      h('button', { 'data-key': 'speed', 'aria-label': `Speed ${speed} times`, onclick: () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; drawPage(); } }, `${speed}×`),
      h('button', { 'data-key': 'sound', 'aria-pressed': String(!isMuted()), onclick: () => { setMuted(!isMuted()); drawPage(); } }, isMuted() ? 'Sound off' : 'Sound on'),
      h('button', { 'data-key': 'undo', disabled: !history.length, onclick: undo }, 'Undo'),
      h('button', { 'data-key': 'reset', disabled: !history.length, onclick: () => change([...round.start]) }, 'Start over'),
    );
  }

  function drawGoal(): void {
    const types = Object.fromEntries(round.silver.map(({ name, type }) => [name, type]));
    element('goal').replaceChildren(
      h('h2', {}, 'What silver needs'),
      h('ul', {}, ...round.goals.map((goal) => h('li', {}, goal))),
      table(
        round.columns,
        types,
        round.shipments[0].expected.slice(0, 2).map((values) => ({
          cells: values.map((value, i) => show(value, types[round.columns[i]])),
        })),
      ),
    );
  }

  function drawData(): void {
    const done = Math.floor(moment);
    if (inspected && 'row' in inspected) return drawJourney(inspected.row, done);

    const wanted = inspected?.stop;
    // How many steps are done at that stop. The mine is 0, and the silver gate comes after the last step.
    const place =
      wanted === undefined ? done : wanted === 0 ? 0 : wanted > build.length ? run.steps.length + 1 : run.steps.findIndex(({ plot }) => plot === wanted - 1) + 1;
    const hidden = place > done || (wanted !== undefined && wanted > 0 && place === 0);
    const at = hidden ? 0 : place;

    const step = run.steps[at - 1];
    const title = at === 0 ? 'Rows at the bronze mine' : step ? `Rows after "${step.station.name}"` : 'Rows at the silver store';
    const types = at === 0 ? run.sourceTypes : (step ?? run.steps.at(-1))?.types ?? run.sourceTypes;
    const refused = new Set(run.issues.map(({ row }) => row));
    const refuseAll = run.issues.some(({ kind }) => kind === 'type');

    const rows: TableRow[] =
      at > 0 && step
        ? step.outcomes.map(({ before, after, status }) => ({
            id: after.id,
            cells: cells(after, types).map((cell, i) => {
              const old = cells(before, types)[i];
              return cell === old ? cell : `${old} → ${cell}`;
            }),
            status: STATUS_TEXT[status],
            kind: status,
          }))
        : (at === 0 ? run.source : run.output).map((row) => {
            const bad = at > 0 && (refuseAll || refused.has(row.id));
            return { id: row.id, cells: cells(row, types), status: at === 0 ? '' : bad ? 'refused' : 'accepted', kind: bad ? 'error' : 'passed' };
          });

    element('data').replaceChildren(
      h('h2', {}, title),
      ...(hidden ? [h('p', { class: 'hint' }, 'The shipment has not been there yet. Press Run or Step.')] : []),
      table(round.columns, types, rows, (row) => {
        inspected = { row };
        drawPage();
      }),
    );
  }

  /** Everything that happened to one row so far. */
  function drawJourney(id: number, done: number): void {
    const source = run.source.find((row) => row.id === id)!;
    const list = [h('li', {}, 'Bronze mine: ', h('code', {}, describe(source, run.sourceTypes)))];
    let types = run.sourceTypes;
    let gone = false;
    for (const step of run.steps.slice(0, done)) {
      const outcome = step.outcomes.find(({ before }) => before.id === id);
      if (!outcome) break;
      const { before, after, status } = outcome;
      const changes = round.columns
        .filter((column) => before.values[column] !== after.values[column])
        .map((column) => `${column}: ${show(before.values[column], types[column])} → ${show(after.values[column], step.types[column])}`);
      list.push(h('li', { class: status }, `${step.station.name}: `, h('code', {}, changes.join(', ') || STATUS_TEXT[status] || 'no change')));
      types = step.types;
      gone = status === 'dropped' || status === 'error' || status === 'stopped';
    }
    if (!gone && done > run.steps.length) {
      const refused = run.issues.some(({ kind, row }) => kind === 'type' || row === id);
      list.push(h('li', { class: refused ? 'error' : 'passed' }, `Silver store: ${refused ? 'refused' : 'accepted'}`));
    }
    element('data').replaceChildren(
      h('h2', {}, `Order ${id}`),
      h('ol', { class: 'journey' }, ...list),
      h('button', { 'data-key': 'all-rows', onclick: () => { inspected = undefined; drawPage(); } }, 'Show all rows'),
    );
  }

  function drawCode(): void {
    const active = moment > 0 ? run.steps[Math.ceil(moment) - 1]?.plot : undefined;
    element('code').replaceChildren(
      h('h2', {}, 'Your pipeline in PySpark'),
      h('pre', {}, ...toCode(level, build).map(({ text, plot }) => h('code', { class: plot !== undefined && plot === active ? 'active' : '' }, `${text}\n`))),
    );
  }

  function drawBanner(): void {
    const banner = element('banner');
    const { name } = round.shipments[shipment];
    const isLastShipment = shipment === round.shipments.length - 1;
    const isLastRound = roundIndex === level.rounds.length - 1;

    if (!finished) {
      banner.className = 'intro';
      banner.replaceChildren(h('p', {}, message || (moment === 0 && !playing ? (shipment === 0 ? round.intro : 'The same pipeline, with tomorrow\'s shipment.') : '')));
      return;
    }

    if (run.issues.length) {
      const problems = Map.groupBy(run.issues, ({ message }) => message);
      banner.className = 'lost';
      banner.replaceChildren(
        h('h2', {}, run.stopped ? 'The run stopped' : `${name}'s shipment is not right yet`),
        ...(shipment > 0 ? [h('p', {}, 'This pipeline worked today, but it does not survive tomorrow.')] : []),
        h(
          'ul',
          {},
          ...[...problems].map(([text, issues]) =>
            h(
              'li',
              {},
              `${text} `,
              ...issues
                .filter(({ row }) => row !== undefined)
                .map((issue) => h('button', { 'data-key': `issue-${issue.kind}-${issue.row}`, onclick: () => goToIssue(issue) }, `Order ${issue.row}`)),
            ),
          ),
        ),
      );
      return;
    }

    const count = run.output.length;
    const cost = costOf(level, build);
    const [title, text, action, next] = !isLastShipment
      ? [`${name}'s shipment is correct`, `All ${count} valid orders reached silver, and nothing else did. Now the same pipeline meets tomorrow's shipment.`, "Run tomorrow's shipment", () => { openShipment(shipment + 1); playOrPause(); }]
      : !isLastRound
        ? ['Repaired', `All ${count} valid orders reached silver, and nothing else did.`, 'Go to round 2', () => openRound(roundIndex + 1)]
        : [
            'Level complete',
            `Your pipeline survived both shipments for ${cost} credits${round.budget === undefined ? '' : cost > round.budget ? `, over the budget of ${round.budget}. One of its stations does nothing useful` : ', within the budget'}.`,
            'Play again',
            () => openRound(0),
          ];
    banner.className = 'won';
    banner.replaceChildren(h('h2', {}, title as string), h('p', {}, text as string), h('button', { class: 'primary', 'data-key': 'next', onclick: next as () => void }, action as string));
  }

  function cells(row: Row, types: Types): string[] {
    return round.columns.map((column) => show(row.values[column], types[column]));
  }

  function describe(row: Row, types: Types): string {
    return round.columns.slice(1).map((column) => `${column} ${show(row.values[column], types[column])}`).join(', ');
  }
}

const STATUS_TEXT: Record<Status, string> = { passed: '', changed: 'changed', dropped: 'dropped', error: 'failed here', stopped: 'stopped' };

interface TableRow {
  id?: number;
  cells: string[];
  status?: string;
  kind?: string;
}

function table(columns: string[], types: Types, rows: TableRow[], onRow?: (id: number) => void): HTMLElement {
  return h(
    'table',
    {},
    h('thead', {}, h('tr', {}, ...columns.map((column) => h('th', { scope: 'col' }, column, h('small', {}, types[column]))), ...(onRow ? [h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Status'))] : []))),
    h(
      'tbody',
      {},
      ...rows.map(({ id, cells, status, kind }) =>
        h(
          'tr',
          { class: kind ?? '' },
          ...cells.map((cell, i) =>
            h('td', { class: cell.endsWith('NULL') ? 'null' : '' }, i === 0 && onRow ? h('button', { 'data-key': `row-${id}`, title: 'Follow this row', onclick: () => onRow(id!) }, cell) : cell),
          ),
          ...(onRow ? [h('td', { class: 'status' }, status ?? '')] : []),
        ),
      ),
    ),
  );
}

/** Creates an element. Functions become event listeners, booleans switch an attribute on or off. */
function h(tag: string, attributes: Record<string, string | boolean | (() => void)>, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (typeof value === 'function') node.addEventListener(name.slice(2), value);
    else if (typeof value === 'boolean') node.toggleAttribute(name, value);
    else if (value) node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

/** Redrawing replaces buttons, so give the keyboard focus back to the same one. */
function keepFocus(draw: () => void): void {
  const key = document.activeElement?.getAttribute('data-key');
  draw();
  if (key) document.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus();
}
