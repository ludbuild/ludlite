/** CSS controls layout. Game geometry and input always use logical coordinates. */
export function surface(canvas: HTMLCanvasElement, width: number, height: number, alpha = false) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0)
    throw new Error("Invalid logical size");
  const ctx = canvas.getContext("2d", { alpha });
  if (!ctx) throw new Error("2D canvas unavailable");
  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx!.setTransform(w / width, 0, 0, h / height, 0, 0);
  }
  resize();
  return {
    canvas, ctx, width, height, resize,
    point(event: Pick<PointerEvent, "clientX" | "clientY">) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const x = (event.clientX - rect.left) * width / rect.width;
      const y = (event.clientY - rect.top) * height / rect.height;
      return x >= 0 && x < width && y >= 0 && y < height ? { x, y } : null;
    },
  };
}

/** Paint expensive static geometry once. Rebuild explicitly if artwork or scale changes. */
export function layer(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Cannot create cached layer");
  paint(ctx);
  return canvas;
}
