export function createBellAudio(onStatus = () => {}) {
  let context;
  let active = new Set();
  let initialized = false;

  async function enable() {
    if (initialized && context?.state === 'running') return true;
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) throw Error('Web Audio unavailable');
      context ||= new Context();
      if (context.state !== 'running') await context.resume();
      initialized = context.state === 'running';
      onStatus(initialized ? 'ready' : 'blocked');
      return initialized;
    } catch {
      onStatus('blocked');
      return false;
    }
  }

  function strike(hands) {
    if (!initialized || context?.state !== 'running') {
      onStatus('blocked');
      return 0;
    }
    const now = context.currentTime;
    for (const hand of hands) {
      const frequency = hand === 'L' ? 784 : 659;
      const envelope = context.createGain();
      const partials = [[1, 1], [3, 0.35], [4.2, 0.15], [5.4, 0.08]];
      const nodes = [];
      const voice = { envelope, nodes };
      active.add(voice);
      envelope.connect(context.destination);
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(0.22 / Math.sqrt(hands.length), now + 0.01);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
      for (const [ratio, volume] of partials) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = frequency * ratio;
        gain.gain.value = volume;
        oscillator.connect(gain);
        gain.connect(envelope);
        nodes.push({ oscillator, gain });
        oscillator.start(now);
        oscillator.stop(now + 2.3);
      }
      nodes.at(-1).oscillator.onended = () => {
        for (const { oscillator, gain } of nodes) {
          oscillator.disconnect(); gain.disconnect();
        }
        envelope.disconnect();
        active.delete(voice);
      };
    }
    return hands.length;
  }

  function cancel() {
    if (!context) return;
    const now = context.currentTime;
    for (const voice of [...active]) {
      const gain = voice.envelope.gain;
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
      else {
        const previous = gain.value;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(previous, now);
      }
      gain.setTargetAtTime(0.0001, now, 0.012);
      for (const node of voice.nodes) {
        try { node.oscillator.stop(now + 0.06); } catch {}
      }
      active.delete(voice);
    }
  }

  return { enable, strike, cancel };
}
