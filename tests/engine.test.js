import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVEMENTS, POSES, TOTAL_DURATION, samplePose, selectedHands } from '../src/motion.js';
import { createEngine } from '../src/engine.js';

function setup() {
  const events = [];
  const e = createEngine({ onEvent: event => events.push(event) });
  return {
    e, events,
    steps: () => events.filter(event => event.type === 'step').map(event => event.id),
    strikes: () => events.filter(event => event.type === 'strike'),
    select: (id, hand) => e.dispatch({ type: 'select', id, hand }),
    run: () => e.tick(7000),
    command: (type, props = {}) => e.dispatch({ type, ...props }),
  };
}

test('phase 1: original catalog, boundaries, and start/end poses', () => {
  assert.equal(TOTAL_DURATION, 6290);
  assert.deepEqual(MOVEMENTS.map(m => m.id), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(MOVEMENTS.map(m => m.name), [
    '잡기', '들기', '어깨에 기대기', '앞으로 나란히', '손목 스냅', '머리까지 올리기', '어깨로 끌어당기기',
  ]);
  assert.deepEqual(MOVEMENTS.map(m => m.duration), [900, 1000, 900, 800, 390, 900, 1400]);
  assert.deepEqual(MOVEMENTS.map(m => m.strikeAt), [null, null, null, null, 140, null, null]);
  assert.deepEqual(samplePose(3, 0), POSES.chest);
  assert.deepEqual(samplePose(7, 0), POSES.head);
  for (const movement of MOVEMENTS) {
    assert.deepEqual(samplePose(movement.id, 0), POSES[movement.startPose]);
    assert.deepEqual(samplePose(movement.id, movement.duration), POSES[movement.endPose]);
    assert.deepEqual(samplePose(movement.id, movement.duration + 10), POSES[movement.endPose]);
    assert.equal(movement.startBell, movement.id === 1 ? 'table' : 'held');
    assert.equal(movement.endBell, 'held');
  }
  assert.equal(samplePose(5, 0).wx, -4);
  assert.equal(samplePose(5, 140).wx, 52);
  assert.deepEqual(samplePose(5, 200), POSES.snap);
  assert.deepEqual(samplePose(7, 700), POSES.e2);
});

test('T01 complete demo honors all exact boundaries and ends at shoulder', () => {
  const s = setup();
  assert.equal(s.e.state.mode, 'step');
  assert.equal(s.e.state.status, 'ready');
  assert.equal(s.e.state.arms.L.held, false);
  assert.equal(s.e.state.arms.R.held, false);
  s.command('mode', { mode: 'demo' });
  s.command('start');
  const checkpoints = [[0, 1], [900, 2], [1900, 3], [2800, 4], [3600, 5], [3990, 6], [4890, 7]];
  let prior = 0;
  for (const [time, current] of checkpoints) {
    s.e.tick(time - prior);
    assert.equal(s.e.state.current, current);
    assert.equal(s.e.state.elapsed, 0);
    prior = time;
  }
  s.e.tick(1399);
  assert.equal(s.e.state.status, 'playing');
  s.e.tick(1);
  assert.equal(s.e.state.status, 'complete');
  assert.equal(s.e.state.current, 7);
  assert.deepEqual(s.steps(), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(s.strikes().length, 1);
  assert.deepEqual(s.e.state.arms.L, { pose: POSES.shoulder, held: true });
  assert.deepEqual(s.e.state.arms.R, { pose: POSES.shoulder, held: true });
});

test('T02 prepare-to-7 has a fixed destination and actual current steps', () => {
  const s = setup();
  s.select(7);
  assert.equal(s.e.state.current, 1);
  assert.equal(s.e.state.target, 7);
  assert.equal(s.select(7), false);
  s.e.tick(900);
  assert.equal(s.e.state.current, 2);
  assert.equal(s.e.state.target, 7);
  s.e.tick(1000);
  assert.equal(s.e.state.current, 3);
  s.e.tick(4390);
  assert.deepEqual(s.steps(), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(s.strikes().length, 1);
  assert.equal(s.e.state.status, 'complete');
});

test('T03 replay 7 alone restores head silently', () => {
  const s = setup();
  s.select(7);
  s.run();
  s.events.length = 0;
  s.command('replay');
  assert.equal(s.e.state.current, 7);
  assert.deepEqual(s.e.state.arms.L, { pose: POSES.head, held: true });
  assert.deepEqual(s.e.state.arms.R, { pose: POSES.head, held: true });
  s.e.tick(1400);
  assert.equal(s.e.state.status, 'complete');
  assert.deepEqual(s.steps(), [7]);
  assert.equal(s.strikes().length, 0);
});

test('T04 3/7 share an endpoint but restore different starting positions', () => {
  const s = setup();
  s.select(3);
  s.run();
  s.select(7);
  assert.deepEqual(s.e.state.arms.L.pose, POSES.head);
  s.e.tick(1400);
  assert.deepEqual(s.e.state.arms.L.pose, POSES.shoulder);
  s.select(3);
  assert.deepEqual(s.e.state.arms.L.pose, POSES.chest);
  s.e.tick(900);
  assert.deepEqual(s.e.state.arms.L.pose, POSES.shoulder);
  assert.equal(s.strikes().length, 0);
});

test('T05 4 next → 5 → replay returns to forward and ignores next while playing', () => {
  const s = setup();
  s.select(4);
  s.run();
  s.command('next');
  assert.deepEqual(s.e.state.arms.L.pose, POSES.forward);
  for (let i = 0; i < 4; i++) assert.equal(s.command('next'), false);
  s.e.tick(139);
  assert.equal(s.strikes().length, 0);
  s.e.tick(1);
  assert.equal(s.strikes().length, 1);
  s.e.tick(250);
  assert.equal(s.e.state.status, 'teacherWait');
  s.command('replay');
  assert.deepEqual(s.e.state.arms.L.pose, POSES.forward);
  assert.equal(s.command('replay'), false);
  s.e.tick(390);
  assert.equal(s.strikes().length, 2);
  assert.equal(s.e.state.current, 5);
  assert.equal(s.e.state.status, 'teacherWait');
});

for (const speed of [1, 0.5, 0.25]) {
  for (const hand of ['L', 'R', 'both']) {
    test(`T06 ${hand}, ${speed}× counts one strike and selected voices only`, () => {
      const s = setup();
      s.select(4, hand);
      s.run();
      s.command('speed', { speed });
      s.select(5, hand);
      s.e.tick(140 / speed - 1);
      assert.equal(s.strikes().length, 0);
      s.e.tick(1);
      assert.equal(s.strikes().length, 1);
      assert.deepEqual(s.strikes()[0].hands, selectedHands(hand));
      assert.equal(s.strikes()[0].sound, true);
      assert.equal(s.e.state.strikeSerial, 1);
      s.e.tick(250 / speed + 100);
      assert.equal(s.strikes().length, 1);
      assert.equal(s.e.state.status, 'teacherWait');
    });
  }
}

test('T07 pause just before and after strike produces no extra sound', () => {
  const s = setup();
  s.select(4);
  s.run();
  s.select(5);
  s.e.tick(139);
  const pose = { ...s.e.state.arms.R.pose };
  s.command('pause');
  assert.equal(s.e.state.status, 'paused');
  s.e.tick(9999);
  assert.deepEqual(s.e.state.arms.R.pose, pose);
  s.command('resume');
  s.e.tick(1);
  assert.deepEqual(s.e.state.arms.R.pose, POSES.snap);
  assert.equal(s.strikes().length, 1);
  s.command('pause');
  s.command('resume');
  s.e.tick(250);
  assert.equal(s.strikes().length, 1);
  assert.equal(s.e.state.status, 'teacherWait');
});

test('T08 one hand to both is atomic; opposite held hand silently parks at shoulder', () => {
  const s = setup();
  s.select(1, 'L');
  s.e.tick(900);
  assert.equal(s.e.state.arms.L.held, true);
  assert.equal(s.e.state.arms.R.held, false);
  s.events.length = 0;
  s.select(7, 'both');
  assert.equal(s.e.state.current, 1);
  assert.equal(s.e.state.arms.L.held, false);
  assert.equal(s.e.state.arms.R.held, false);
  s.e.tick(6290);
  assert.deepEqual(s.steps(), [1, 2, 3, 4, 5, 6, 7]);
  s.select(6, 'both');
  s.e.tick(900);
  s.events.length = 0;
  s.select(5, 'L');
  assert.deepEqual(s.e.state.arms.R.pose, POSES.head);
  s.e.tick(390);
  assert.equal(s.strikes().length, 1);
  assert.deepEqual(s.strikes()[0].hands, ['L']);
  assert.equal(s.e.state.status, 'teacherWait');
  s.e.tick(410);
  assert.deepEqual(s.e.state.arms.R.pose, POSES.shoulder);
  assert.deepEqual(s.e.state.arms.L.pose, POSES.snap);
  assert.deepEqual(s.steps(), [5]);
});

test('T09 reset cancels an interrupted selection and mode change clears countdown', () => {
  const s = setup();
  s.select(7);
  s.e.tick(3680);
  s.select(5, 'L');
  s.command('reset');
  s.events.length = 0;
  s.e.tick(50000);
  assert.deepEqual(s.e.state.sequence, []);
  assert.equal(s.e.state.current, 0);
  assert.equal(s.e.state.status, 'ready');
  assert.equal(s.e.state.hand, 'L');
  assert.equal(s.e.state.target, 0);
  assert.equal(s.e.state.arms.L.held, false);
  assert.equal(s.e.state.arms.R.held, false);
  assert.equal(s.events.length, 0);
  s.command('mode', { mode: 'solo' });
  s.command('start');
  s.e.tick(3900);
  assert.equal(s.e.state.status, 'personalWait');
  s.command('mode', { mode: 'demo' });
  s.events.length = 0;
  s.e.tick(50000);
  assert.equal(s.e.state.status, 'ready');
  assert.equal(s.events.length, 0);
});

test('T10 personal sequence completes at 43580ms including seven wait intervals', () => {
  const s = setup();
  s.command('mode', { mode: 'solo' });
  s.command('speed', { speed: 0.5 });
  s.command('start');
  assert.equal(s.e.state.status, 'countdown');
  assert.equal(s.e.state.remaining, 3000);
  s.e.tick(43579);
  assert.equal(s.e.state.current, 7);
  assert.equal(s.e.state.status, 'personalWait');
  assert.equal(s.e.state.remaining, 1);
  s.e.tick(1);
  assert.equal(s.e.state.status, 'complete');
  assert.deepEqual(s.steps(), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(s.events.filter(e => e.type === 'phase' && e.status === 'personalWait').length, 7);
});

test('T11 pause a personal wait, tick while hidden, and resume remaining wait', () => {
  const s = setup();
  s.command('mode', { mode: 'solo' });
  s.command('start');
  s.e.tick(4900);
  assert.equal(s.e.state.status, 'personalWait');
  assert.equal(s.e.state.remaining, 3000);
  s.command('pause');
  s.e.tick(10000);
  assert.equal(s.e.state.remaining, 3000);
  assert.equal(s.e.state.current, 1);
  assert.equal(s.e.state.status, 'paused');
  s.command('resume');
  s.e.tick(3000);
  assert.equal(s.e.state.current, 2);
  assert.equal(s.e.state.status, 'playing');
  assert.equal(s.e.state.elapsed, 0);
});

test('T12 mute keeps a visual strike and does not replay past sound on toggle', () => {
  const s = setup();
  s.select(4);
  s.run();
  s.command('sound', { sound: false });
  s.select(5);
  s.e.tick(140);
  assert.equal(s.e.state.strikeSerial, 1);
  assert.equal(s.strikes()[0].sound, false);
  s.command('sound', { sound: true });
  s.e.tick(250);
  assert.equal(s.strikes().length, 1);
  s.command('replay');
  s.e.tick(390);
  assert.equal(s.strikes().length, 2);
  assert.equal(s.strikes()[1].sound, true);
});

test('changing speed only affects subsequent motion; a large tick crosses strike once', () => {
  const s = setup();
  s.command('mode', { mode: 'demo' });
  s.command('start');
  s.e.tick(3600);
  assert.equal(s.e.state.current, 5);
  s.e.tick(100);
  s.command('speed', { speed: 0.5 });
  s.e.tick(79);
  assert.equal(s.strikes().length, 0);
  s.e.tick(1);
  assert.equal(s.strikes().length, 1);
  assert.equal(s.e.state.elapsed, 140);
  s.e.tick(1000);
  assert.equal(s.e.state.current, 6);
  assert.equal(s.strikes().length, 1);
  const large = setup();
  large.command('mode', { mode: 'demo' });
  large.command('start');
  large.e.tick(4000);
  assert.equal(large.e.state.current, 6);
  assert.equal(large.strikes().length, 1);
});

test('direct hand selection reset differs from atomic keyboard step', () => {
  const s = setup();
  s.select(3, 'both');
  s.run();
  assert.equal(s.command('hand', { hand: 'both' }), false);
  assert.equal(s.e.state.current, 3);
  s.command('hand', { hand: 'L' });
  assert.equal(s.e.state.current, 0);
  assert.equal(s.e.state.arms.R.held, false);
  s.select(3, 'L');
  s.run();
  s.select(2, 'L');
  assert.equal(s.e.state.current, 2);
  assert.deepEqual(s.e.state.arms.L.pose, POSES.grab);
  assert.equal(s.e.state.arms.R.held, false);
});

test('grab attaches only at the final frame and restoring grab is silent', () => {
  const s = setup();
  s.command('next');
  s.e.tick(899);
  assert.equal(s.e.state.arms.L.held, false);
  s.e.tick(1);
  assert.equal(s.e.state.arms.L.held, true);
  s.command('replay');
  assert.equal(s.e.state.arms.L.held, false);
  s.e.tick(900);
  assert.equal(s.e.state.arms.L.held, true);
  assert.equal(s.strikes().length, 0);
});

test('a numbered selection from solo cancels automatic continuation', () => {
  const s = setup();
  s.command('mode', { mode: 'solo' });
  s.command('start');
  s.e.tick(3900);
  assert.equal(s.e.state.status, 'personalWait');
  s.select(3);
  s.e.tick(900);
  assert.equal(s.e.state.mode, 'step');
  assert.equal(s.e.state.current, 3);
  assert.equal(s.e.state.status, 'teacherWait');
  s.e.tick(20000);
  assert.equal(s.e.state.current, 3);
});
