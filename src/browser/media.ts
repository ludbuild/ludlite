/** A regular sprite sheet. Animation is a function of simulation ticks, never a second clock. */
export function sprites(image: HTMLImageElement | HTMLCanvasElement, width: number, height: number) {
  const w = image instanceof HTMLImageElement ? image.naturalWidth : image.width;
  const h = image instanceof HTMLImageElement ? image.naturalHeight : image.height;
  if (!w || !h || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width <= 0 || height <= 0 || w % width !== 0 || h % height !== 0)
    throw new Error("Decode the image first and use whole sprite cells");
  const columns = w / width, total = columns * (h / height);
  return {
    clip(first: number, count: number, ticksPerFrame: number, loop = true) {
      if (![first, count, ticksPerFrame].every(Number.isSafeInteger) ||
          first < 0 || count <= 0 || first + count > total || ticksPerFrame <= 0)
        throw new Error("Invalid sprite range or frame duration");
      return (ctx: CanvasRenderingContext2D, ageTicks: number, x: number, y: number) => {
        const elapsed = Math.floor(Math.max(0, ageTicks) / ticksPerFrame);
        const frame = first + (loop ? elapsed % count : Math.min(elapsed, count - 1));
        ctx.drawImage(image, frame % columns * width, Math.floor(frame / columns) * height,
          width, height, x, y, width, height);
        return frame;
      };
    },
  };
}

/** Pool of short sounds. The caller owns the unlocked audio context and decoded buffers. */
export function effects(context: AudioContext, signal: AbortSignal, voices = 8) {
  if (!Number.isSafeInteger(voices) || voices <= 0) throw new Error("Expected a positive voice limit");
  const active = new Set<AudioBufferSourceNode>();
  function stop() {
    for (const source of active) {
      source.stop();
      source.disconnect();
    }
    active.clear();
  }
  signal.addEventListener("abort", stop, { once: true });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); }, { signal });
  return {
    stop,
    play(buffer: AudioBuffer) {
      if (signal.aborted || document.hidden || context.state !== "running" || active.size >= voices) return false;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => { source.disconnect(); active.delete(source); };
      source.start();
      active.add(source);
      return true;
    },
  };
}
