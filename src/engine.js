import { MOVEMENTS, POSES, interpolatePose, samplePose, selectedHands } from './motion.js';

const modes = ['step', 'demo', 'solo'];
const hands = ['both', 'L', 'R'];
const activeStates = ['playing', 'countdown', 'personalWait'];
const newArm = () => ({ pose: { ...POSES.stand }, held: false });
const copyPose = name => ({ ...POSES[name] });
const sequenceTo = id => Array.from({ length: id }, (_, index) => index + 1);

export function createEngine({ onEvent = () => {} } = {}) {
  const state = {
    mode: 'step', hand: 'both', status: 'ready',
    current: 0, target: 0, elapsed: 0, remaining: 0,
    speed: 1, sound: true, captions: true, waitSeconds: 4,
    arms: { L: newArm(), R: newArm() },
    strikeSerial: 0, phaseSerial: 0, execution: 0,
    sequence: [], pausedFrom: null,
  };
  let sequenceIndex = 0;
  let stepSerial = 0;
  let auxiliary = null;
  let kind = null;
  let strikeConsumed = false;

  function emit(type, extra = {}) {
    onEvent({ type, execution: state.execution, current: state.current, ...extra });
  }

  function setStatus(status) {
    if (state.status === status) return;
    state.status = status;
    state.phaseSerial++;
    emit('phase', { status });
  }

  function cancel() {
    emit('cancel');
    state.execution++;
    state.pausedFrom = null;
    state.sequence = [];
    state.remaining = 0;
    sequenceIndex = 0;
    auxiliary = null;
    kind = null;
    strikeConsumed = false;
  }

  function resetArms() {
    state.arms = { L: newArm(), R: newArm() };
  }

  function ready() {
    cancel();
    resetArms();
    state.current = 0;
    state.target = 0;
    state.elapsed = 0;
    setStatus('ready');
  }

  function restoreStart(id) {
    const movement = MOVEMENTS[id - 1];
    for (const hand of selectedHands(state.hand)) {
      state.arms[hand] = {
        pose: copyPose(movement.startPose),
        held: movement.startBell === 'held',
      };
    }
  }

  function beginStep(id) {
    state.current = id;
    state.elapsed = 0;
    state.remaining = 0;
    stepSerial++;
    strikeConsumed = false;
    restoreStart(id);
    setStatus('playing');
    state.phaseSerial++;
    emit('step', { id, target: state.target, stepSerial });
  }

  function setSequence(sequence, executionKind, target = sequence.at(-1)) {
    state.sequence = sequence;
    sequenceIndex = 0;
    state.target = target;
    kind = executionKind;
  }

  function start() {
    if (!['ready', 'complete'].includes(state.status)) return false;
    cancel();
    resetArms();
    state.current = 0;
    state.elapsed = 0;
    const sequence = state.mode === 'step' ? [1] : sequenceTo(7);
    setSequence(sequence, 'start');
    if (state.mode === 'solo') {
      state.remaining = 3000;
      setStatus('countdown');
    } else {
      beginStep(sequence[0]);
    }
    return true;
  }

  function prepareOtherHand() {
    if (state.hand === 'both') return;
    const other = state.hand === 'L' ? 'R' : 'L';
    const arm = state.arms[other];
    if (arm.held) {
      auxiliary = { hand: other, from: { ...arm.pose }, elapsed: 0 };
    } else {
      state.arms[other] = newArm();
    }
  }

  function select(id, hand = state.hand) {
    if (!Number.isInteger(id) || id < 1 || id > 7 || !hands.includes(hand)) return false;
    if (state.status === 'playing' && state.mode === 'step' &&
      kind === 'select' && state.hand === hand && state.target === id) return false;
    const selected = selectedHands(hand);
    const readyCount = selected.filter(side => state.arms[side].held).length;
    cancel();
    state.mode = 'step';
    state.hand = hand;
    if (hand === 'both' && readyCount === 1) resetArms();
    prepareOtherHand();
    setSequence(readyCount < selected.length ? sequenceTo(id) : [id], 'select', id);
    beginStep(state.sequence[0]);
    return true;
  }

  function replay() {
    if (!state.current || (state.status === 'playing' && kind === 'replay')) return false;
    const id = state.current;
    cancel();
    state.mode = 'step';
    prepareOtherHand();
    setSequence([id], 'replay', id);
    beginStep(id);
    return true;
  }

  function next() {
    if (state.mode !== 'step') return false;
    if (state.status === 'ready' || state.status === 'complete') return start();
    if (state.status !== 'teacherWait') return false;
    const id = state.current + 1;
    setSequence([id], 'next', id);
    beginStep(id);
    return true;
  }

  function finishStep() {
    const movement = MOVEMENTS[state.current - 1];
    for (const hand of selectedHands(state.hand)) {
      state.arms[hand] = {
        pose: copyPose(movement.endPose),
        held: movement.endBell === 'held',
      };
    }
    if (state.mode === 'solo') {
      state.remaining = state.waitSeconds * 1000;
      setStatus('personalWait');
      return;
    }
    if (sequenceIndex + 1 < state.sequence.length) {
      sequenceIndex++;
      beginStep(state.sequence[sequenceIndex]);
      return;
    }
    setStatus(state.current === 7 ? 'complete' : 'teacherWait');
  }

  function finishPersonalWait() {
    if (sequenceIndex + 1 < state.sequence.length) {
      sequenceIndex++;
      beginStep(state.sequence[sequenceIndex]);
    } else {
      setStatus('complete');
    }
  }

  function updateAuxiliary(deltaMs) {
    if (!auxiliary) return;
    auxiliary.elapsed = Math.min(800, auxiliary.elapsed + deltaMs * state.speed);
    state.arms[auxiliary.hand].pose = interpolatePose(auxiliary.from, POSES.shoulder, auxiliary.elapsed / 800);
    if (auxiliary.elapsed >= 800) auxiliary = null;
  }

  function progressStep(deltaMs) {
    const movement = MOVEMENTS[state.current - 1];
    const previous = state.elapsed;
    state.elapsed = Math.min(movement.duration, previous + deltaMs * state.speed);
    // Avoid a floating point remainder at an exact phase boundary.
    if (movement.duration - state.elapsed < 1e-7) state.elapsed = movement.duration;
    for (const hand of selectedHands(state.hand)) {
      state.arms[hand].pose = samplePose(state.current, state.elapsed);
    }
    if (!strikeConsumed && movement.strikeAt !== null &&
      previous < movement.strikeAt && state.elapsed >= movement.strikeAt) {
      strikeConsumed = true;
      state.strikeSerial++;
      emit('strike', {
        id: movement.id, stepSerial, atMs: movement.strikeAt,
        hands: selectedHands(state.hand), sound: state.sound, serial: state.strikeSerial,
      });
    }
    if (state.elapsed === movement.duration) finishStep();
  }

  function tick(deltaMs) {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0 || state.status === 'paused') return;
    let budget = deltaMs;
    while (budget > 1e-7) {
      if (state.status === 'playing') {
        const movement = MOVEMENTS[state.current - 1];
        const untilEnd = (movement.duration - state.elapsed) / state.speed;
        const slice = Math.min(budget, untilEnd);
        budget -= slice;
        updateAuxiliary(slice);
        progressStep(slice);
      } else if (state.status === 'countdown' || state.status === 'personalWait') {
        const slice = Math.min(budget, state.remaining);
        budget -= slice;
        state.remaining -= slice;
        updateAuxiliary(slice);
        if (state.remaining < 1e-7) {
          state.remaining = 0;
          if (state.status === 'countdown') beginStep(state.sequence[0]);
          else finishPersonalWait();
        }
      } else {
        updateAuxiliary(budget);
        break;
      }
    }
  }

  function pause() {
    if (!activeStates.includes(state.status) && !auxiliary) return false;
    if (state.status === 'paused' || state.status === 'ready') return false;
    state.pausedFrom = state.status;
    emit('cancel');
    setStatus('paused');
    return true;
  }

  function resume() {
    if (state.status !== 'paused') return false;
    const previous = state.pausedFrom;
    state.pausedFrom = null;
    setStatus(previous);
    return true;
  }

  function dispatch(command) {
    switch (command.type) {
      case 'mode':
        if (!modes.includes(command.mode) || command.mode === state.mode) return false;
        state.mode = command.mode;
        ready();
        return true;
      case 'hand':
        if (!hands.includes(command.hand) || command.hand === state.hand) return false;
        state.mode = 'step';
        state.hand = command.hand;
        ready();
        return true;
      case 'select': return select(command.id, command.hand);
      case 'start': return start();
      case 'next': return next();
      case 'replay': return replay();
      case 'reset': ready(); return true;
      case 'pause': return pause();
      case 'resume': return resume();
      case 'speed':
        if (![1, 0.5, 0.25].includes(command.speed) || command.speed === state.speed) return false;
        state.speed = command.speed;
        return true;
      case 'sound':
        if (typeof command.sound !== 'boolean' || command.sound === state.sound) return false;
        state.sound = command.sound;
        if (!state.sound) emit('cancel');
        return true;
      case 'captions':
        if (typeof command.captions !== 'boolean' || command.captions === state.captions) return false;
        state.captions = command.captions;
        return true;
      case 'wait':
        if (!['ready', 'complete'].includes(state.status) || ![2, 4, 8].includes(command.seconds)) return false;
        state.waitSeconds = command.seconds;
        return true;
      default: return false;
    }
  }

  return {
    get state() { return state; },
    get active() { return activeStates.includes(state.status) || (state.status !== 'paused' && Boolean(auxiliary)); },
    dispatch,
    tick,
  };
}
