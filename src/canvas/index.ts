// Adapted from LudBuild's web-core/lud-canvas.ts. This file can be copied into a generated template.
type Context = CanvasRenderingContext2D;
type Color = string | number;
type Paint = Color | { color: Color; alpha?: number; width?: number };
const css = (value: Color) => typeof value === "string" ? value : "#" + value.toString(16).padStart(6, "0");

class Point {
  constructor(public x = 0, public y = 0) {}
  set(x: number, y = x) { this.x = x; this.y = y; }
}

type Tap = { stopPropagation(): void; getLocalPosition(node: Container): Point };

export class Container {
  position = new Point();
  scale = new Point(1, 1);
  rotation = 0;
  alpha = 1;
  visible = true;
  eventMode = "auto";
  cursor = "";
  parent: Container | undefined;
  destroyed = false;
  private children: Container[] = [];
  private dispose: Array<() => void> = [];
  private tap?: (event: Tap) => void;

  addChild<T extends Container>(child: T, ...rest: Container[]) {
    for (const node of [child, ...rest]) {
      if (this.destroyed || node.destroyed) throw new Error("Cannot attach a destroyed node");
      for (let p: Container | undefined = this; p; p = p.parent)
        if (p === node) throw new Error("A display node cannot contain itself");
      node.detach();
      this.children.push(node);
      node.parent = this;
    }
    return child;
  }

  private detach() {
    if (!this.parent) return;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = undefined;
  }
  removeChildren() {
    for (const child of this.children) child.parent = undefined;
    return this.children.splice(0);
  }
  once(_name: "destroyed", fn: () => void) { this.dispose.push(fn); }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.detach();
    this.visible = false;
    for (const fn of this.dispose.splice(0)) fn();
    for (const child of this.removeChildren()) child.destroy();
  }
  on(_name: "pointerdown", fn: (event: Tap) => void) { this.tap = fn; }

  private local(x: number, y: number) {
    const dx = x - this.position.x, dy = y - this.position.y;
    const c = Math.cos(this.rotation), s = Math.sin(this.rotation);
    return new Point((c * dx + s * dy) / this.scale.x, (c * dy - s * dx) / this.scale.y);
  }
  private fromStage(x: number, y: number): Point {
    const parent = this.parent?.fromStage(x, y);
    return this.local(parent?.x ?? x, parent?.y ?? y);
  }

  // Search front to back. Buttons own the hit shape of their child panel.
  hit(ctx: Context, x: number, y: number, owner?: Container, stageX = x, stageY = y): (() => void) | undefined {
    if (!this.visible || this.alpha <= 0 || !this.scale.x || !this.scale.y || this.eventMode === "none") return;
    const point = this.local(x, y);
    const target = this.tap ? this : owner;
    for (let i = this.children.length - 1; i >= 0; i--) {
      const hit = this.children[i]!.hit(ctx, point.x, point.y, target, stageX, stageY);
      if (hit) return hit;
    }
    if (target && this.contains(ctx, point)) {
      return () => target.tap?.({ getLocalPosition: node => node.fromStage(stageX, stageY), stopPropagation() {} });
    }
  }

  protected contains(_ctx: Context, _p: Point) { return false; }
  protected draw(_ctx: Context) {}
  render(ctx: Context) {
    if (!this.visible || this.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= this.alpha;
    ctx.translate(this.position.x, this.position.y);
    if (this.rotation) ctx.rotate(this.rotation);
    ctx.scale(this.scale.x, this.scale.y);
    this.draw(ctx);
    for (const child of this.children) child.render(ctx);
    ctx.restore();
  }
}

export class Graphics extends Container {
  private shapes: { path: Path2D; paint: Paint; line: boolean }[] = [];
  private path = new Path2D();
  private painted = false;

  clear() {
    this.shapes.length = 0;
    this.painted = true;
    return this;
  }

  private next() {
    if (this.painted) this.path = new Path2D();
    this.painted = false;
    return this.path;
  }

  rect(x: number, y: number, w: number, h: number) { this.next().rect(x, y, w, h); return this; }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    this.next().roundRect(x, y, w, h, r); return this;
  }
  circle(x: number, y: number, r: number) { return this.ellipse(x, y, r, r); }
  ellipse(x: number, y: number, rx: number, ry: number) {
    const path = this.next();
    path.moveTo(x + rx, y);
    path.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
    return this;
  }
  moveTo(x: number, y: number) { this.next().moveTo(x, y); return this; }
  lineTo(x: number, y: number) { this.next().lineTo(x, y); return this; }
  poly(points: number[]) {
    if (points.length < 6 || points.length % 2) throw new Error("Use 3 or more x/y pairs");
    this.moveTo(points[0]!, points[1]!);
    for (let i = 2; i < points.length; i += 2) this.lineTo(points[i]!, points[i + 1]!);
    this.path.closePath();
    return this;
  }

  private paint(paint: Paint, line: boolean) {
    this.shapes.push({ path: this.path, paint, line });
    this.painted = true;
    return this;
  }
  fill(style: Paint) { return this.paint(style, false); }
  stroke(style: Paint) { return this.paint(style, true); }

  protected override contains(ctx: Context, p: Point) {
    return this.shapes.some(({ path, line }) => !line && ctx.isPointInPath(path, p.x, p.y));
  }
  protected override draw(ctx: Context) {
    const alpha = ctx.globalAlpha;
    for (const { path, paint, line } of this.shapes) {
      const style = typeof paint === "object" ? paint : { color: paint };
      ctx.globalAlpha = alpha * (style.alpha ?? 1);
      if (line) {
        ctx.strokeStyle = css(style.color);
        ctx.lineWidth = style.width ?? 1;
        ctx.stroke(path);
      } else {
        ctx.fillStyle = css(style.color);
        ctx.fill(path);
      }
    }
    ctx.globalAlpha = alpha;
  }
}

type TypeStyle = {
  wordWrap?: boolean; wordWrapWidth?: number;
  fontSize: number; fontFamily?: string; fontWeight?: string; lineHeight?: number;
  fill?: Color; align?: string; stroke?: { color: Color; width: number };
};

function wrap(ctx: Context, text: string, width: number): string[] {
  if (ctx.measureText(text).width <= width) return [text];
  const lines: string[] = [];
  let line = "";
  for (const word of text.match(/\s+|[a-zA-Z0-9_-]+|./gu) ?? []) {
    if (line && ctx.measureText(line + word).width > width) {
      lines.push(line.trimEnd());
      line = "";
    }
    line += line ? word : word.trimStart();
  }
  lines.push(line);
  return lines;
}

export class Text extends Container {
  anchor = new Point();
  text: string;
  style: TypeStyle;
  private lastFont = "";
  private lastWidth: number | false | undefined;
  private lastText = "";
  private lines: string[] = [];
  constructor(options: { text: string; style: TypeStyle }) {
    super();
    this.text = options.text;
    this.style = options.style;
  }
  protected override draw(ctx: Context) {
    if (!this.text) return;
    const s = this.style;
    const step = s.lineHeight ?? s.fontSize * 1.2;
    ctx.font = [s.fontWeight ?? "normal", s.fontSize + "px", s.fontFamily ?? "sans-serif"].join(" ");
    ctx.fillStyle = css(s.fill ?? 0xffffff);
    ctx.textBaseline = "middle";
    const width = s.wordWrap && s.wordWrapWidth;
    if (ctx.font !== this.lastFont || this.lastWidth !== width || this.lastText !== this.text) {
      const paragraphs = this.text.split("\n");
      this.lines = width ? paragraphs.flatMap(line => wrap(ctx, line, width)) : paragraphs;
      this.lastFont = ctx.font;
      this.lastWidth = width;
      this.lastText = this.text;
    }
    const lines = this.lines;
    const align = s.align === "center" ? 0.5 : s.align === "right" ? 1 : 0;
    ctx.textAlign = (s.align ?? "left") as CanvasTextAlign;
    const x = align === this.anchor.x ? 0 :
      (align - this.anchor.x) * Math.max(...lines.map(line => ctx.measureText(line).width));
    lines.forEach((line, i) => {
      const y = (i + 0.5 - lines.length * this.anchor.y) * step;
      if (s.stroke) {
        ctx.strokeStyle = css(s.stroke.color);
        ctx.lineWidth = s.stroke.width;
        ctx.strokeText(line, x, y);
      }
      ctx.fillText(line, x, y);
    });
  }
}

export type Texture = HTMLImageElement;
export const Assets = {
  async load<T extends Texture>(url: string): Promise<T> {
    const image = new Image();
    image.src = url;
    try { await image.decode(); }
    catch { throw new Error("Cannot load image " + url + ". Check the exported path and file format."); }
    return image as T;
  },
};

// The flight starter flashes the silhouette on damage.
export class ColorMatrixFilter { matrix: number[] = []; }
const tints = new WeakMap<Texture, Map<number, HTMLCanvasElement>>();
function tinted(texture: Texture, color: number) {
  if (color === 0xffffff) return texture;
  let cache = tints.get(texture);
  if (!cache) tints.set(texture, cache = new Map());
  const found = cache.get(color);
  if (found) return found;
  const canvas = document.createElement("canvas");
  canvas.width = texture.naturalWidth;
  canvas.height = texture.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = css(color);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "multiply";
  ctx.drawImage(texture, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.drawImage(texture, 0, 0);
  if (cache.size >= 16) cache.clear();
  cache.set(color, canvas);
  return canvas;
}

export class Sprite extends Container {
  anchor = new Point();
  tint = 0xffffff;
  filters: ColorMatrixFilter[] | null = null;
  width: number;
  height: number;
  constructor(public texture: Texture) {
    super();
    this.width = texture.naturalWidth;
    this.height = texture.naturalHeight;
  }
  protected override contains(_ctx: Context, p: Point) {
    const x = p.x + this.anchor.x * this.width, y = p.y + this.anchor.y * this.height;
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }
  protected override draw(ctx: Context) {
    if (this.filters?.length) ctx.filter = "brightness(0) invert(1)";
    ctx.drawImage(tinted(this.texture, this.tint), -this.anchor.x * this.width, -this.anchor.y * this.height, this.width, this.height);
  }
}

/** Adapter for templates that already own their simulation loop. New games can use Player directly. */
export class Application {
  readonly canvas = document.createElement("canvas");
  readonly stage = new Container();
  readonly screen = { width: 0, height: 0 };
  private ticks = new Set<(frame: { deltaMS: number }) => void>();
  readonly ticker = {
    add: (tick: (frame: { deltaMS: number }) => void) => { this.ticks.add(tick); },
    remove: (tick: (frame: { deltaMS: number }) => void) => { this.ticks.delete(tick); },
  };
  private initialized = false;

  async init(options: {
    width?: number; height?: number; resizeTo?: Window; resolution?: number; autoDensity?: boolean;
    backgroundColor?: Color; backgroundAlpha?: number; antialias?: boolean;
  } = {}) {
    if (this.initialized || this.stage.destroyed) throw new Error("Create one Application per stage");
    this.initialized = true;
    const { canvas, stage, screen } = this;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    const dpi = Math.min(2, options.resolution ?? 1);
    const resize = () => {
      screen.width = options.resizeTo?.innerWidth ?? options.width ?? 800;
      screen.height = options.resizeTo?.innerHeight ?? options.height ?? 600;
      canvas.width = Math.round(screen.width * dpi);
      canvas.height = Math.round(screen.height * dpi);
      if (options.autoDensity) {
        canvas.style.width = screen.width + "px";
        canvas.style.height = screen.height + "px";
      }
      ctx.imageSmoothingEnabled = options.antialias ?? true;
    };
    resize();
    const lifetime = new AbortController();
    const signal = lifetime.signal;
    options.resizeTo?.addEventListener("resize", resize, { signal });
    const hit = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width && rect.height) return stage.hit(ctx,
        (event.clientX - rect.left) * screen.width / rect.width,
        (event.clientY - rect.top) * screen.height / rect.height);
    };
    canvas.addEventListener("pointerdown", e => { if (e.button === 0) hit(e)?.(); }, { signal });
    canvas.addEventListener("pointermove", e => { canvas.style.cursor = hit(e) ? "pointer" : ""; }, { signal });
    let frame: number | undefined;
    let last = performance.now();
    const background = css(options.backgroundColor ?? 0);
    const timing = { deltaMS: 0 };
    const render = (now: number) => {
      frame = undefined;
      timing.deltaMS = Math.max(0, Math.min(100, now - last));
      last = now;
      for (const tick of this.ticks) tick(timing);
      if (stage.destroyed) return;
      ctx.save();
      ctx.scale(canvas.width / screen.width, canvas.height / screen.height);
      if (options.backgroundAlpha === 0) ctx.clearRect(0, 0, screen.width, screen.height);
      else {
        ctx.fillStyle = background;
        ctx.fillRect(0, 0, screen.width, screen.height);
      }
      stage.render(ctx);
      ctx.restore();
      if (!stage.destroyed && !document.hidden) frame = requestAnimationFrame(render);
    };
    const stop = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };
    const resume = () => {
      stop();
      last = performance.now();
      if (!document.hidden && !stage.destroyed) frame = requestAnimationFrame(render);
    };
    stage.once("destroyed", () => {
      stop();
      lifetime.abort();
      this.ticks.clear();
    });
    document.addEventListener("visibilitychange", resume, { signal });
    window.addEventListener("pagehide", e => { if (e.persisted) stop(); else stage.destroy(); }, { signal });
    window.addEventListener("pageshow", resume, { signal });
    resume();
  }
  destroy() {
    this.stage.destroy();
    this.canvas.remove();
  }
}
