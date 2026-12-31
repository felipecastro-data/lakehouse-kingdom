// The level on screen: it keeps what the player has built and where the playback is, and draws the page around the board.
import type { BoardScene } from './BoardScene';
import { createCaseBoard } from './case-board';
import { type Scene, counterRoads, goldOf, hasCounters } from './gold';
import { holdMusic, isMusicOn, isMuted, play, setMusicOn, setMuted, startMusic } from './sound';
import { type Tile, roadStops, tileToWorld } from './iso';
import { isMedallion } from './medallion';
import { type AnyLevel, REGIONS, type Region, isCase } from './levels';
import { levelStops, roadLine } from './path';
import { type Wagon, type Look, wagonsAt, lastMoment } from './playback';
import { hasRules, ruleOf } from './quality';
import { type Progress, STARS, type Stars, loadFromBrowser, readProgress, saveToBrowser, writeProgress } from './progress';
import { drawRoads } from './road';
import { sceneryFor } from './scenery';
import {
  type Build,
  type Issue,
  type Level,
  type Row,
  type Run,
  type Station,
  type Status,
  type Types,
  choose,
  codeFor,
  costOf,
  isFixed,
  isReady,
  run as runPipeline,
  show,
  stationById,
  storeName,
  toCode,
  trace,
} from './simulation';
import { CORES_PER_WORKER, type Tuning, busyCores, memoryPerTask, minutesOf, size } from './tuning';
import sprites from './assets/sprites.json';
import { type Art, type Kind, PATH_VIEW, artStyle, drawArt, drawLegend, element, h, inPath, keepFocus, lower, placeLabels } from './page';
import { type Villagers, spotsOf, villagersAt, villagersFor } from './villagers';

const STEPS_PER_SECOND = 0.4;
const SPEEDS = [1, 2, 4];
/** A press that moves less than this many CSS pixels is a click, not a drag. */
const CLICK_DISTANCE = 5;
/** How close to a plot a station must be dropped, in world units. */
const SNAP_DISTANCE = 130;

/** The pictures of the maps: the island, and the board of every region. */
const MAPS = import.meta.glob<string>('./assets/*-board.webp', { eager: true, query: '?url', import: 'default' });
const ALL_LEVELS = REGIONS.flatMap(({ levels }) => levels);
/** The town grows with the player's stars. */
const AGES: { name: string; from: number; building: Art }[] = [
  { name: 'Gold Age', from: 80, building: 'keep' },
  { name: 'Silver Age', from: 35, building: 'castle' },
  { name: 'Bronze Age', from: 0, building: 'town' },
];

export function startGame(scene: BoardScene): void {
  /** The level on screen. `level` is the last builder level, which everything about roads and stations uses. */
  let current: AnyLevel = ALL_LEVELS[0];
  let level = ALL_LEVELS.find((candidate): candidate is Level => !isCase(candidate))!;
  /** The region that the menu shows, or undefined for the map of the island. */
  let shownRegion: Region | undefined;
  let villagers: Villagers = [];
  let roundIndex = 0;
  let round = level.rounds[0];
  const levelIds = ALL_LEVELS.map(({ id }) => id);
  const saved = loadFromBrowser(levelIds);
  /** What the player earned on each level. */
  const earned = new Map(levelIds.map((id): [string, Stars] => [id, saved?.stars[id] ?? { correct: false, budget: false, predicted: false }]));
  setMuted(saved?.muted ?? false);
  setMusicOn(saved?.music ?? true);
  let hintsShown = 0;
  /** The player has chosen a level, so the menu can lead back to it. */
  let started = false;
  /** Only the first answer can earn the star, because the board shows the right one afterwards. */
  let answered = false;
  /** The option chosen in the prediction question. While it is set, the board shows the changed pipeline and can't be edited. */
  let predicted: number | undefined;
  /** The player's own pipeline, to put back after the prediction. */
  let ownBuild: Build = [];
  let build: Build = [];
  let history: Build[] = [];
  let shipment = 0;
  let run: Run;
  let moment = 0;
  let playing = false;
  /** The run has been played to the end since the last change, so its problems may be shown. */
  let finished = false;
  /** Which of several causes the message shows. */
  let shownCause = 0;
  let speed = 1;
  /** What the data panel shows: a wagon, a stop on the road, or whatever the playback is at. */
  let inspected: { row: string } | { stop: number } | undefined;
  let message = '';
  let drawnStep = -1;
  /** The frame in which the playback reaches the end still counts as playing. */
  let justEnded = false;
  /** Every set of settings tried in this tuning round, with its minutes per shipment. Undefined means it did not run, or stopped. */
  let attempts: { desk: string; minutes: (string | undefined)[] }[] = [];

  const caseBoard = createCaseBoard(scene, {
    drawTop: drawTopBar,
    soundButtons,
    stars: () => starsOf(current),
    earn: (star) => {
      if (starsOf(current)[star]) return;
      starsOf(current)[star] = true;
      save();
    },
    openRecap,
    askPrediction,
  });

  scene.onFrame = (delta) => {
    if (isCase(current)) return caseBoard.frame(delta);
    if (playing) {
      const end = lastMoment(run);
      moment = Math.min(end, moment + (delta / 1000) * stepsPerSecond() * speed);
      if (moment === end) {
        playing = false;
        finish();
        justEnded = true;
        drawPage();
        play((predicted === undefined ? run.issues.length : predicted !== level.prediction.answer) ? 'problem' : 'success');
      }
    }
    drawMoment();
  };
  scene.onView = () => placeLabels(scene);
  scene.onHappening = play;
  scene.onWagonClick = (row) => {
    if (isCase(current) || round.road) return; // a block holds millions of rows, so there is no single one to follow
    if (hasCounters(round)) {
      const wagon = wagonsNow().find((other) => other.row.id === row);
      if (wagon) inspect(wagon.source ?? round.inputs.length + wagon.road);
      return;
    }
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
  document.querySelector('#menu [data-key=how-to]')!.addEventListener('click', openHelp);
  for (const button of document.querySelectorAll('[data-key=tutorial], [data-key=tutorial-help]')) button.addEventListener('click', openTutorial);
  element('tutorial').addEventListener('close', () => {
    document.querySelector('video')!.pause();
    holdMusic(false);
  });
  element('export').addEventListener('click', exportProgress);
  element('import').addEventListener('click', () => element('import-file').click());
  element('import-file').addEventListener('change', importProgress);
  element('to-island').addEventListener('click', () => showMap(undefined));
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, startMusic);
  openLevel(current);
  openMenu();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    requestAnimationFrame(function move() {
      if ((element('menu') as HTMLDialogElement).open) drawVillagers();
      requestAnimationFrame(move);
    });
  }
  element('legend').addEventListener('toggle', () => scene.refit());
  element('loading').remove();

  // --- Menu and instructions ---

  function openMenu(): void {
    pause();
    const menu = element('menu') as HTMLDialogElement;
    const next = nextLevel(ALL_LEVELS) ?? ALL_LEVELS[0];
    element('menu-play').replaceChildren(
      started
        ? h('button', { class: 'primary', 'data-key': 'play', autofocus: true, onclick: () => menu.close() }, 'Back to the board')
        : h('button', { class: 'primary', 'data-key': 'play', autofocus: true, onclick: () => startLevel(next) }, `${next === ALL_LEVELS[0] ? 'Start' : 'Continue'} with ${shortName(next)}`),
    );
    drawMenuSound();
    showMap(started ? regionOf(current) : undefined);
    menu.showModal();
  }

  function pause(): void {
    if (isCase(current)) caseBoard.pause();
    else if (playing) goTo(moment);
  }

  function startLevel(next: AnyLevel): void {
    started = true;
    (element('menu') as HTMLDialogElement).close();
    openLevel(next);
    openBriefing();
  }

  function regionOf(of: AnyLevel): Region {
    return REGIONS.find(({ levels }) => levels.includes(of))!;
  }

  function starsOf(of: AnyLevel): Stars {
    return earned.get(of.id)!;
  }

  function countStars(levels: AnyLevel[]): number {
    return levels.reduce((sum, of) => sum + STARS.filter(({ key }) => starsOf(of)[key]).length, 0);
  }

  /** The boss closes the path, so it has no number. */
  function isBoss(of: AnyLevel): boolean {
    return regionOf(of).levels.at(-1) === of;
  }

  function shortName(of: AnyLevel): string {
    const { name, levels } = regionOf(of);
    const place = name.replace('The ', '');
    return isBoss(of) ? `the ${place} boss` : `${place} ${levels.indexOf(of) + 1}`;
  }

  function fullName(of: AnyLevel): string {
    return isBoss(of) ? of.title : `${shortName(of)}: ${of.title}`;
  }

  /** The first level that has not been won yet. */
  function nextLevel(levels: AnyLevel[]): AnyLevel | undefined {
    return levels.find((of) => !starsOf(of).correct);
  }

  /** Shows the winding path of a region, or the map of the island with every region. */
  function showMap(region: Region | undefined): void {
    shownRegion = region;
    const next = nextLevel(region?.levels ?? ALL_LEVELS);
    const all = countStars(ALL_LEVELS);
    const age = AGES.find(({ from }) => all >= from)!;
    element('path').style.backgroundImage = `url("${MAPS[`./assets/${region?.id ?? 'world'}-board.webp`]}")`;
    const stops = region ? levelStops(region.levels.length) : REGIONS.map(({ at }) => at);
    const road = roadLine(stops);
    drawRoads(element('path-road') as HTMLCanvasElement, [road]);
    element('to-island').hidden = !region;
    element('map-title').textContent = region?.name ?? 'The island';
    element('map-exam').textContent = region ? `${region.exam}.` : `${age.name}: ${all} of ${ALL_LEVELS.length * STARS.length} stars.`;
    element('map-about').textContent = region?.about ?? 'Seven regions, one for each section of the exam. Follow the golden arrow, or open any region you want to practice. The town grows with your stars.';
    element('path-levels').replaceChildren(
      ...(region
        ? region.levels.map((of, i) => mapStop(stops[i], of.building as Art, isBoss(of) ? '' : String(i + 1), of.title, `level-${i}`, of === next, drawStars(of), () => startLevel(of)))
        : REGIONS.map((of, i) =>
            mapStop(of.at, of.id === 'town-keep' ? age.building : (of.building as Art), String(i + 1), of.name, `region-${of.id}`, next !== undefined && of === regionOf(next), h('span', { class: 'stars count' }, `★ ${countStars(of.levels)} of ${of.levels.length * STARS.length}`), () => showMap(of)),
          )),
    );
    villagers = villagersFor(region ? 'path' : 'world', [road], stops);
    element('path-scenery').replaceChildren(
      ...sceneryFor(region?.id ?? 'world', [road], stops, villagers.flatMap(spotsOf)).map(({ art, at, size }) => h('i', { class: 'art', style: `${artStyle(art, (units) => inPath(units * size))}; ${onPath(at)}` })),
    );
    element('path-life').replaceChildren(...villagers.map(() => h('i', { class: 'art' })));
    drawVillagers();
  }

  function drawVillagers(): void {
    for (const [i, { art, at }] of villagersAt(villagers, performance.now() / 1000).entries()) {
      const style = `${artStyle(art)}; ${onPath(at, art === 'field' ? -40 : 0)}`;
      const figure = element('path-life').children[i];
      if (figure.getAttribute('style') !== style) figure.setAttribute('style', style);
    }
  }

  /** Where something stands on the map, and in front of what: the nearer to the viewer, the higher. */
  function onPath(at: Tile, lift = 0): string {
    const { x, y } = tileToWorld(at);
    return `left: ${inPath(x + PATH_VIEW.x)}; top: ${inPath(y + PATH_VIEW.y)}; z-index: ${Math.round(y + lift)}`;
  }

  /** A building on a map that can be clicked. An arrow floats over the one to play next. */
  function mapStop(at: Tile, building: Art, number: string, name: string, key: string, isNext: boolean, stars: HTMLElement, open: () => void): HTMLElement {
    const { x, y } = tileToWorld(at);
    const place = `left: ${(x + PATH_VIEW.x) / PATH_VIEW.width * 100}%; top: ${(y + PATH_VIEW.y) / PATH_VIEW.height * 100}%; --depth: ${Math.round(y)}; --rise: ${inPath(sprites.frames[building].height)}`;
    return h(
      'li',
      { style: place, class: isNext ? 'next' : '' },
      h('button', { 'data-key': key, onclick: open }, drawArt(building), ...(isNext ? [drawArt('arrow')] : []), h('span', { class: 'name' }, h('span', { class: 'number' }, number), name), stars),
    );
  }

  // --- Saved progress ---

  function progress(): Progress {
    return { muted: isMuted(), music: isMusicOn(), stars: Object.fromEntries(earned) };
  }

  function save(): void {
    if (!saveToBrowser(progress())) element('menu-message').textContent = 'This browser does not let the game save. Use "Save to a file" to keep your stars.';
  }

  function exportProgress(): void {
    const url = URL.createObjectURL(new Blob([writeProgress(progress())], { type: 'application/json' }));
    h('a', { href: url, download: 'lakehouse-kingdom-progress.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url));
  }

  /** Adds the stars of a file to the ones already earned, so loading an old file never takes any away. */
  async function importProgress(): Promise<void> {
    const input = element('import-file') as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const loaded = readProgress(await file.text(), levelIds);
    input.value = ''; // so the same file can be chosen again
    if (loaded) {
      for (const [id, stars] of earned) {
        for (const { key } of STARS) stars[key] ||= loaded.stars[id][key];
      }
      showMap(shownRegion);
      redrawBoard();
    }
    element('menu-message').textContent = loaded ? 'Stars loaded and added to yours.' : 'That file is not a save of this game, so nothing changed.';
    if (loaded) save();
  }

  function openHelp(): void {
    const help = element('help') as HTMLDialogElement;
    help.showModal();
    help.scrollTop = 0;
  }

  function openTutorial(): void {
    (element('tutorial') as HTMLDialogElement).showModal();
    holdMusic(true);
    // If the browser refuses to start it, the player's own play button is there.
    document.querySelector('video')!.play().catch(() => {});
  }

  /** What the level is about and what is new in it. */
  function openBriefing(): void {
    pause();
    const { story, learn, tips } = current.briefing;
    const dialog = openDialog(
      fullName(current),
      h('p', {}, story),
      h('p', {}, h('strong', {}, 'You will learn to '), lower(learn)),
      h('h3', {}, 'New in this level'),
      h('ul', {}, ...tips.map((tip) => h('li', {}, tip))),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'primary', 'data-key': 'start', autofocus: true, onclick: () => dialog.close() }, 'To the board'),
        h('button', { 'data-key': 'how-to-level', onclick: openHelp }, 'How to play'),
      ),
    );
  }

  function openLevel(next: AnyLevel): void {
    current = next;
    scene.setRegion(regionOf(next).id);
    if (isCase(next)) return caseBoard.open(next);
    level = next;
    hintsShown = 0;
    answered = false;
    openRound(0);
  }

  function openRound(index: number): void {
    roundIndex = index;
    round = level.rounds[index];
    history = [];
    message = '';
    predicted = undefined;
    element('labels').replaceChildren(); // the old labels point at stops that the new road may not have
    attempts = [];
    if (hasCounters(round)) {
      const { sources, roads } = counterRoads(round, stationsOf(round.start));
      scene.setCounters(sources, roads, round.inputs);
    } else {
      scene.setRoad(roadStops(onRoad(round.start).length), round.inputs, Boolean(round.road));
    }
    setBuild([...round.start]);
  }

  function setBuild(next: Build): void {
    showBuild(next, 0);
  }

  function showBuild(next: Build, index: number): void {
    build = next;
    openShipment(index);
    scene.setBuildings(onRoad(build).map((id) => (id === null ? null : stationById(level, id).op)));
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

  /** What stands on the plots. In a tuning round the road is fixed, and the build is the foreman's desk. */
  function onRoad(stations: Build): Build {
    return round.road ?? stations;
  }

  function stationsOf(stations: Build): Station[] {
    return stations.map((id) => stationById(level, id!));
  }

  /** What the player makes in this round, for sentences. */
  function work(): 'settings' | 'objects' | 'pipeline' {
    return round.road ? 'settings' : hasCounters(round) ? 'objects' : 'pipeline';
  }

  // --- Building ---

  function ready(): boolean {
    return build.every((id) => isReady(level, id));
  }

  function change(next: Build): void {
    if (predicted !== undefined || next.every((id, plot) => id === build[plot])) return;
    history.push(build);
    message = '';
    play(next.filter(Boolean).length < build.filter(Boolean).length ? 'removed' : 'placed');
    setBuild(next);
  }

  /** Whether a station from the tray is on the board, with any settings. */
  function isPlaced(id: string): boolean {
    return build.some((other) => other?.split(':')[0] === id);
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
      if (isFixed(round, plot)) continue;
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
    if (!ready()) return;
    message = '';
    if (!playing && moment === lastMoment(run)) moment = 0;
    playing = !playing;
    inspected = undefined;
    if (playing && matchMedia('(prefers-reduced-motion: reduce)').matches) moment = lastMoment(run);
    drawPage();
  }

  function finish(): void {
    if (!finished) shownCause = 0;
    finished = true;
    if (!round.road || predicted !== undefined) return;
    const desk = build[0]!;
    let attempt = attempts.find((other) => other.desk === desk);
    if (!attempt) attempts.push((attempt = { desk, minutes: [] }));
    attempt.minutes[shipment] = run.stopped ? 'stopped' : minutesOf(run.steps.map(({ stage }) => stage!)).toFixed(1);
  }

  /** In a tuning round a stage that takes longer also plays longer, up to a limit. */
  function stepsPerSecond(): number {
    const stage = run.steps.at(Math.floor(moment))?.stage;
    const { load } = round.shipments[shipment];
    return stage && load ? 1 / (2 + 6 * Math.min(2, stage.minutes / load.deadline)) : STEPS_PER_SECOND;
  }

  function goTo(next: number): void {
    playing = false;
    moment = Math.min(Math.max(next, 0), lastMoment(run));
    if (moment === lastMoment(run)) finish();
    inspected = undefined;
    drawPage();
  }

  /** Shows the moment just after something went wrong. */
  function goToIssue({ step, row, plot }: Issue): void {
    // The lamps and the yard only show a problem while the stage is at work.
    goTo(round.road && !run.stopped ? step + 0.5 : step + 1);
    if (plot !== undefined) inspected = { stop: round.inputs.length + plot };
    else if (row !== undefined) inspected = { row };
    drawPage();
  }

  function lookOf({ row, state }: Wagon): Look {
    const issue = run.issues.find((candidate) => candidate.row === row.id);
    if ((state === 'dropped' || state === 'accepted') && issue?.kind === 'lost') return 'lost'; // a quarantined row is kept, but silver still misses it
    if (issue && ['invented', 'changed', 'repeated', 'no_order'].includes(issue.kind) && moment >= issue.step + 1) return 'wrong';
    return round.store.some(({ name, required }) => required && row.values[name] === null) ? 'broken' : 'whole';
  }

  // --- Drawing ---

  function wagonsNow(): Wagon[] {
    return wagonsAt(run, moment, onRoad(build).length + 1);
  }

  /** Runs on every frame, so it only touches what moves. */
  function drawMoment(): void {
    scene.setWagons(wagonsNow().map((wagon) => ({ ...wagon, look: wagon.look ?? lookOf(wagon) })), playing || justEnded);
    justEnded = false;
    if (round.road) drawCrewMoment();
    const slider = document.querySelector<HTMLInputElement>('#slider');
    if (slider && slider.valueAsNumber !== moment) slider.value = String(moment);
    const step = Math.ceil(moment) + Math.floor(moment);
    if (step === drawnStep) return;
    drawnStep = step;
    drawData();
    if (hasRules(round) || isMedallion(round)) element('data').prepend(...stewardReport());
    drawCode();
  }

  function drawPage(): void {
    drawnStep = -1;
    keepFocus(() => {
      drawTop();
      drawLabels();
      drawGates();
      drawTray();
      drawRunControls();
      drawGoal();
      drawBanner();
      drawCrew();
      drawLegend(kindsOfWagon(), round.road || hasCounters(round) ? 'high' : 'low');
      drawMoment();
    });
  }

  /** For the legend: a kind for every table, and one for what is made of many rows. */
  function kindsOfWagon(): Kind[] {
    const kinds = round.inputs.map(({ goods, table, path, name, nameColumn, columns }, i): Kind => {
      if (round.road) return i ? { goods, name: `The whole table ${table}`, sign: 'C' } : { goods, name: `A block of 8 GB of ${table}`, sign: 'its number' };
      const isNumber = columns.find((column) => column.name === nameColumn)!.type === 'INT';
      return { goods, name: `One row of ${path ? lower(name) : table}`, sign: isNumber ? nameColumn : `first letter of ${nameColumn}` };
    });
    if (hasCounters(round)) kinds.push({ goods: 'gold', name: 'One row of a gold object', sign: 'its number or first letter' });
    else if ([...round.start, ...round.stations].some((id) => id && stationById(level, id).op.type === 'aggregate')) kinds.push({ goods: 'gold', name: 'One group, made of many rows', sign: 'first letters of its group, – for none' });
    return kinds;
  }

  function drawTop(): void {
    const cost = costOf(level, build);
    drawTopBar(
      h('p', { class: 'chip' }, `Round ${roundIndex + 1} of ${level.rounds.length}: ${round.name}`),
      h('p', { class: 'chip' }, predicted === undefined ? `${hasCounters(round) ? 'Day' : 'Shipment'}: ${round.shipments[shipment].name}` : 'Prediction'),
      h(
        'p',
        { class: `chip credits ${round.budget !== undefined && cost > round.budget ? 'over' : ''}` },
        round.budget === undefined ? `${cost} credits` : `${cost} of ${round.budget} credits`,
      ),
    );
  }

  function drawTopBar(...chips: HTMLElement[]): void {
    element('top').replaceChildren(
      h('h1', {}, 'Lakehouse Kingdom'),
      h('button', { 'data-key': 'menu', onclick: openMenu }, 'Map'),
      h('button', { 'data-key': 'instructions', onclick: openBriefing }, 'Instructions'),
      h('p', { class: 'title' }, fullName(current)),
      drawStars(current),
      ...chips,
    );
  }

  /** The switches for the sound and the music. `redraw` draws the part of the page that they are on. */
  function soundButtons(redraw: () => void, place = ''): HTMLElement[] {
    const toggle = (key: string, name: string, isOn: boolean, change: () => void) =>
      h('button', { class: 'toggle', 'data-key': place + key, 'aria-pressed': String(isOn), onclick: () => { change(); save(); redraw(); } }, `${name} ${isOn ? 'on' : 'off'}`);
    return [
      toggle('sound', 'Sound', !isMuted(), () => { setMuted(!isMuted()); play('placed'); }),
      toggle('music', 'Music', isMusicOn(), () => { setMusicOn(!isMusicOn()); startMusic(); }),
    ];
  }

  function drawMenuSound(): void {
    keepFocus(() => element('menu-sound').replaceChildren(...soundButtons(() => { redrawBoard(); drawMenuSound(); }, 'menu-')));
  }

  function redrawBoard(): void {
    if (isCase(current)) caseBoard.redraw();
    else drawPage();
  }

  function drawStars(of: AnyLevel): HTMLElement {
    const stars = starsOf(of);
    return h(
      'span',
      { class: 'stars', role: 'img', 'aria-label': `Stars: ${STARS.filter(({ key }) => stars[key]).length} of 3` },
      ...STARS.map(({ key, name }) => h('span', { title: name, class: stars[key] ? 'on' : '' }, stars[key] ? '★' : '☆')),
    );
  }

  function drawLabels(): void {
    const stop = (index: number, name: string, kind: string, ...extra: HTMLElement[]) =>
      h(
        'div',
        { class: `stop ${kind}`, 'data-stop': String(index) },
        h('button', { class: 'name', 'data-key': `stop-${name}`, onclick: () => inspect(index) }, ...(name.startsWith('silver.') ? [h('span', { class: 'schema' }, 'silver.'), name.slice(7)] : [name])),
        ...extra,
      );
    if (hasCounters(round)) {
      element('labels').replaceChildren(
        ...round.inputs.map(({ name }, i) => stop(i, name, 'end')),
        ...stationsOf(build).map((station, plot) => {
          const { object } = goldOf(station);
          const failed = finished && run.issues.some((issue) => issue.plot === plot);
          return stop(round.inputs.length + plot, station.name, `counter ${!object ? 'gate unset' : failed ? 'gate refused' : 'gate'}`);
        }),
      );
      return placeLabels(scene);
    }
    element('labels').replaceChildren(
      stop(0, round.inputs[0].name, 'end'),
      ...round.inputs.slice(1).map(({ name }, i) => stop(onRoad(build).length + 2 + i, name, 'end')),
      ...onRoad(build).map((id, plot) => {
        if (id === null) return h('div', { class: 'stop empty', 'data-stop': String(plot + 1) }, h('span', { class: 'name' }, `Plot ${build.slice(0, plot + 1).filter((_, i) => !isFixed(round, i)).length}`));
        const { name } = stationById(level, id);
        if (round.road) return stop(plot + 1, name, 'gate');
        if (hasRules(round)) return stop(plot + 1, `${name}${actionName(id) ? `: ${actionName(id)}` : ''}`, !isReady(level, id) ? 'gate unset' : finished && run.issues.some(({ step, kind }) => step === plot && kind !== 'unexpected') ? 'gate refused' : 'gate');
        if (isFixed(round, plot)) return stop(plot + 1, name, !isReady(level, id) ? 'gate unset' : finished && run.refusedAt === plot ? 'gate refused' : 'gate');
        const label = stop(
          plot + 1,
          name,
          finished && run.refusedAt === plot ? 'station refused' : isReady(level, id) ? 'station' : 'station unset',
          h('button', { class: 'remove', 'aria-label': `Remove ${name}`, title: 'Remove', onclick: () => remove(id) }, '×'),
        );
        label.addEventListener('keydown', ({ key }) => {
          const way = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
          let to = plot + way;
          while (way && isFixed(round, to)) to += way;
          if (to !== plot && to >= 0 && to < build.length) place(id, to);
          if (key === 'Delete' || key === 'Backspace') remove(id);
        });
        label.style.setProperty('--height', String(scene.heightOn(plot)));
        draggable(label, id);
        return label;
      }),
      stop(onRoad(build).length + 1, `${storeName(level)} store`, 'end'),
    );
    placeLabels(scene);
  }

  function inspect(stop: number): void {
    if (round.road) return;
    inspected = { stop };
    drawPage();
  }

  /** The settings of every gate and station, always in sight, so the board never changes size. */
  function drawGates(): void {
    const waiting = round.stations.filter((id) => !isPlaced(id));
    element('gates').classList.remove('case');
    element('gates').classList.toggle('counters', hasCounters(round));
    element('gates').classList.toggle('rules', hasRules(round));
    element('gates').classList.toggle('boss', isMedallion(round));
    element('gates').replaceChildren(
      ...[...build, ...waiting].flatMap((id, plot) => {
        if (id === null) return [];
        const { name, cost, settings } = stationById(level, id);
        if (!settings) return [];
        const placed = plot < build.length;
        const chosen = (id.split(':')[1] ?? '').split(',');
        return h(
          'div',
          { class: 'gate-card' },
          h('p', {}, h('strong', {}, name), h('span', { class: 'cost' }, placed ? `${cost} ${cost === 1 ? 'credit' : 'credits'}` : 'place it first')),
          ...settings.map((setting, i) =>
            h(
              'div',
              { class: 'setting', role: 'group', 'aria-label': setting.name },
              h('span', {}, setting.name),
              h(
                'div',
                { class: chosen[i] || !placed ? '' : 'unset' },
                ...setting.options.map((option) =>
                  h(
                    'button',
                    {
                      'data-key': `set-${plot}-${i}-${option.id}`,
                      'aria-pressed': String(chosen[i] === option.id),
                      disabled: !placed || predicted !== undefined || setting.notFor === chosen[0],
                      onclick: () => change(build.map((other, at) => (at === plot ? choose(level, id, i, option.id) : other))),
                    },
                    ...(hasCounters(round) ? [option.name, h('span', { class: 'cost' }, String(option.cost))] : [`${option.name}${option.cost ? ` +${option.cost}` : ''}`]),
                  ),
                ),
              ),
            ),
          ),
        );
      }),
    );
  }

  function drawTray(): void {
    // Placed stations keep their space here, so the board never changes size.
    element('tray').replaceChildren(
      ...round.stations.map((id) => {
        const { name, cost, op } = stationById(level, id);
        const placed = isPlaced(id);
        const code = codeFor(op);
        const card = h(
          'button',
          { class: 'card', 'data-key': `card-${id}`, title: code, disabled: placed || predicted !== undefined, onclick: () => placeOnFirstEmpty(id) },
          h('strong', {}, name),
          h('span', { class: 'cost' }, placed ? 'placed' : `${cost} credits`),
          h('code', {}, code),
        );
        if (!placed && predicted === undefined) draggable(card, id);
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
      h('button', { class: 'primary', 'data-key': 'run', disabled: !ready(), onclick: playOrPause }, label),
      h('button', { 'data-key': 'back', disabled: moment === 0 && !playing, onclick: () => goTo(Math.ceil(moment) - 1) }, 'Step back'),
      h('button', { 'data-key': 'step', disabled: moment === end || !ready(), onclick: () => goTo(Math.floor(moment) + 1) }, 'Step'),
      // Without a run there is nothing to look back at, so the hint gets that place.
      ...(ready()
        ? [
            slider,
            h('button', { 'data-key': 'jump', disabled: !finished || !run.issues.length || run.refusedAt !== undefined, onclick: () => goToIssue(run.issues[0]) }, 'Go to problem'),
          ]
        : [h('span', { class: 'hint' }, 'Choose every setting first')]),
      h('button', { 'data-key': 'speed', 'aria-label': `Speed ${speed} times`, onclick: () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; drawPage(); } }, `${speed}×`),
      ...soundButtons(drawPage),
      h('button', { 'data-key': 'undo', disabled: !history.length || predicted !== undefined, onclick: undo }, 'Undo'),
      h('button', { 'data-key': 'reset', disabled: !history.length || predicted !== undefined, onclick: () => change([...round.start]) }, 'Start over'),
    );
  }

  function drawGoal(): void {
    const types = Object.fromEntries(round.store.map(({ name, type }) => [name, type]));
    element('goal').replaceChildren(
      h('h2', {}, hasCounters(round) ? 'What the customers need' : `What ${lower(storeName(level))} needs`),
      h('ul', {}, ...round.goals.map((goal) => h('li', {}, goal))),
      ...(round.road || hasCounters(round) || hasRules(round) ? [] : [h('p', { class: 'hint' }, isMedallion(round) ? `${round.shipments[shipment].name}:` : 'For example, the first rows:'), table(
        types,
        round.shipments[shipment].expected.slice(0, isMedallion(round) ? undefined : 2).map((values) => ({
          cells: values.map((value, i) => show(value, round.store[i].type)),
        })),
      )]),
      ...drawHints(),
    );
  }

  function drawHints(): HTMLElement[] {
    const { hints } = round;
    if (!hints) return [];
    const costsStar = hintsShown === 0 && !answered && !starsOf(level).predicted;
    return [
      h('ol', { class: 'hints' }, ...hints.slice(0, hintsShown).map((hint) => h('li', {}, hint))),
      ...(hintsShown < hints.length
        ? [h('button', { 'data-key': 'hint', onclick: () => { hintsShown++; drawPage(); } }, `Show hint ${hintsShown + 1} of ${hints.length}${costsStar ? ' (gives up the third star)' : ''}`)]
        : []),
    ];
  }

  function drawData(): void {
    if (round.road) return drawReport();
    if (hasCounters(round)) return drawCounters();
    const done = Math.floor(moment);
    if (inspected && 'row' in inspected) return drawJourney(inspected.row, done);

    const wanted = inspected?.stop;
    // How many steps are done at that stop. The mine is 0, and the store comes after the last step.
    const isSource = wanted !== undefined && (wanted === 0 || wanted > build.length + 1);
    const place =
      wanted === undefined ? done : isSource ? 0 : wanted > build.length ? run.steps.length + 1 : run.steps.findIndex(({ plot }) => plot === wanted - 1) + 1;
    const hidden = place > done || (wanted !== undefined && !isSource && place === 0);
    const at = hidden ? 0 : place;

    const step = run.steps[at - 1];
    const follow = (row: string) => {
      inspected = { row };
      drawPage();
    };
    const waiting = hidden ? [h('p', { class: 'hint' }, 'The shipment has not been there yet. Press Run or Step.')] : [];

    if (at === 0) {
      // Before the run every table is worth seeing, because their columns can differ.
      const shown = isSource ? [wanted === 0 ? 0 : wanted - build.length - 1] : [...run.inputs.keys()];
      element('data').replaceChildren(
        ...waiting,
        ...shown.flatMap((i) => {
          const { rows, types } = run.inputs[i];
          return [h('h2', {}, `Rows at the ${lower(round.inputs[i].name)}`), table(types, rows.map((row) => ({ id: row.id, cells: cells(row, types), status: '' })), follow)];
        }),
      );
      return;
    }

    const title = step ? `Rows after "${step.station.name}"` : `Rows at the ${lower(storeName(level))} store`;
    const types = (step ?? run.steps.at(-1))?.types ?? run.inputs[0].types;
    const refused = new Set(run.issues.filter(({ kind }) => kind !== 'count').map(({ row }) => row));
    const isStale = run.issues.some(({ kind }) => kind === 'stale');
    const refuseAll = run.issues.some(({ kind }) => kind === 'type');

    const rows: TableRow[] =
      step?.station.op.type === 'aggregate'
        ? [...Map.groupBy(step.outcomes, ({ after }) => after)].map(([group, { length }]) => ({ id: group.id, cells: cells(group, types), status: `from ${length} ${length === 1 ? 'row' : 'rows'}` }))
        : step
        ? step.outcomes.filter(({ status }) => status !== 'used').map(({ before, after, status }) => ({
            id: after.id,
            cells: cells(after, types).map((cell, i) => {
              const old = cells(before, types)[i];
              return cell === old || old === '' ? cell : `${old} → ${cell}`;
            }),
            status: statusText(status, step.station),
            kind: status,
          }))
        : run.output.map((row) => {
            const bad = refuseAll || refused.has(row.id);
            return { id: row.id, cells: cells(row, types), status: bad ? (isStale ? 'out of date' : 'refused') : 'accepted', kind: bad ? 'error' : 'passed' };
          });

    element('data').replaceChildren(
      h('h2', {}, title),
      table(types, rows, follow),
    );
  }

  /** The workers of a tuning round, with a lamp for every core. A round with counters only has the clock. */
  function drawCrew(): void {
    const crew = element('crew');
    if (hasCounters(round)) {
      crew.hidden = false;
      crew.replaceChildren(h('p', { id: 'clock' }), h('p', { id: 'event' }));
      return;
    }
    crew.hidden = !round.road || !ready();
    if (crew.hidden) return;
    const { workers, memoryGb } = desk(build[0]!);
    crew.replaceChildren(
      h('p', { id: 'clock' }),
      h(
        'div',
        {},
        ...Array.from({ length: workers }, () =>
          h('span', { class: 'worker' }, h('span', { class: 'hut' }, drawArt('forge')), h('span', { class: 'lamps' }, ...Array.from({ length: CORES_PER_WORKER }, () => h('i', {}))), h('small', {}, `${memoryGb} GB`)),
        ),
      ),
    );
  }

  /** The clock and the lamps change during a stage, so this runs on every frame. */
  function drawCrewMoment(): void {
    const clock = document.getElementById('clock');
    const { load } = round.shipments[shipment];
    if (!clock || !load) return;
    const done = Math.floor(moment);
    const part = moment - done;
    const stages = run.steps.map(({ stage }) => stage!);
    const stage = stages.at(done);
    const minute = minutesOf(stages.slice(0, done)) + (stage ? part * stage.minutes : 0);
    const isLate = minute > load.deadline;
    // A run that is stopped by its last stage never spends that time.
    const text = run.stopped && moment === lastMoment(run) ? 'The run stopped' : `Minute ${minute.toFixed(1)} of ${load.deadline}${isLate ? ', too late' : ''}`;
    if (clock.textContent !== text) clock.textContent = text;
    clock.classList.toggle('late', isLate);

    let busy = 0;
    if (stage && part > 0) busy = stage.broadcast ? stage.cores : Math.min(busyCores(stage), stage.tasks - Math.floor(part * stage.waves) * stage.cores);
    // Spark spreads the tasks over the workers.
    const workers = [...document.querySelectorAll('.worker')];
    for (const [worker, hut] of workers.entries()) {
      for (const [core, lamp] of hut.querySelectorAll('.lamps i').entries()) lamp.className = core * workers.length + worker < busy ? (stage!.spills ? 'spills' : 'on') : '';
    }
  }

  function desk(id: string): Tuning {
    return stationById(level, id).op as Tuning;
  }

  /** The clock, how every customer is doing, and the rows of a counter or of silver. */
  function drawCounters(): void {
    const done = Math.floor(moment);
    // An event that is under way is on the clock, but its answers only count when it is over.
    const event = run.steps[Math.ceil(moment) - 1]?.scene;
    const now: Scene = run.steps[done - 1]?.scene ?? run.start!;
    element('clock').textContent = `${round.shipments[shipment].name}, ${event?.time ?? 'before the market opens'}`;
    element('event').textContent = event?.name ?? (ready() ? 'Press Run' : 'Choose an object for every counter first');

    const stations = stationsOf(build);
    const { length } = round.inputs;
    const cell = (text: string, bad = false) => h('td', { class: bad ? 'bad' : '' }, text);
    const report = h(
      'table',
      { class: 'report' },
      h('thead', {}, h('tr', {}, ...['Customer', 'Object', 'Answer'].map((name) => h('th', { scope: 'col' }, name)))),
      h(
        'tbody',
        {},
        ...stations.map((station, plot) => {
          const { answer, failedOn, wrong, missing } = now.counters[plot];
          const count = wrong.size + missing.length;
          const text = failedOn ? 'refresh failed' : answer === undefined ? 'not asked yet' : answer === 'right' ? 'right' : `${count} ${count === 1 ? 'row' : 'rows'} wrong`;
          return h('tr', {}, h('td', {}, h('button', { 'data-key': `counter-${plot}`, onclick: () => inspect(length + plot) }, station.name)), cell(goldOf(station).object ?? '–'), cell(text, Boolean(failedOn) || answer === 'wrong'));
        }),
      ),
    );
    const sourceTable = (i: number) => {
      const { name, columns } = round.inputs[i];
      const types = Object.fromEntries(columns.map(({ name, type }) => [name, type]));
      return [h('h2', {}, name), table(types, now.sources[i].map((row) => ({ cells: cells(row, types) })))];
    };
    const wanted = inspected && 'stop' in inspected ? inspected.stop : undefined;
    const all = h('button', { 'data-key': 'all-rows', onclick: () => { inspected = undefined; drawPage(); } }, 'Show silver');
    element('data').replaceChildren(
      h('h2', {}, 'The counters'),
      report,
      ...(wanted === undefined ? round.inputs.flatMap((_, i) => sourceTable(i)) : wanted < length ? [...sourceTable(wanted), all] : [...counterTable(stations[wanted - length], now.counters[wanted - length]), all]),
    );
  }

  /** The rows at one counter, next to what the customer needed. */
  function counterTable(station: Station, { rows, missing, wrong, needed, answer, failedOn }: Scene['counters'][number]): HTMLElement[] {
    const { select, sum, target, object } = goldOf(station);
    const columns = round.inputs.flatMap(({ columns }) => columns);
    const types = Object.fromEntries([...select, ...(sum ? [sum] : [])].map((column) => [column, sum === column ? 'BIGINT' : columns.find(({ name }) => name === column)!.type]));
    const list: TableRow[] = [
      ...rows.map((row) => {
        const right = needed.get(row.id);
        const isWrong = wrong.has(row.id);
        const values = Object.keys(types).map((column) => {
          const value = show(row.values[column], types[column]);
          return isWrong && right && right.values[column] !== row.values[column] ? `${value}, not ${show(right.values[column], types[column])}` : value;
        });
        return { cells: values, status: isWrong ? 'wrong' : answer ? 'right' : '', kind: isWrong ? 'error' : answer ? 'passed' : '' };
      }),
      ...missing.map((row) => ({ cells: cells(row, types), status: 'missing', kind: 'error' })),
    ];
    const empty = object === 'view' ? 'A view stores no rows. It runs its query when the customer asks.' : 'Nothing here yet.';
    return [
      h('h2', {}, `${station.name}: ${target}`),
      ...(failedOn ? [h('p', { class: 'hint' }, `The refresh failed on ${failedOn.name}, so these rows are from the last one that worked.`)] : []),
      list.length ? table(types, list) : h('p', { class: 'hint' }, empty),
    ];
  }

  /** How many rows broke each rule so far, as the event log would show it. */
  function stewardReport(): HTMLElement[] {
    const head = ['Rule', 'Action', 'Broke the rule'].map((name) => h('th', { scope: 'col' }, name));
    const isOver = run.stopped && moment === lastMoment(run);
    return [
      h('h2', {}, "The steward's report"),
      h(
        'table',
        { class: 'report' },
        h('thead', {}, h('tr', {}, ...head)),
        h(
          'tbody',
          {},
          ...build.flatMap((id, plot) => {
            if (isMedallion(round) && plot !== round.silver) return [];
            const step = run.steps.findIndex((other) => other.plot === plot);
            const broke = step >= 0 && moment >= step + 1 ? run.steps[step].broke : undefined;
            const text = isOver ? 'not recorded' : !broke ? '–' : ruleOf(stationById(level, id!)).action === 'where' ? 'not measured' : `${broke.length} ${isMedallion(round) ? 'row' : 'order'}${broke.length === 1 ? '' : 's'}`;
            const bad = finished && run.issues.some((issue) => issue.kind === 'count' && issue.step === step);
            return h('tr', {}, h('td', {}, stationById(level, id!).name), h('td', {}, actionName(id!) ?? '–'), h('td', { class: bad ? 'bad' : '' }, text));
          }),
        ),
      ),
    ];
  }

  /** The chosen action of a rule, as its button says. */
  function actionName(id: string): string | undefined {
    const { op, settings } = stationById(level, id);
    return settings!.at(-1)!.options.find(({ set }) => op.type === 'expect' && set.action === op.action)?.name;
  }

  /** What each stage did so far, and the earlier attempts to compare it with. */
  function drawReport(): void {
    const { load } = round.shipments[shipment];
    if (!ready() || !load) {
      element('data').replaceChildren(h('h2', {}, "The foreman's report"), h('p', { class: 'hint' }, 'Choose every setting on the desk first.'));
      return;
    }
    const tuning = desk(build[0]!);
    const cell = (text: string, bad = false) => h('td', { class: bad ? 'bad' : '' }, text);
    const head = (...names: string[]) => h('thead', {}, h('tr', {}, ...names.map((name) => h('th', { scope: 'col' }, name))));
    const minutesCell = (text: string | undefined, deadline: number) => cell(text ?? '–', text === 'stopped' || Number(text) > deadline);
    element('data').replaceChildren(
      h('h2', {}, "The foreman's report"),
      h(
        'table',
        { class: 'report' },
        head('Stage', 'Tasks', 'Per task', 'Cores', 'Minutes'),
        h(
          'tbody',
          {},
          ...run.steps.map(({ station, outcomes, stage }, i) => {
            const { tasks, cores, gbPerTask, minutes, spills, broadcast } = stage!;
            if (moment <= i) return h('tr', {}, cell(station.name), cell(''), cell(''), cell(''), cell(moment === i && playing ? '' : 'waiting'));
            const failed = outcomes.some(({ status }) => status === 'error');
            return h(
              'tr',
              {},
              cell(station.name),
              ...(broadcast ? [cell('broadcast'), cell(`${size(gbPerTask)} a worker`, failed)] : [cell(String(tasks)), cell(`${size(gbPerTask)}${spills ? ', spills' : ''}`, spills)]),
              cell(failed ? '–' : `${busyCores(stage!)} of ${cores}`, busyCores(stage!) < cores),
              cell(moment < i + 1 ? 'at work' : failed ? 'stopped' : minutes.toFixed(1), failed && moment >= i + 1),
            );
          }),
        ),
      ),
      h('p', { class: 'hint' }, `Each task has ${size(memoryPerTask(tuning))} of memory: 60% of ${tuning.memoryGb} GB, shared by ${CORES_PER_WORKER} cores.`),
      ...(attempts.length
        ? [
            h('h2', {}, 'Your attempts'),
            h(
              'table',
              { class: 'report' },
              head('Settings', 'Credits', ...round.shipments.map(({ name }) => name)),
              h(
                'tbody',
                {},
                ...attempts.map(({ desk: id, minutes }) => {
                  const { partitions, hint, threshold, parallelism, workers, memoryGb } = desk(id);
                  const join = round.inputs.length > 1 ? `, ${hint ? 'broadcast()' : `threshold ${threshold}`}` : '';
                  return h(
                    'tr',
                    {},
                    cell(`${partitions} partitions${join}${parallelism ? `, parallelism ${parallelism}` : ''}, ${workers} workers of ${memoryGb} GB`),
                    cell(String(costOf(level, [id])), costOf(level, [id]) > (round.budget ?? Infinity)),
                    ...round.shipments.map(({ load }, i) => minutesCell(minutes[i], load!.deadline)),
                  );
                }),
              ),
            ),
          ]
        : []),
    );
  }

  /** Everything that happened to one row so far. */
  function drawJourney(id: string, done: number): void {
    const { input, source, parts, visits } = trace(run, id);
    const made = parts && run.steps.find(({ outcomes }) => outcomes.some(({ after }) => after.id === id));
    let { types } = made ?? run.inputs[input];
    const list = [
      made
        ? h('li', {}, `${made.station.name}: made from `, ...parts!.flatMap(({ id: part, name }) => [h('button', { 'data-key': `part-${part}`, onclick: () => { inspected = { row: part }; drawPage(); } }, name), ' ']), h('code', {}, describe(source, types)))
        : h('li', {}, `${round.inputs[input].name}: `, h('code', {}, describe(source, types))),
    ];
    let gone = false;
    for (const { step: index, outcome } of visits) {
      if (index >= done) break;
      const step = run.steps[index];
      const { before, after, status } = outcome;
      if (status === 'merged') {
        list.push(h('li', { class: 'changed' }, `${step.station.name}: became part of `, h('button', { 'data-key': 'group', onclick: () => { inspected = { row: after.id }; drawPage(); } }, after.name)));
        gone = true;
        break;
      }
      const changes = Object.keys(step.types)
        .filter((column) => before.values[column] !== after.values[column])
        .map((column) => `${column}: ${column in before.values ? `${show(before.values[column], types[column])} → ` : ''}${show(after.values[column], step.types[column])}`);
      changes.push(...Object.keys(types).filter((column) => !(column in step.types)).map((column) => `${column} removed`));
      if (status === 'copied') changes.unshift(STATUS_TEXT.copied);
      list.push(h('li', { class: status }, `${step.station.name}: `, h('code', {}, changes.join(', ') || statusText(status, step.station) || 'no change')));
      types = step.types;
      gone = status === 'used' || status === 'dropped' || status === 'error' || status === 'stopped';
    }
    if (!gone && done > run.steps.length) {
      const refused = run.issues.some(({ kind, row }) => kind === 'type' || (row === id && kind !== 'count'));
      list.push(h('li', { class: refused ? 'error' : 'passed' }, `${storeName(level)} store: ${refused ? 'refused' : 'accepted'}`));
    }
    element('data').replaceChildren(
      h('h2', {}, source.name),
      h('ol', { class: 'journey' }, ...list),
      h('button', { 'data-key': 'all-rows', onclick: () => { inspected = undefined; drawPage(); } }, 'Show all rows'),
    );
  }

  function drawCode(): void {
    const counter = hasCounters(round) && inspected && 'stop' in inspected ? inspected.stop - round.inputs.length : undefined;
    const active = counter !== undefined ? counter : finished && run.refusedAt !== undefined ? run.refusedAt : moment > 0 ? run.steps[Math.ceil(moment) - 1]?.plot : undefined;
    element('code').replaceChildren(
      h('h2', {}, hasCounters(round) ? 'Your objects in SQL' : hasRules(round) ? 'Your rules in SQL' : isMedallion(round) ? 'Your pipeline in Python and SQL' : `Your ${work()} in PySpark`),
      h('pre', {}, ...toCode(level, round, build).map(({ text, plot }) => h('code', { class: plot !== undefined && plot === active ? 'active' : '' }, `${text}\n`))),
    );
  }

  function drawBanner(): void {
    const banner = element('banner');
    const { name } = round.shipments[shipment];
    const isLastShipment = shipment === round.shipments.length - 1;
    const isLastRound = roundIndex === level.rounds.length - 1;

    if (predicted !== undefined && finished) {
      const { answer, options, explanation } = level.prediction;
      const isRight = predicted === answer;
      banner.className = isRight ? 'won' : 'lost';
      banner.replaceChildren(
        h('h2', {}, isRight ? 'You predicted it' : 'That is not what happened'),
        ...(isRight ? (starsOf(level).predicted ? [] : [h('p', {}, hintsShown ? 'No third star, because you used a hint.' : 'No third star, because it only counts on the first try. Open the level again for a new try.')]) : [h('p', {}, `What happened: ${options[answer]}`)]),
        h('p', {}, explanation),
        h('button', { class: 'primary', 'data-key': 'recap', onclick: openRecap }, 'Go to the recap'),
      );
      return;
    }

    if (!finished) {
      banner.className = 'intro';
      banner.replaceChildren(h('p', {}, message || (predicted === undefined && moment === 0 && !playing ? (shipment === 0 ? round.intro : hasCounters(round) ? 'The same objects, one day later. They still hold what they stored.' : `The same ${work()}, with ${lower(name)}'s shipment.`) : '')));
      return;
    }

    if (run.issues.length) {
      // One cause at a time, so that the message leaves the wagons in sight.
      const problems = [...Map.groupBy(run.issues.filter(({ kind }) => kind !== 'late'), ({ message }) => message)];
      const late = run.issues.find(({ kind }) => kind === 'late');
      const [text, issues] = problems[shownCause];
      const isRepair = roundIndex === 0 && !isLastRound;
      const allPlaced = round.stations.every(isPlaced);
      banner.className = 'lost';
      banner.replaceChildren(
        h('h2', {}, run.refusedAt !== undefined ? 'Spark refused this pipeline' : run.stopped ? 'The run stopped' : round.road ? `${name}'s shipment is late` : hasCounters(round) ? `${name}, not every answer is right` : `${name}'s shipment is not right yet`, ...(shipment > 0 ? [h('small', {}, `${work() === 'pipeline' ? 'This' : 'These'} ${work()} worked ${shipment > 1 ? 'on the first two days, but not on the third' : 'today, but not tomorrow'}.`)] : [])),
        ...(late ? [h('p', {}, late.message)] : []),
        ...(run.refusedAt !== undefined ? [h('p', {}, 'It checks every column before it starts, so no row moved.')] : []),
        h(
          'p',
          { class: 'cause' },
          `${text} `,
          // Several copies of one order need only one button.
          ...issues
            .filter(({ rowName }, i) => rowName !== undefined && issues.findIndex((other) => other.rowName === rowName) === i)
            .map((issue) => h('button', { 'data-key': `issue-${issue.kind}-${issue.row}`, onclick: () => goToIssue(issue) }, issue.rowName!)),
        ),
        h(
          'div',
          { class: 'next-steps' },
          ...(problems.length > 1
            ? [h('span', {}, `${problems.length} problems: `, ...problems.map((_, i) => h('button', { 'data-key': `cause-${i}`, 'aria-label': `Problem ${i + 1}`, 'aria-pressed': String(i === shownCause), onclick: () => { shownCause = i; keepFocus(drawBanner); } }, String(i + 1))))]
            : []),
          ...(isRepair ? [h('span', {}, h('strong', {}, 'Your turn: '), work() !== 'pipeline' || round.stations.length === 0 ? 'change the settings below the board, and run it again.' : allPlaced ? 'drag one building on the road onto the other to swap them, and run it again.' : 'drag a station onto the road or onto a building, point at a building and press × to remove it, and run it again.')] : []),
        ),
      );
      return;
    }

    if (isLastShipment && isLastRound) return drawWin(banner);
    const { load } = round.shipments[shipment];
    const arrived = hasCounters(round)
      ? 'Every customer got the right answer.'
      : load
      ? `The orders arrived after ${minutesOf(run.steps.map(({ stage }) => stage!)).toFixed(1)} minutes, before the deadline of ${load.deadline}.`
      : `All ${run.output.length} expected rows reached ${lower(storeName(level))}, and nothing else did.${hasRules(round) || isMedallion(round) ? ' The report is right too.' : ''}`;
    const following = isLastShipment ? '' : lower(round.shipments[shipment + 1].name);
    const [title, text, action, next]: [string, string, string, () => void] = isLastShipment
      ? ['Repaired', arrived, `Go to round ${roundIndex + 2}`, () => openRound(roundIndex + 1)]
      : [hasCounters(round) ? `${name}, every answer is right` : `${name}'s shipment is correct`, `${arrived} Now the same ${work()} ${work() === 'pipeline' ? 'meets' : 'meet'} ${following}${hasCounters(round) ? '' : "'s shipment"}.`, hasCounters(round) ? 'Go to tomorrow' : `Run ${following}'s shipment`, () => { openShipment(shipment + 1); playOrPause(); }];
    banner.className = 'won';
    banner.replaceChildren(h('h2', {}, title), h('p', {}, text), h('button', { class: 'primary', 'data-key': 'next', onclick: next }, action));
  }

  function drawWin(banner: HTMLElement): void {
    const cost = costOf(level, build);
    const stars = starsOf(level);
    const inBudget = cost <= (round.budget ?? Infinity);
    if (!stars.correct || (inBudget && !stars.budget)) {
      stars.correct = true;
      stars.budget ||= inBudget;
      save();
      drawTop();
    }
    banner.className = 'won';
    banner.replaceChildren(
      h('h2', {}, 'Level complete'),
      ...(run.stopped ? [h('p', {}, `The update stopped at ${run.steps.at(-1)!.outcomes.find(({ status }) => status === 'error')!.before.name}, and ${lower(storeName(level))} kept what it had. This time that is the right result.`)] : []),
      h('p', {}, `Your ${work()} survived ${round.shipments.length > 2 ? 'all three' : 'both'} ${hasCounters(round) ? 'days' : 'shipments'} for ${cost} credits, ${inBudget ? 'within the budget' : `over the budget of ${round.budget}. ${round.road ? 'Use fewer or smaller workers' : hasCounters(round) ? 'Find a counter that pays for the same work again and again' : hasRules(round) ? 'Find a rule that stores more than anyone asked for' : isMedallion(round) ? 'The score board asks all day. Find what pays for the same work every time' : 'Remove what it does not need'} to earn the second star`}.`),
      h('button', { class: 'primary', 'data-key': 'predict', onclick: () => askPrediction(showPrediction) }, answered || stars.predicted ? 'Predict again' : hintsShown ? 'Predict what one change does' : 'Predict for the third star'),
      ' ',
      h('button', { 'data-key': 'recap', onclick: openRecap }, 'Skip to the recap'),
    );
  }

  // --- After the win ---

  function openDialog(title: string, ...content: HTMLElement[]): HTMLDialogElement {
    const dialog = element('dialog') as HTMLDialogElement;
    dialog.replaceChildren(h('h2', { id: 'dialog-title' }, title), ...content);
    dialog.showModal();
    // Focus on a button at the end must not hide the title.
    dialog.scrollTop = 0;
    return dialog;
  }

  function askPrediction(onAnswer: (answer: number) => void): void {
    const { question, options } = current.prediction;
    const dialog = openDialog(
      'What would happen?',
      h('p', {}, question),
      h('div', { class: 'options' }, ...options.map((option, i) => h('button', { onclick: () => { dialog.close(); onAnswer(i); } }, option))),
      h('p', { class: 'hint' }, 'Answer first. Then the board runs the change, so you can see it.'),
    );
  }

  /** Runs the changed pipeline on the last shipment, which shows the answer. */
  function showPrediction(answer: number): void {
    if (answer === level.prediction.answer && !hintsShown && !answered) {
      starsOf(level).predicted = true;
      save();
    }
    answered = true;
    ownBuild = build;
    predicted = answer;
    showBuild(level.prediction.build, round.shipments.length - 1);
    playOrPause();
  }

  function openRecap(): void {
    if (isCase(current)) caseBoard.endPrediction();
    else if (predicted !== undefined) {
      predicted = undefined;
      showBuild(ownBuild, 0);
    }
    const { text, code, docs } = current.recap;
    const stars = starsOf(current);
    const next = ALL_LEVELS[ALL_LEVELS.indexOf(current) + 1];
    const dialog = openDialog(
      'What to remember',
      h('ul', { class: 'earned' }, ...STARS.map(({ key, name }) => h('li', { class: stars[key] ? 'on' : '' }, `${stars[key] ? '★' : '☆'} ${name}`))),
      ...text.map((paragraph) => h('p', {}, paragraph)),
      h('pre', {}, code),
      h('p', {}, h('strong', {}, 'Read more: '), ...docs.flatMap(({ name, url }, i) => [i ? ', ' : '', h('a', { href: url, target: '_blank', rel: 'noopener' }, name)])),
      h(
        'div',
        { class: 'actions' },
        ...(next ? [h('button', { class: 'primary', autofocus: true, onclick: () => { dialog.close(); openLevel(next); openBriefing(); } }, `Go to ${shortName(next)}`)] : []),
        h('button', { onclick: () => { dialog.close(); openLevel(current); } }, 'Play again'),
        h('button', { autofocus: !next, onclick: () => { dialog.close(); openMenu(); } }, 'Map'),
        h('button', { onclick: () => dialog.close() }, 'Back to the board'),
      ),
    );
  }

  function cells(row: Row, types: Types): string[] {
    return Object.keys(types).map((column) => show(row.values[column], types[column]));
  }

  function describe(row: Row, types: Types): string {
    return Object.keys(types).slice(1).map((column) => `${column} ${show(row.values[column], types[column])}`).join(', ');
  }
}

const STATUS_TEXT: Record<Status, string> = { passed: '', copied: 'extra row', used: 'matched here, or not needed', merged: 'became part of a group', changed: 'changed', dropped: 'dropped', error: 'failed here', stopped: 'stopped', counted: 'broke the rule, kept' };

function statusText(status: Status, { op }: Station): string {
  return status === 'dropped' && op.type === 'expect' && op.action === 'quarantine' ? 'quarantined' : STATUS_TEXT[status];
}

interface TableRow {
  id?: string;
  cells: string[];
  status?: string;
  kind?: string;
}

function table(types: Types, rows: TableRow[], onRow?: (id: string) => void): HTMLElement {
  const hasStatus = onRow !== undefined || rows.some(({ status }) => status);
  return h(
    'table',
    { class: Object.keys(types).length > 4 ? 'wide' : '' },
    h('thead', {}, h('tr', {}, ...Object.entries(types).map(([column, type]) => h('th', { scope: 'col' }, ...breakable(column), h('small', {}, type))), ...(hasStatus ? [h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Status'))] : []))),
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
          ...(hasStatus ? [h('td', { class: 'status' }, status ?? '')] : []),
        ),
      ),
    ),
  );
}

/** Lets a long column name wrap after an underscore. */
function breakable(column: string): (Node | string)[] {
  return column.split(/(?<=_)/).flatMap((part, i) => (i ? [h('wbr', {}), part] : [part]));
}

