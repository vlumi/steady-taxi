/** A few synthesised sounds; nothing is loaded. */
export type Sounds = { tick(): void; chime(): void; coin(): void; close(): void };

export function createSounds(): Sounds {
  const audio = new AudioContext();

  const tone = (frequency: number, startIn: number, length: number, volume: number) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    const start = audio.currentTime + startIn;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + length);
  };

  return {
    tick: () => tone(1100, 0, 0.03, 0.05),
    chime: () => {
      tone(660, 0, 0.35, 0.08);
      tone(880, 0.18, 0.45, 0.08);
    },
    coin: () => {
      tone(988, 0, 0.12, 0.08);
      tone(1319, 0.1, 0.5, 0.08);
    },
    close: () => void audio.close(),
  };
}
