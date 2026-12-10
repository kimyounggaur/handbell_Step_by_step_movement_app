// Local joint angles (degrees) from reference/original.html.
// Left/right mirroring and axis order are applied by the renderer.
const poses = {
  stand: { sx: 0, out: 8, sy: 0, e: -8, wx: 0, wy: 0 },
  grab: { sx: -34, out: 6, sy: 0, e: -12, wx: 46, wy: 0 },
  chest: { sx: -14, out: 12, sy: 0, e: -100, wx: 24, wy: 0 },
  shoulder: { sx: -25, out: 14, sy: -8, e: -140, wx: 55, wy: 0, wz: 12 },
  forward: { sx: -82, out: 4, sy: 0, e: -4, wx: -4, wy: 0 },
  snap: { sx: -82, out: 4, sy: 0, e: -4, wx: 52, wy: 0 },
  head: { sx: -135, out: 6, sy: 0, e: -8, wx: 70, wy: 0 },
  e1: { sx: -120, out: 12, sy: 0, e: -8, wx: 62, wy: 0 },
  e2: { sx: -92, out: 18, sy: 4, e: -22, wx: 56, wy: 0 },
  e3: { sx: -58, out: 23, sy: 8, e: -78, wx: 46, wy: 0 },
};
export const POSES = Object.freeze(Object.fromEntries(
  Object.entries(poses).map(([name, pose]) => [name, Object.freeze({ wz: 0, ...pose })]),
));

const definitions = [
  {
    id: 1, name: '잡기', cue: '손등을 앞으로, 손잡이를 잡아요.',
    observation: '손잡이와 손바닥의 접점을 확인해요.',
    startPose: 'stand', endPose: 'grab', startBell: 'table', endBell: 'held',
    segments: [{ to: 'grab', duration: 900 }], focus: 'hand',
  },
  {
    id: 2, name: '들기', cue: '소리 없이 가슴 앞으로 들어요.',
    observation: '벨을 세운 채 가슴 앞으로 들어요.',
    startPose: 'grab', endPose: 'chest',
    segments: [{ to: 'chest', duration: 1000 }], focus: 'bell',
  },
  {
    id: 3, name: '어깨에 기대기', cue: '가슴 앞에서 어깨로 기대요.',
    observation: '가슴 앞에서 출발해 어깨에 도착하는 동작이에요.',
    startPose: 'chest', endPose: 'shoulder',
    segments: [{ to: 'shoulder', duration: 900 }], focus: 'shoulder',
  },
  {
    id: 4, name: '앞으로 나란히', cue: '벨을 세우고 앞으로 나란히.',
    observation: '벨을 세우고 팔을 앞으로 뻗은 자세를 확인해요.',
    startPose: 'shoulder', endPose: 'forward',
    segments: [{ to: 'forward', duration: 800 }], focus: 'arm',
  },
  {
    id: 5, name: '손목 스냅', cue: '손목으로 한 번, 딩.',
    observation: '손목을 앞으로 짧게 꺾고 한 번 울려요.',
    startPose: 'forward', endPose: 'snap',
    segments: [{ to: 'snap', duration: 140 }, { to: 'snap', duration: 250 }],
    strikeAt: 140, focus: 'wrist',
  },
  {
    id: 6, name: '머리까지 올리기', cue: '울림을 들으며 머리까지 올려요.',
    observation: '새로 울리지 않고 머리 높이까지 이어 올려요.',
    startPose: 'snap', endPose: 'head',
    segments: [{ to: 'head', duration: 900 }], focus: 'head',
  },
  {
    id: 7, name: '어깨로 끌어당기기', cue: '앞으로 둥글게, 어깨로 돌아와요.',
    observation: '머리 높이에서 출발한 벨의 앞쪽 반타원 경로를 확인해요.',
    startPose: 'head', endPose: 'shoulder',
    segments: [{ to: 'shoulder', duration: 1400, via: ['e1', 'e2', 'e3'] }],
    focus: 'path', pathAnchor: 'bellMouthCenter',
  },
];

export const MOVEMENTS = Object.freeze(definitions.map((movement) => {
  const duration = movement.segments.reduce((sum, segment) => sum + segment.duration, 0);
  const strikeAt = movement.strikeAt ?? null;
  const events = [
    ...(movement.id === 1 ? [{ type: 'attach', atMs: duration }] : []),
    ...(strikeAt === null ? [] : [{ type: 'strike', atMs: strikeAt }]),
  ].map(Object.freeze);
  return Object.freeze({
    startBell: 'held', endBell: 'held', ...movement,
    duration, strikeAt, events: Object.freeze(events),
    segments: Object.freeze(movement.segments.map(segment => Object.freeze({
      ...segment, ...(segment.via ? { via: Object.freeze(segment.via) } : {}),
    }))),
    keyFrames: Object.freeze(strikeAt !== null
      ? [0, strikeAt, duration] : [0, duration / 2, duration]),
  });
}));

export const TOTAL_DURATION = MOVEMENTS.reduce((sum, movement) => sum + movement.duration, 0);

const clamp01 = value => Math.min(1, Math.max(0, value));
const ease = value => value < 0.5 ? 2 * value * value : 1 - (-2 * value + 2) ** 2 / 2;

export function interpolatePose(from, to, progress, fast = false) {
  const u = clamp01(progress);
  const t = fast ? 1 - (1 - u) ** 3 : ease(u);
  return Object.fromEntries(Object.keys(to).map(key => [
    key, from[key] + (to[key] - from[key]) * t,
  ]));
}

// Catmull-Rom spline in joint space, corresponding to the reference animation.
function curve(p0, p1, p2, p3, t) {
  return 0.5 * (2 * p1 + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

function samplePath(points, progress) {
  if (progress <= 0) return { ...points[0] };
  if (progress >= 1) return { ...points.at(-1) };
  const index = ease(progress) * (points.length - 1);
  const before = Math.floor(index);
  const fraction = index - before;
  const poseAt = i => points[Math.max(0, Math.min(points.length - 1, i))];
  return Object.fromEntries(Object.keys(points[0]).map(key => [
    key, curve(poseAt(before - 1)[key], poseAt(before)[key],
      poseAt(before + 1)[key], poseAt(before + 2)[key], fraction),
  ]));
}

/** Sample a standard lesson step's joint pose at logical milliseconds. */
export function samplePose(id, elapsedMs) {
  const movement = MOVEMENTS[id - 1];
  if (!movement) throw new RangeError('Unknown handbell movement');
  let elapsed = Math.max(0, elapsedMs);
  let from = POSES[movement.startPose];
  for (const segment of movement.segments) {
    const to = POSES[segment.to];
    if (elapsed <= segment.duration) {
      const progress = elapsed / segment.duration;
      return segment.via
        ? samplePath([from, ...segment.via.map(name => POSES[name]), to], progress)
        : interpolatePose(from, to, progress, segment.duration < 200);
    }
    elapsed -= segment.duration;
    from = to;
  }
  return { ...POSES[movement.endPose] };
}

export function selectedHands(hand) {
  return hand === 'both' ? ['L', 'R'] : [hand];
}
