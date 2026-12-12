export function melody(ctx: AudioContext, notes: number[]) {
  const start = ctx.currentTime + 0.01;
  notes.forEach((hz, i) => {
    const at = start + i * 0.14,
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.072, at + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.23);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.24);
  });
}
