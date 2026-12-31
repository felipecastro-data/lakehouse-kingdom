// A case on screen: it keeps the player's settings and where the day is, and draws the page around the board.
import type { BoardScene } from './BoardScene';
import {
  type CaseLevel,
  type CaseStep,
  type Choices,
  type Clue,
  codeOf,
  costOfChoices,
  isComplete,
  isRight,
  routeTiles,
  runDay,
} from './case';
import { type Art, drawLegend, element, h, keepFocus, placeLabels, plainTable } from './page';
import type { Wagon, Look } from './playback';
import type { Stars } from './progress';
import { play } from './sound';

/** An event takes this many seconds at normal speed, so there is time to read it. */
const SECONDS_PER_EVENT = 3.2;
const SPEEDS = [1, 2, 4];

/** What the rest of the game does for a case. */
export interface Host {
  drawTop: (...chips: HTMLElement[]) => void;
  /** The buttons that switch the sound and the music. */
  soundButtons: (redraw: () => void) => HTMLElement[];
  stars: () => Stars;
  earn: (star: keyof Stars) => void;
  openRecap: () => void;
  /** Asks the prediction question, and gives back the option that the player picks. */
  askPrediction: (onAnswer: (answer: number) => void) => void;
}

export interface CaseBoard {
  open: (level: CaseLevel) => void;
  frame: (delta: number) => void;
  pause: () => void;
  /** Puts the player's own settings back after the prediction. */
  endPrediction: () => void;
  redraw: () => void;
}

export function createCaseBoard(scene: BoardScene, host: Host): CaseBoard {
  let level: CaseLevel;
  let choices: Choices = {};
  let history: Choices[] = [];
  let day = 0;
  let steps: CaseStep[] = [];
  /** The routes of all events, without repeats. The board draws a road for each. */
  let routes: { key: string; stops: number[] }[] = [];
  let moment = 0;
  let playing = false;
  let finished = false;
  let speed = 1;
  let hintsShown = 0;
  let answered = false;
  let predicted: number | undefined;
  let own: Choices = {};
  /** The place whose clue is open. */
  let reading: string | undefined;
  const read = new Set<string>();
  let drawnStep = -1;

  return { open, frame, pause: () => playing && goTo(moment), endPrediction, redraw: drawPage };

  function open(next: CaseLevel): void {
    level = next;
    hintsShown = 0;
    answered = false;
    predicted = undefined;
    history = [];
    read.clear();
    choices = { ...level.start };
    reading = level.places.find(({ clue }) => clue)?.id;
    if (reading) read.add(reading);

    const roads = new Map(level.days.flatMap(({ events }) => events.map(({ route }) => [route.join(), route] as const)).filter(([, route]) => route.length > 1));
    const drawn = [...roads].map(([key, route]) => ({ key, ...routeTiles(level, route) }));
    routes = drawn;
    element('labels').replaceChildren();
    scene.setPlaces(level.places.map(({ id, art }) => ({ art: art as Art, at: routeTiles(level, [id]).tiles[0] })), drawn.map(({ tiles }) => tiles));
    openDay(0);
    drawPage();
  }

  function openDay(index: number): void {
    day = index;
    steps = runDay(level, choices, day);
    moment = 0;
    playing = false;
    finished = false;
  }

  function change(next: Choices): void {
    if (predicted !== undefined) return;
    history.push(choices);
    choices = next;
    play('placed');
    openDay(0);
    drawPage();
  }

  function endPrediction(): void {
    if (predicted === undefined) return;
    predicted = undefined;
    choices = own;
    openDay(0);
    drawPage();
  }

  // --- Playback ---

  function frame(delta: number): void {
    if (playing) {
      const before = Math.floor(moment);
      moment = Math.min(steps.length, moment + (delta / 1000 / SECONDS_PER_EVENT) * speed);
      // The last event ends the day, which has its own sound.
      if (Math.floor(moment) > before && moment < steps.length) play(steps[before].outcome.problem ? 'wrong' : 'right');
      if (moment === steps.length) {
        playing = false;
        finished = true;
        drawPage();
        play((predicted === undefined ? !isRight(steps) : predicted !== level.prediction.answer) ? 'problem' : 'success');
      }
    }
    drawMoment();
  }

  function playOrPause(): void {
    if (!isComplete(level, choices)) return;
    if (!playing && moment === steps.length) moment = 0;
    playing = !playing;
    if (playing && matchMedia('(prefers-reduced-motion: reduce)').matches) moment = steps.length;
    drawPage();
  }

  function goTo(next: number): void {
    playing = false;
    moment = Math.min(Math.max(next, 0), steps.length);
    if (moment === steps.length) finished = true;
    drawPage();
  }

  /** The wagons on their way in the event that is happening, and in piles where the earlier events left them. */
  function wagons(): (Wagon & { look: Look })[] {
    const piles = new Map<number, number>();
    const placeOf = (id: string) => level.places.findIndex((place) => place.id === id);
    return steps.slice(0, Math.ceil(moment)).flatMap(({ event, wagons }, i) => {
      const last = event.route.length - 1;
      const part = Math.min(1, moment - i);
      return wagons.map(({ row, look, end }, order): Wagon & { look: Look } => {
        // Far enough apart for a horse in front of every wagon.
        const gap = 0.3 / (1 + 0.3 * (wagons.length - 1));
        // The last wagon leaves later, and all of them arrive before the event is over.
        const way = part === 1 ? 1 : Math.min(1, Math.max(0, (part * 1.15 - order * gap) / (1 - (wagons.length - 1) * gap)));
        const at = way * end;
        const source = placeOf(event.route[end]);
        if (at >= end) {
          const pile = piles.get(source) ?? 0;
          piles.set(source, pile + 1);
          return { row, look, source, pile, state: look === 'lost' ? 'dropped' : 'accepted', road: 0, distance: 0, lane: 0 };
        }
        const road = routes.findIndex(({ key }) => key === event.route.join());
        const { stops } = routes[road];
        const from = Math.floor(at);
        const distance = stops[from] + (at - from) * (stops[from + 1] - stops[from]);
        return { row, look: at < Math.max(0.5, last - 1) ? 'whole' : look, road, distance, state: 'moving', lane: 0, pile: 0, size: 1.3 };
      });
    });
  }

  // --- Drawing ---

  function drawMoment(): void {
    scene.setWagons(wagons(), playing);
    const slider = document.querySelector<HTMLInputElement>('#slider');
    if (slider && slider.valueAsNumber !== moment) slider.value = String(moment);
    const step = Math.ceil(moment) + Math.floor(moment);
    if (step === drawnStep) return;
    drawnStep = step;
    drawData();
    drawClock();
  }

  function drawPage(): void {
    drawnStep = -1;
    keepFocus(() => {
      drawTop();
      drawLabels();
      drawControls();
      drawRunControls();
      drawGoal();
      drawBanner();
      drawMoment();
      drawCode();
      drawLegend([...new Set(level.days[day].events.flatMap(({ wagon }) => wagon ?? []))].map((key) => level.wagons[key]), 'high');
    });
  }

  function drawTop(): void {
    const cost = costOfChoices(level, choices);
    host.drawTop(
      h('p', { class: 'chip' }, predicted === undefined ? level.days[day].name : 'Prediction'),
      h('p', { class: `chip credits ${cost > level.budget ? 'over' : ''}` }, `${cost} of ${level.budget} credits`),
    );
  }

  function drawLabels(): void {
    const failed = new Set(finished ? steps.filter(({ outcome }) => outcome.problem).map(({ event }) => event.route.at(-1)) : []);
    element('labels').replaceChildren(
      ...level.places.map(({ id, name, clue }, i) => {
        const label = h(
          'div',
          { class: `stop place ${failed.has(id) ? 'refused' : ''} ${clue ? 'clue' : ''} ${reading === id ? 'open' : ''}`, 'data-stop': String(i) },
          h('button', { class: 'name', 'data-key': `place-${id}`, disabled: !clue }, name, ...(clue && !read.has(id) ? [h('span', { class: 'unread', title: 'Not read yet' }, '?')] : [])),
        );
        if (clue) {
          label.addEventListener('click', () => {
            reading = id;
            read.add(id);
            play('read');
            drawPage();
          });
        }
        label.style.setProperty('--height', String(scene.heightAt(i)));
        return label;
      }),
    );
    placeLabels(scene);
  }

  function drawControls(): void {
    element('gates').className = 'counters case';
    element('tray').replaceChildren();
    element('gates').replaceChildren(
      ...level.controls.map(({ id, name, options }) =>
        h(
          'div',
          { class: 'gate-card' },
          h('p', {}, h('strong', {}, name)),
          h(
            'div',
            { class: 'setting', role: 'group', 'aria-label': name },
            h(
              'div',
              { class: choices[id] ? '' : 'unset' },
              ...options.map((option) =>
                h(
                  'button',
                  {
                    'data-key': `set-${id}-${option.id}`,
                    'aria-pressed': String(choices[id] === option.id),
                    disabled: predicted !== undefined,
                    onclick: () => choices[id] !== option.id && change({ ...choices, [id]: option.id }),
                  },
                  option.name,
                  ...(option.cost ? [h('span', { class: 'cost' }, String(option.cost))] : []),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  function drawRunControls(): void {
    const ready = isComplete(level, choices);
    const end = steps.length;
    const label = playing ? 'Pause' : moment > 0 && moment < end ? 'Resume' : finished ? 'Run again' : 'Run';
    const slider = h('input', {
      id: 'slider',
      type: 'range',
      min: '0',
      max: String(end || 1),
      step: 'any',
      'aria-label': 'Position in the day',
      'data-key': 'slider',
      disabled: !finished,
      oninput: () => {
        playing = false;
        moment = slider.valueAsNumber;
      },
      onchange: () => drawPage(),
    }) as HTMLInputElement;
    slider.valueAsNumber = moment;
    const problem = steps.findIndex(({ outcome }) => outcome.problem);
    element('run').replaceChildren(
      h('button', { class: `primary ${ready && !finished && !playing && moment === 0 ? 'ready' : ''}`, 'data-key': 'run', disabled: !ready, onclick: playOrPause }, label),
      h('button', { 'data-key': 'back', disabled: moment === 0 && !playing, onclick: () => goTo(Math.ceil(moment) - 1) }, 'Step back'),
      h('button', { 'data-key': 'step', disabled: moment === end || !ready, onclick: () => goTo(Math.floor(moment) + 1) }, 'Step'),
      slider,
      h('button', { 'data-key': 'jump', disabled: !finished || problem < 0, onclick: () => goTo(problem + 1) }, 'Go to problem'),
      h('button', { 'data-key': 'speed', 'aria-label': `Speed ${speed} times`, onclick: () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; drawPage(); } }, `${speed}×`),
      ...host.soundButtons(drawPage),
      h('button', { 'data-key': 'undo', disabled: !history.length || predicted !== undefined, onclick: undo }, 'Undo'),
      h('button', { 'data-key': 'reset', disabled: !history.length || predicted !== undefined, onclick: () => change({ ...level.start }) }, 'Start over'),
    );
  }

  function undo(): void {
    choices = history.pop()!;
    openDay(0);
    drawPage();
  }

  function drawGoal(): void {
    const { hints } = level;
    const costsStar = hintsShown === 0 && !answered && !host.stars().predicted;
    element('goal').replaceChildren(
      h('h2', {}, 'What the kingdom needs'),
      h('ul', {}, ...level.goals.map((goal) => h('li', {}, goal))),
      h('ol', { class: 'hints' }, ...hints.slice(0, hintsShown).map((hint) => h('li', {}, hint))),
      ...(hintsShown < hints.length
        ? [h('button', { 'data-key': 'hint', onclick: () => { hintsShown++; drawPage(); } }, `Show hint ${hintsShown + 1} of ${hints.length}${costsStar ? ' (gives up the third star)' : ''}`)]
        : []),
    );
  }

  /** The log of the day so far, and the clue that is open. */
  function drawData(): void {
    const done = Math.floor(moment);
    const place = level.places.find(({ id }) => id === reading);
    const log = level.days[day].events.map(({ time, name }, i) => {
      const step = steps[i];
      const isOver = step !== undefined && i < done;
      const state = isOver ? (step.outcome.problem ? 'bad' : 'good') : moment > i && step ? 'now' : 'waiting';
      const never = finished && steps.length > 0 && !step;
      return h('li', { class: state }, h('span', { class: 'time' }, time), h('div', {}, h('strong', {}, name), isOver ? h('p', {}, step.outcome.text) : never ? h('p', {}, 'Never happened.') : ''));
    });
    const unread = level.places.filter(({ id, clue }) => clue && !read.has(id)).length;
    const clue = place?.clue ? [h('section', { id: 'clue' }, h('h2', {}, `${place.name}: ${place.clue.title}`), ...drawClue(place.clue), ...(unread ? [h('p', { class: 'hint' }, `${unread} more ${unread === 1 ? 'place has' : 'places have'} something to read. Click a building with a "?".`)] : []))] : [];
    const events = [h('h2', {}, `${level.days[day].name}, hour by hour`), h('ol', { class: 'day' }, ...log)];
    // Before a run the clues matter most, and after it the log does.
    element('data').replaceChildren(...(moment > 0 ? [...events, ...clue] : [...clue, ...events]));
  }

  function drawClue({ text, table, code }: Clue): HTMLElement[] {
    return [...(text ? [h('p', {}, text)] : []), ...(table ? [plainTable(table)] : []), ...(code ? [h('pre', { class: 'document' }, code)] : [])];
  }

  function drawClock(): void {
    const crew = element('crew');
    const step = steps[Math.ceil(moment) - 1];
    crew.hidden = false;
    crew.replaceChildren(
      h('p', { id: 'clock' }, `${level.days[day].name}${step ? `, ${step.event.time}` : ''}`),
      h('p', { id: 'event' }, step ? step.event.name : isComplete(level, choices) ? 'Press Run' : 'Choose every setting first'),
    );
  }

  function drawCode(): void {
    element('code').replaceChildren(h('h2', {}, level.codeTitle), h('pre', {}, h('code', {}, codeOf(level, choices))));
  }

  function drawBanner(): void {
    const banner = element('banner');
    const { name } = level.days[day];

    if (predicted !== undefined && finished) {
      const { answer, options, explanation } = level.prediction;
      const right = predicted === answer;
      banner.className = right ? 'won' : 'lost';
      banner.replaceChildren(
        h('h2', {}, right ? 'You predicted it' : 'That is not what happened'),
        ...(right ? (host.stars().predicted ? [] : [h('p', {}, hintsShown ? 'No third star, because you used a hint.' : 'No third star, because it only counts on the first try. Open the level again for a new try.')]) : [h('p', {}, `What happened: ${options[answer]}`)]),
        h('p', {}, explanation),
        h('button', { class: 'primary', 'data-key': 'recap', onclick: host.openRecap }, 'Go to the recap'),
      );
      return;
    }

    if (!finished) {
      banner.className = 'intro';
      banner.replaceChildren(h('p', {}, predicted === undefined && moment === 0 && !playing ? (day === 0 ? level.intro : `The same settings. Now it is: ${name}.`) : ''));
      return;
    }

    const problems = steps.map((step, i) => ({ step, i })).filter(({ step }) => step.outcome.problem);
    if (problems.length) {
      // One cause at a time: the one that the playback stands at, or else the first.
      const shown = problems.find(({ i }) => i + 1 === moment) ?? problems[0];
      banner.className = 'lost';
      banner.replaceChildren(
        h('h2', {}, `${name} did not go well`, ...(day > 0 ? [h('small', {}, `"${level.days[0].name}" went well with these settings, but this did not.`)] : [])),
        h('p', {}, h('strong', {}, `${shown.step.event.time}: `), shown.step.outcome.problem!),
        h(
          'div',
          { class: 'next-steps' },
          ...(problems.length > 1
            ? [h('span', {}, `${problems.length} problems: `, ...problems.map(({ step, i }) => h('button', { 'data-key': `issue-${i}`, 'aria-pressed': String(i === shown.i), title: step.event.name, onclick: () => goTo(i + 1) }, step.event.time)))]
            : []),
          h('span', {}, h('strong', {}, 'Your turn: '), 'change the settings below the board, and run it again.'),
        ),
      );
      return;
    }

    if (day === level.days.length - 1) return drawWin(banner);
    const following = level.days[day + 1].name;
    banner.className = 'won';
    banner.replaceChildren(
      h('h2', {}, `${name} went well`),
      h('p', {}, `Now the same settings have to survive this: ${following}.`),
      h('button', { class: 'primary', 'data-key': 'next', onclick: () => { openDay(day + 1); playOrPause(); } }, `Next: ${following}`),
    );
  }

  function drawWin(banner: HTMLElement): void {
    const cost = costOfChoices(level, choices);
    const inBudget = cost <= level.budget;
    host.earn('correct');
    if (inBudget) host.earn('budget');
    drawTop();
    banner.className = 'won';
    banner.replaceChildren(
      h('h2', {}, 'Level complete'),
      h('p', {}, `Your settings survived every day for ${cost} credits, ${inBudget ? 'within the budget' : `over the budget of ${level.budget}. Find what costs more than the job needs to earn the second star`}.`),
      h('button', { class: 'primary', 'data-key': 'predict', onclick: () => host.askPrediction(showPrediction) }, answered || host.stars().predicted ? 'Predict again' : hintsShown ? 'Predict what one change does' : 'Predict for the third star'),
      ' ',
      h('button', { 'data-key': 'recap', onclick: host.openRecap }, 'Skip to the recap'),
    );
  }

  /** Runs the changed settings on the last day, which shows the answer. */
  function showPrediction(answer: number): void {
    if (answer === level.prediction.answer && !hintsShown && !answered) host.earn('predicted');
    answered = true;
    own = choices;
    predicted = answer;
    choices = level.prediction.choices;
    openDay(level.days.length - 1);
    playOrPause();
  }
}
