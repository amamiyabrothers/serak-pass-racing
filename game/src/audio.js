// Tiny WebAudio synth: everything the game sounds like is made here, no
// audio files. Engine hum pitched by speed, skid hiss, countdown beeps,
// a checkpoint chime and a finish fanfare. It starts on the first user
// gesture and never throws when audio is unavailable.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let skidSrc = null;
  let skidGain = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function tone(freq, dur, type, vol, when = 0) {
    const ac = ensure();
    if (!ac) return;
    try {
      const osc = ac.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0, ac.currentTime + when);
      gain.gain.linearRampToValueAtTime(vol, ac.currentTime + when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + when + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(ac.currentTime + when);
      osc.stop(ac.currentTime + when + dur + 0.05);
    } catch {
      // Sound is garnish; a failure here never stops the race.
    }
  }

  return {
    unlock() {
      const ac = ensure();
      if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    },
    engine(speed01, drifting) {
      const ac = ensure();
      if (!ac || !engineOsc || muted) return;
      try {
        engineOsc.frequency.setTargetAtTime(55 + speed01 * 165 + (drifting ? 18 : 0), ac.currentTime, 0.08);
        engineGain.gain.setTargetAtTime(muted ? 0 : 0.028 + speed01 * 0.035, ac.currentTime, 0.1);
      } catch {
        // Ignore.
      }
    },
    skid(on) {
      const ac = ensure();
      if (!ac) return;
      try {
        if (on && !skidSrc) {
          const len = ac.sampleRate * 0.5;
          const buffer = ac.createBuffer(1, len, ac.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
          skidSrc = ac.createBufferSource();
          skidSrc.buffer = buffer;
          skidSrc.loop = true;
          const filter = ac.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 900;
          skidGain = ac.createGain();
          skidGain.gain.value = 0.05;
          skidSrc.connect(filter);
          filter.connect(skidGain);
          skidGain.connect(ac.destination);
          skidSrc.start();
        } else if (!on && skidSrc) {
          skidSrc.stop();
          skidSrc = null;
          skidGain = null;
        }
      } catch {
        skidSrc = null;
      }
    },
    beep(final) {
      tone(final ? 880 : 440, final ? 0.5 : 0.18, 'sine', 0.12);
    },
    chime() {
      tone(660, 0.12, 'sine', 0.09);
      tone(990, 0.2, 'sine', 0.09, 0.09);
    },
    scrape() {
      tone(180, 0.12, 'square', 0.05);
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.12, i * 0.13));
    },
    setMuted(value) {
      muted = value;
      if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
  };
}
