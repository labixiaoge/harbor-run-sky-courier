// All sound is synthesized with WebAudio: an engine drone that follows the
// throttle, wind noise that follows the speed, and short chimes for rings,
// touchdown and crashes. No audio files, no network.
export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext ?? window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    // Engine: a sawtooth plus a sub-octave sine, through a lowpass.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.connect(master);
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(filter);
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 70;
    engineOsc.connect(engineGain);
    engineOsc.start();
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'sine';
    engineOsc2.frequency.value = 35;
    engineOsc2.connect(engineGain);
    engineOsc2.start();
    // Wind: looped noise through a bandpass that opens with speed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    noise.connect(band);
    band.connect(windGain);
    windGain.connect(master);
    noise.start();
    return true;
  }

  function blip(freq, at, dur, type, vol) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime + at);
    g.gain.linearRampToValueAtTime(vol, ctx.currentTime + at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(ctx.currentTime + at);
    osc.stop(ctx.currentTime + at + dur + 0.05);
  }

  return {
    /** Call from any user gesture; safe to call repeatedly. */
    unlock() {
      ensure();
    },
    /** Continuous engine and wind, from the live flight state. */
    update(state) {
      if (!ensure()) return;
      const t = ctx.currentTime;
      const throttle = state.screen === 'play' ? state.throttle : 0;
      const speed = state.speed;
      engineOsc.frequency.setTargetAtTime(58 + throttle * 95 + speed * 0.7, t, 0.08);
      engineOsc2.frequency.setTargetAtTime(29 + throttle * 47 + speed * 0.35, t, 0.08);
      engineGain.gain.setTargetAtTime(state.screen === 'play' ? 0.05 + throttle * 0.1 : 0, t, 0.1);
      windGain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, speed - 20) * 0.0022), t, 0.15);
    },
    ring() {
      if (!ensure()) return;
      blip(660, 0, 0.35, 'sine', 0.25);
      blip(880, 0.09, 0.4, 'sine', 0.25);
      blip(1320, 0.18, 0.5, 'sine', 0.18);
    },
    touchdown() {
      if (!ensure()) return;
      blip(180, 0, 0.25, 'sine', 0.3);
      blip(90, 0.02, 0.35, 'triangle', 0.3);
    },
    crash() {
      if (!ensure()) return;
      blip(220, 0, 0.5, 'sawtooth', 0.22);
      blip(110, 0.08, 0.7, 'sawtooth', 0.22);
      blip(55, 0.16, 0.9, 'triangle', 0.25);
    },
    win() {
      if (!ensure()) return;
      [523, 659, 784, 1047].forEach((f, i) => blip(f, i * 0.12, 0.5, 'sine', 0.22));
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
  };
}
