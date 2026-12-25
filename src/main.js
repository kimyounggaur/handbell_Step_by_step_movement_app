import { MOVEMENTS } from './motion.js';
import { createEngine } from './engine.js';
import { createScene } from './scene.js';
import { createFallback } from './fallback.js';
import { createBellAudio } from './audio.js';

const $ = id => document.getElementById(id);
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const handButtons = [...document.querySelectorAll('[data-hand]')];
const stepButtons = [...document.querySelectorAll('[data-step]')];
const viewButtons = [...document.querySelectorAll('[data-view]')];
const fullscreenLabel = $('fullscreen').querySelector('span') || $('fullscreen');
const mediaReduced = matchMedia('(prefers-reduced-motion: reduce)');
const settings = { view:'diag', lastPreset:'diag', wristFocus:true, trajectory:true, reducedMotion:mediaReduced.matches };
const fallback = createFallback($('fallback-view'));
const isStandalone = document.documentElement.hasAttribute('data-standalone');
let scene;
let sceneState = 'idle';
let graphicsReady = false;
let forceCards = false;
let contextLost = false;
let frame = performance.now();
let rafId = 0;
let sceneBusy = false;
let displayStrikeUntil = 0;
let positionHintUntil = 0;
let liveKey = '';
let lastRenderKey = '';
const handsLabel = { both:'양손', L:'연주자 왼손', R:'연주자 오른손' };
const viewLabel = { front:'정면', side:'측면', diag:'비스듬히', free:'자유 시점' };
const diagnostics = { events:[], voices:0, strikeSignals:0, frames:0, sceneStatus:'loading' };

const audio = createBellAudio(status => {
  $('audio-retry').hidden = status !== 'blocked';
});

const engine = createEngine({onEvent(event) {
  diagnostics.events.push({ ...event, wall:performance.now() });
  if (diagnostics.events.length > 300) diagnostics.events.shift();
  if (event.type === 'strike') {
    diagnostics.strikeSignals++;
    displayStrikeUntil = performance.now() + 650;
    if (engine.state.sound) diagnostics.voices += audio.strike(event.hands);
  } else if (event.type === 'cancel') {
    audio.cancel();
    displayStrikeUntil = 0;
  }
}});

function advance(now = performance.now()) {
  const delta = Math.max(0, now - frame);
  frame = now;
  if (!document.hidden) engine.tick(delta);
}

function command(cmd, fromUser = true) {
  advance();
  if (fromUser && (engine.state.sound || cmd.sound)) void audio.enable();
  const accepted = engine.dispatch(cmd);
  if (accepted && (cmd.type === 'replay' || cmd.type === 'select')) {
    positionHintUntil = performance.now() + 250;
  }
  update();
}

function setView(view) {
  settings.view = view;
  if (view !== 'free') settings.lastPreset = view;
  scene?.setView(view);
  update();
}

function setGraphicsStatus(status) {
  const message = typeof status === 'object' ? status.message : null;
  status = typeof status === 'object' ? status.kind : status;
  diagnostics.sceneStatus = status;
  const labels = {
    loading:'3D 준비 중', ready:'기본 3D 모델', basic:'기본 3D 모델',
    fallback:'정지컷 교재 사용 중', contextlost:'그래픽 일시 중단',
    contextrestored:'3D 복구 가능', glb:'실사형 모델', real:'실사형 모델', pending:'모델 준비됨 · 초기화 시 적용', error:'기본 모델 사용 중'
  };
  $('model-status').textContent = message || labels[status] || status;
}

function useCards() {
  return settings.reducedMotion || forceCards || contextLost || !graphicsReady;
}

function setText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function setHidden(element, hidden) {
  if (element.hidden !== hidden) element.hidden = hidden;
}

function setDisabled(element, disabled) {
  if (element.disabled !== disabled) element.disabled = disabled;
}

function needsLoop(now = performance.now()) {
  return !document.hidden && (engine.active || now < displayStrikeUntil || (!useCards() && sceneBusy));
}

function scheduleFrame() {
  if (rafId || document.hidden) return;
  frame = performance.now();
  rafId = requestAnimationFrame(animate);
}

function animate() {
  rafId = 0;
  const now = performance.now();
  advance(now);
  diagnostics.frames++;
  update(now);
  if (needsLoop(now)) scheduleFrame();
}

function ensureScene() {
  if (sceneState !== 'idle') return;
  sceneState = 'loading';
  setGraphicsStatus('loading');
  createScene({
    canvas:$('stage-canvas'),
    insetCanvas:$('inset-canvas'),
    modelUrl:$('stage-canvas').dataset.modelUrl || (isStandalone ? null : new URL('../models/Handbell_Ringer.glb', import.meta.url).href),
    onFailure(reason) {
      if (reason === 'contextrestored') {
        contextLost = false; sceneState = 'ready'; graphicsReady = true; forceCards = true;
        setGraphicsStatus('contextrestored');
      } else {
        contextLost = true; forceCards = true; setGraphicsStatus('contextlost');
        if (['playing','countdown','personalWait'].includes(engine.state.status)) engine.dispatch({type:'pause'});
      }
      update();
    },
    onViewChange(view) { if (settings.view !== view) { settings.view = view; if (view !== 'free') settings.lastPreset = view; } },
    onModelStatus(status) { setGraphicsStatus(status); },
    onNeedRender() { sceneBusy = true; scheduleFrame(); }
  }).then(instance => {
    scene = instance; sceneState = 'ready'; graphicsReady = true;
    scene.setView(settings.lastPreset);
    setGraphicsStatus(scene.modelStatus || 'basic'); update();
  }).catch(error => {
    console.warn('Using offline lesson cards:', error);
    sceneState = 'failed';
    setGraphicsStatus('fallback');
    forceCards = true;
    update();
  });
}

function updateGraphics(state) {
  const cards = useCards();
  setHidden($('fallback-view'), !cards);
  setHidden($('stage-canvas'), cards);
  const focus = !cards && state.current === 5 && settings.wristFocus;
  setHidden($('inset-wrap'), !focus);
  setText($('inset-label'), state.hand === 'both' ? '오른손 확대 · 양손 동시' : handsLabel[state.hand] + ' 확대');
  setText($('fallback-switch'), cards ? (sceneState === 'loading' ? '3D 준비 중' : '3D 보기') : '정지컷 보기');
  setDisabled($('fallback-switch'), cards && (sceneState === 'failed' || sceneState === 'loading' || contextLost));
  if (cards) {
    sceneBusy = false;
    fallback.render(state, { ...settings, view: settings.view === 'free' ? settings.lastPreset : settings.view });
  } else {
    sceneBusy = Boolean(scene.render(state, settings));
  }
}

function update(now = performance.now()) {
  const state = engine.state;
  const movement = MOVEMENTS[state.current - 1];
  const currentName = movement && state.captions ? movement.name : '';
  const countdown = Math.ceil(state.remaining / 1000);
  const phase = state.status;
  const isBusy = ['countdown','playing','personalWait'].includes(phase);
  const title = state.current ? `${state.current}번${currentName ? ' · ' + currentName : ''}` : '준비 자세';
  setText($('stage-title'), title);
  const statusText = {
    ready:'시작할 준비', countdown:`벨을 잡을 준비 · ${countdown}`, playing:'시범 중',
    teacherWait:'직접 해 보세요 · 다음을 기다립니다', personalWait:`직접 해 보세요 · ${countdown}초`,
    paused:'일시정지 · 재개를 눌러 주세요', complete:'연습 완료'
  }[phase];
  const displayStatus = (positionHintUntil > now && phase === 'playing' && state.elapsed < 250 && state.captions)
    ? '출발 자세 · 시범 중'
    : statusText;
  setText($('stage-status'), displayStatus);
  setText($('stage-cue'), state.captions ? (movement?.cue ?? '벨을 테이블에 놓고 준비해요.') : '');
  setText($('hand-label'), handsLabel[state.hand]);
  setHidden($('target-label'), !(state.target && state.target !== state.current));
  setText($('target-label'), state.target ? '목표 ' + state.target + '번' : '');
  setHidden($('strike-indicator'), now >= displayStrikeUntil);
  const announcement = [phase,state.current,state.hand,state.captions].join(':');
  if (announcement !== liveKey) {
    liveKey = announcement;
    $('live-status').textContent = [handsLabel[state.hand], title, statusText].join(' · ');
  }

  const key = [phase,state.current,state.target,state.hand,state.mode,state.speed,state.sound,state.captions,state.waitSeconds,settings.view,settings.wristFocus,settings.trajectory,settings.reducedMotion].join('|');
  if (key !== lastRenderKey) {
    lastRenderKey = key;
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
    for (const button of handButtons) button.setAttribute('aria-pressed', String(button.dataset.hand === state.hand));
    for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === settings.view));
    setText($('view-status'), viewLabel[settings.view] || '자유 시점');
    for (const button of stepButtons) {
      const id = Number(button.dataset.step);
      const m = MOVEMENTS[id - 1];
      const current = id === state.current;
      const target = id === state.target && id !== state.current;
      button.classList.toggle('is-current', current);
      button.classList.toggle('is-target', target);
      if (current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      const stepName = button.querySelector('.step-name');
      setText(stepName, state.captions ? m.name : '동작');
      setText(button.querySelector('.step-state'), current ? '현재' : target ? '목표' : '');
      button.setAttribute('aria-label', [id + '번', state.captions ? m.name : '동작', current ? '현재' : target ? '목표' : ''].filter(Boolean).join(' '));
    }
    $('speed').value = String(state.speed);
    $('sound').checked = state.sound;
    $('captions').checked = state.captions;
    $('wait-seconds').value = String(state.waitSeconds);
    setHidden($('wait-setting'), state.mode !== 'solo');
    setDisabled($('wait-seconds'), state.mode !== 'solo' || !['ready','complete'].includes(phase));
    setText($('mode-description'), {step:'교사가 다음을 눌러 한 동작씩 시범을 보입니다.',demo:'일곱 동작을 연속으로 시범합니다.',solo:'시범을 본 뒤 대기 시간 동안 실제 벨로 따라 해 보세요.'}[state.mode]);
    $('wrist-focus').checked = settings.wristFocus;
    $('trajectory').checked = settings.trajectory;
    $('reduced-motion').checked = settings.reducedMotion;
    setHidden($('start'), state.mode === 'step' || (phase !== 'ready' && phase !== 'complete'));
    setText($('start'), phase === 'complete' ? '처음부터' : state.mode === 'solo' ? '연습 시작' : '전체 시범 시작');
    setHidden($('next'), state.mode !== 'step');
    setDisabled($('next'), isBusy || phase === 'paused');
    setText($('next'), phase === 'complete' ? '처음부터' : phase === 'ready' ? '첫 동작 시작' : '다음');
    setDisabled($('replay'), !state.current);
    setText($('replay'), phase === 'complete' ? '마지막 동작 다시 보기' : '다시 보기');
    setHidden($('pause'), !isBusy && phase !== 'paused');
    setDisabled($('pause'), !isBusy && phase !== 'paused');
    setText($('pause'), phase === 'paused' ? '재개' : '일시정지');
  }
  try { updateGraphics(state); } catch (error) {
    console.error('3D render failed', error);
    if (useCards()) return;
    contextLost = true; forceCards = true; sceneBusy = false;
    if (isBusy) engine.dispatch({type:'pause'});
    setGraphicsStatus('fallback');
    try { updateGraphics(engine.state); } catch (fallbackError) { console.error('Fallback render failed', fallbackError); }
  }
  if (needsLoop(now)) scheduleFrame();
}

function listenClick(id, fn) { $(id).addEventListener('click', fn); }
for (const b of modeButtons) b.addEventListener('click', () => command({type:'mode', mode:b.dataset.mode}));
for (const b of handButtons) b.addEventListener('click', () => command({type:'hand', hand:b.dataset.hand}));
for (const b of stepButtons) b.addEventListener('click', () => command({type:'select', id:Number(b.dataset.step)}));
for (const b of viewButtons) b.addEventListener('click', () => setView(b.dataset.view));
listenClick('start', () => command({type:'start'}));
listenClick('next', () => command({type:engine.state.status === 'complete' ? 'start' : 'next'}));
listenClick('replay', () => command({type:'replay'}));
listenClick('pause', () => command({type:engine.state.status === 'paused' ? 'resume' : 'pause'}));
listenClick('reset', () => command({type:'reset'}));
listenClick('audio-retry', () => void audio.enable());
$('speed').addEventListener('change', e => command({type:'speed', speed:Number(e.target.value)}));
$('wait-seconds').addEventListener('change', e => command({type:'wait', seconds:Number(e.target.value)}));
for (const id of ['sound','captions']) $(id).addEventListener('change', e => command({type:id,[id]:e.target.checked}));
for (const [id,key] of [['wrist-focus','wristFocus'],['trajectory','trajectory'],['reduced-motion','reducedMotion']]) {
  $(id).addEventListener('change', e => {
    settings[key] = e.target.checked;
    if (key === 'reducedMotion' && !settings.reducedMotion && !forceCards && sceneState === 'idle') ensureScene();
    update();
  });
}
mediaReduced.addEventListener('change', e => {
  settings.reducedMotion = e.matches;
  if (!settings.reducedMotion && !forceCards && sceneState === 'idle') ensureScene();
  update();
});
listenClick('fallback-switch', () => {
  if (useCards()) {
    if (sceneState === 'failed' || sceneState === 'loading' || contextLost) return;
    forceCards = false; settings.reducedMotion = false;
    if (sceneState === 'idle') {
      ensureScene();
    } else {
      scene?.setView(settings.lastPreset);
      settings.view = settings.lastPreset;
    }
  } else forceCards = true;
  update();
});

const app = $('app');
async function toggleFullscreen() {
  if (document.fullscreenElement) {
    await document.exitFullscreen().catch(() => {});
  } else if (app.classList.contains('expanded')) {
    app.classList.remove('expanded');
  } else {
    try {
      if (!app.requestFullscreen) throw Error('Fullscreen unavailable');
      await app.requestFullscreen();
    } catch { app.classList.add('expanded'); }
  }
  updateFullscreen();
}
function updateFullscreen() {
  const expanded = Boolean(document.fullscreenElement) || app.classList.contains('expanded');
  $('fullscreen').setAttribute('aria-pressed', String(expanded));
  setText(fullscreenLabel, expanded ? '전체화면 닫기' : '전체화면');
  scene?.resize();
}
listenClick('fullscreen', () => void toggleFullscreen());
let justExitedFullscreen = 0;
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) justExitedFullscreen = performance.now();
  updateFullscreen();
});
document.addEventListener('rollbook:open', () => {
  if (['playing','countdown','personalWait'].includes(engine.state.status)) command({type:'pause'}, false);
});
document.addEventListener('keydown', e => {
  if ($('rollbook-dialog')?.open) return;
  if (e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  if (e.code === 'Escape') {
    const settingsPanel = $('view-settings');
    if (document.fullscreenElement) { e.preventDefault(); void document.exitFullscreen().catch(() => {}); return; }
    if (app.classList.contains('expanded')) { e.preventDefault(); app.classList.remove('expanded'); updateFullscreen(); return; }
    if (performance.now() - justExitedFullscreen < 400 && justExitedFullscreen !== 0) return;
    if (settingsPanel?.open) { settingsPanel.open = false; return; }
    const keyboardPanel = document.querySelector('.keyboard-guide[open]');
    if (keyboardPanel) { keyboardPanel.open = false; return; }
    command({type:'reset'}); return;
  }
  if (e.target instanceof Element && (e.target.matches('input, textarea, select, [contenteditable="true"]') || e.target.closest('[contenteditable="true"]'))) return;
  const number = /^(?:Digit|Numpad)([0-7])$/.exec(e.code);
  const left = ['KeyQ','KeyW','KeyE','KeyR','KeyT','KeyY','KeyU'];
  const right = ['KeyA','KeyS','KeyD','KeyF','KeyG','KeyH','KeyJ'];
  let cmd;
  if (number) cmd = Number(number[1]) ? {type:'select',id:Number(number[1]),hand:'both'} : {type:'reset'};
  else if (left.includes(e.code)) cmd = {type:'select',id:left.indexOf(e.code)+1,hand:'L'};
  else if (right.includes(e.code)) cmd = {type:'select',id:right.indexOf(e.code)+1,hand:'R'};
  if (cmd) { e.preventDefault(); command(cmd); }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (['playing','countdown','personalWait'].includes(engine.state.status)){
      engine.dispatch({type:'pause'}); update();
    }
  } else {
    frame = performance.now();
    if (needsLoop(frame)) scheduleFrame();
  }
});
window.addEventListener('resize', () => { scene?.resize(); update(); });
new ResizeObserver(() => { scene?.resize(); update(); }).observe($('stage'));

if (!settings.reducedMotion && !forceCards) {
  ensureScene();
} else {
  setGraphicsStatus('fallback');
}

// Read-only diagnostics for acceptance tests, using the same application entry point.
window.handbell = Object.freeze({
  get state() { return structuredClone(engine.state); },
  get diagnostics() { return structuredClone(diagnostics); },
  get graphicsReady() { return graphicsReady && !contextLost; }
});
update();
