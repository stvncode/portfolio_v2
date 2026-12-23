/** How a room rings: seconds until its echo has died away, and seconds before it starts. */
export interface Echo {
  seconds: number;
  delay: number;
}

/** A stereo impulse response for a ConvolverNode: noise that fades and dulls the way a room's echo does. */
export function impulseResponse(context: BaseAudioContext, { seconds, delay }: Echo): AudioBuffer {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(2, Math.ceil((delay + seconds) * rate), rate);
  const start = Math.round(delay * rate);
  for (let channel = 0; channel < 2; channel += 1) {
    const samples = buffer.getChannelData(channel);
    let smooth = 0;
    for (let index = start; index < samples.length; index += 1) {
      const age = (index - start) / (samples.length - start);
      // Walls take the high notes first, so the filter closes as the echo ages.
      smooth += (0.5 - 0.42 * age) * (Math.random() * 2 - 1 - smooth);
      // -60 dB at the end.
      samples[index] = smooth * 10 ** (-3 * age);
    }
  }
  return buffer;
}
