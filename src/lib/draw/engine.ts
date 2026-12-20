/**
 * 画板引擎 —— 纯 Canvas，不依赖任何绘图库。
 *
 * 三层结构：纸张层（背景+纸纹）、内容层（透明笔迹）、实时层（正在落笔的那一笔）。
 * 铅笔/蜡笔沿笔迹向笔形范围内洒石墨/蜡质颗粒：纸纹从颗粒缝隙里透出来，
 * 和实心描边完全不同；其余笔刷用连续线段。
 */

export type BrushKind =
  | "pencil"
  | "crayon"
  | "marker"
  | "eraser"
  | "nib"
  | "dippen"
  | "fineline"
  | "binary";

export function hexToRgb(hex: string): [number, number, number] {
  const v = hex.replace("#", "");
  const n = parseInt(v.length === 3 ? v.split("").map((c) => c + c).join("") : v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 确定性哈希：同一个种子下每次渲染一致，避免重绘时颗粒闪动 */
function hash2(x: number, y: number, seed: number): number {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (seed | 0) * 1442695041;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

/** 笔头形状：圆头 / 平头（方切）/ 方头（方帽） */
export type TipShape = "round" | "flat" | "square";

/** 段落两端的收口形状；"none" 表示这一端不外扩（首段起点已由落笔点收口） */
type CapShape = TipShape | "none";

/** 马克笔抖动修正强度：0–1，越大越跟手、越小越稳 */
const MARKER_STABILIZE = 0.5;

export interface StrokeOptions {
  kind: BrushKind;
  color: string;
  size: number;
  seed: number;
  tip?: TipShape;
  /** 整笔不透明度 0–1，默认 1；半透明时整笔先落遮罩再按透明度压平 */
  opacity?: number;
}

interface InkSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  w: number;
}

/** 一笔。begin/move/finish 由 pointer 事件驱动，增量落到目标画布上。 */
export class Stroke {
  private ctx: CanvasRenderingContext2D;
  private opts: StrokeOptions;
  private prev: { x: number; y: number } | null = null;
  private drawn = 0;
  private smoothW = 0;
  private lastW = 0;
  private lastDir = { x: 1, y: 0 };
  private cell = 1;
  private cells = new Set<number>();
  /** 铅笔/蜡笔先往遮罩里落颗粒，再整层按固定透明度压到实时层：
   *  相邻颗粒/段重叠不会叠深，接缝和拐点处也不会鼓成毛毛虫。 */
  private mask: HTMLCanvasElement | null = null;
  private mctx: CanvasRenderingContext2D | null = null;
  /** 线条笔（马克笔/蘸水笔/工笔）的段落记录：收笔时按真实笔头端面整笔重画 */
  private segs: InkSeg[] = [];
  /** 马克笔抖动修正：平滑后的笔尖位置，以及未平滑的真实位置（收笔补齐用） */
  private sm = { x: 0, y: 0 };
  private raw = { x: 0, y: 0 };
  private lineW = 0;
  /**
   * 铅笔/蜡笔留一段不落：收笔时才知道它是不是最后一段，
   * 段尾要按笔头形状收口（圆头补半圆、方头外扩、平头齐口）。
   */
  private pendingGrain: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    w: number;
    capStart: CapShape;
  } | null = null;

  constructor(ctx: CanvasRenderingContext2D, opts: StrokeOptions) {
    this.ctx = ctx;
    this.opts = opts;
    if (opts.kind === "binary") this.cell = Math.max(1, Math.round(opts.size / 5));
    if (this.useMask) {
      this.mask = document.createElement("canvas");
      this.mask.width = ctx.canvas.width;
      this.mask.height = ctx.canvas.height;
      this.mctx = this.mask.getContext("2d");
    }
  }

  private get isStamp() {
    return this.opts.kind === "pencil" || this.opts.kind === "crayon";
  }

  private get isLine() {
    const k = this.opts.kind;
    return k === "marker" || k === "dippen" || k === "fineline";
  }

  private get alpha(): number {
    return Math.max(0.01, Math.min(1, this.opts.opacity ?? 1));
  }

  /** 半透明的笔迹必须先进遮罩整层压平，否则同一笔内重叠处会越描越深 */
  private get useMask() {
    return this.opts.kind !== "eraser" && (this.isStamp || this.alpha < 1);
  }

  /** 颗粒/半透明笔迹落遮罩，其余直接落实时层 */
  private get paint(): CanvasRenderingContext2D {
    return this.useMask && this.mctx ? this.mctx : this.ctx;
  }

  private get tip(): TipShape {
    return this.opts.tip ?? "round";
  }

  /** 橡皮也按段绘制：平头留齐口，段间补关节圆，方帽让相邻段互相盖住不出现发丝缝 */
  private get lineCap(): CanvasLineCap {
    if (this.tip === "round") return "round";
    return this.tip === "flat" ? "butt" : "square";
  }

  begin(x: number, y: number, pressure: number) {
    this.prev = { x, y };
    this.raw = { x, y };
    this.sm = { x, y };
    this.lastDir = { x: 1, y: 0 };
    const kind = this.opts.kind;
    if (this.isLine) {
      this.smoothW = this.dippenWidth(pressure);
      this.lineW = this.lineWidth(pressure);
      // 起笔先落一个圆点即时反馈；真正的笔头端面在收笔整笔重画时收口
      const ctx = this.paint;
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = this.opts.color;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0.55, this.lineW * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      if (this.useMask) this.paintMask();
      return;
    }
    if (this.isStamp) {
      this.lastW = this.grainWidth(pressure);
      this.pendingGrain = null;
      // 落笔点整颗笔头按笔头形状落在起点：点按能留下痕迹，运笔时它就是首段起点的收口
      this.grainSegment(x, y, x, y, this.lastW, this.tip, "none");
    } else if (kind === "nib") this.stampNib(x, y, pressure);
    else if (kind === "binary") {
      this.binaryDot(x, y);
    } else {
      this.dot(x, y, pressure);
    }
    // 半透明墨水笔整笔压平一次（颗粒段在 grainSegment 里各自压平）
    if (this.useMask && !this.isStamp) this.paintMask();
  }

  move(x: number, y: number, pressure: number) {
    if (!this.prev) {
      this.begin(x, y, pressure);
      return;
    }
    this.raw = { x, y };
    if (this.opts.kind === "marker") {
      // 抖动修正：笔尖对指针做指数平滑，抹掉手抖和高频折线
      this.sm.x += (x - this.sm.x) * MARKER_STABILIZE;
      this.sm.y += (y - this.sm.y) * MARKER_STABILIZE;
      x = this.sm.x;
      y = this.sm.y;
    }
    const { x: px, y: py } = this.prev;
    const dx = x - px;
    const dy = y - py;
    const len = Math.hypot(dx, dy);
    if (len === 0) return;
    this.lastDir = { x: dx / len, y: dy / len };
    const kind = this.opts.kind;

    if (this.isStamp) {
      this.lastW = this.grainWidth(pressure);
      // 上一段现在确定不是最后一段，段尾用圆头接住；本段先留着不落
      this.flushGrain("round");
      this.pendingGrain = {
        x1: px,
        y1: py,
        x2: x,
        y2: y,
        w: this.lastW,
        // 首段起点已经由落笔点收口，其余段用圆头接住上一段
        capStart: this.drawn > 0 ? "round" : "none",
      };
    } else if (this.isLine) {
      // 线条笔：段内一律圆帽衔接，收笔时再按笔头端面整笔收口
      let w: number;
      if (kind === "dippen") {
        // 蘸水笔：压力 + 速度调制线宽
        const target = this.dippenWidth(pressure) * (1 - Math.min(0.3, len * 0.01));
        this.smoothW = this.smoothW + (target - this.smoothW) * 0.45;
        // 起锋：落笔后约一倍笔号的弧长内从 28% 平滑涨到满宽，
        // 先快后慢，既不拖出长毛刺，也不会一步鼓成蝌蚪头
        const tIn = Math.min(1, this.drawn / (this.opts.size * 1.1));
        const rampIn = 0.28 + 0.72 * Math.sin((tIn * Math.PI) / 2);
        w = Math.max(0.8, this.smoothW * rampIn);
      } else {
        w = this.lineWidth(pressure);
      }
      this.lineW = w;
      this.segs.push({ x1: px, y1: py, x2: x, y2: y, w });
      this.paintLine(px, py, x, y, w, "round", this.paint);
    } else if (kind === "nib") {
      // 鸭嘴笔：固定角度的扁椭圆沿笔迹盖章，横竖走向自然出粗细变化
      const spacing = Math.max(0.7, this.opts.size * 0.09);
      let t = spacing;
      while (t <= len) {
        this.stampNib(px + (dx * t) / len, py + (dy * t) / len, pressure);
        t += spacing;
      }
    } else if (kind === "binary") {
      const steps = Math.max(1, Math.ceil(len / 0.5));
      for (let i = 1; i <= steps; i++) {
        this.binaryDot(px + (dx * i) / steps, py + (dy * i) / steps);
      }
    } else {
      this.segment(px, py, x, y, pressure);
    }
    if (this.useMask && !this.isStamp) this.paintMask();
    this.drawn += len;
    this.prev = { x, y };
  }

  private grainWidth(pressure: number) {
    const base = this.opts.kind === "crayon" ? 1.15 : 0.95;
    return Math.max(1.5, this.opts.size * base * (0.9 + 0.2 * pressure));
  }

  private flushGrain(capEnd: CapShape) {
    const p = this.pendingGrain;
    if (!p) return;
    this.pendingGrain = null;
    this.grainSegment(p.x1, p.y1, p.x2, p.y2, p.w, p.capStart, capEnd);
  }

  /**
   * 沿线段向笔形内洒颗粒。
   * 每个像素格用确定性哈希决定留不留、留多深，所以颗粒不会沿笔迹打节，
   * 也不会在重绘时乱闪；边缘概率更低，轮廓自然毛糙。
   *
   * 段身只画 0..len 这一截，两端各按 capStart / capEnd 收口：
   * 段与段之间用圆头接住（遮罩不叠深），整笔的首尾才按笔头形状收口。
   */
  private grainSegment(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    capStart: CapShape,
    capEnd: CapShape,
  ) {
    const mctx = this.mctx;
    if (!mctx) return;
    const crayon = this.opts.kind === "crayon";
    const r = Math.max(0.8, width / 2);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    const ux = len > 0 ? dx / len : 0;
    const uy = len > 0 ? dy / len : 0;
    const dot = len < 0.001;
    const seed = this.opts.seed;
    // 颗粒半径：铅笔细、蜡笔粗；小笔刷时按笔宽收住
    const pr = Math.min(crayon ? 1.15 : 0.8, Math.max(0.55, r * 0.55));
    const lumpAmp = crayon ? 0.24 : 0.1;
    const bumpAmp = crayon ? 3.2 : 1.3;
    const bumpSpan = crayon ? 7 : 3;
    const holeBase = crayon ? 0.09 : 0.2;
    const holeCluster = crayon ? 0.06 : 0.09;
    // 笔宽会被 lump/bump 调制到 r 之外，扫描框要按最宽的情况留边，否则方帽外扩会被切掉
    const pad = r + lumpAmp * r + bumpAmp + 4;
    const minX = Math.floor(Math.min(x1, x2) - pad);
    const maxX = Math.ceil(Math.max(x1, x2) + pad);
    const minY = Math.floor(Math.min(y1, y2) - pad);
    const maxY = Math.ceil(Math.max(y1, y2) + pad);

    mctx.save();
    mctx.globalCompositeOperation = "source-over";
    mctx.globalAlpha = 1;
    mctx.fillStyle = this.opts.color;
    const path = new Path2D();
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const lu = px - x1;
        const lv = py - y1;
        const along = lu * ux + lv * uy;
        const perpSigned = lu * uy - lv * ux;
        const side = perpSigned > 0 ? 1 : 2;
        // 笔身宽度沿笔迹缓慢起伏，两侧各自再带一点细噪：轮廓有毛刺但不碎
        const lumpSpan = Math.max(4, r * (crayon ? 0.9 : 0.7));
        const rr =
          r +
          (hash2(Math.floor(along / lumpSpan), 5, seed) - 0.5) * lumpAmp * r +
          (hash2(Math.floor(along / bumpSpan), side, seed) - 0.5) * bumpAmp;
        const perp = Math.abs(perpSigned);
        let profile: number;
        if (dot) {
          // 单点：整颗笔头落在一点上（落笔点、点按）
          const shape = capStart;
          if (shape === "none") continue;
          if (shape === "square") {
            const ext = Math.max(Math.abs(lu), Math.abs(lv));
            if (ext > rr) continue;
            profile = 1 - ext / rr;
          } else if (shape === "flat") {
            // 平头端面：沿运笔方向压扁的一小片
            const u2 = lu * this.lastDir.x + lv * this.lastDir.y;
            const v2 = Math.abs(lu * -this.lastDir.y + lv * this.lastDir.x);
            if (Math.abs(u2) > rr * 0.4 || v2 > rr) continue;
            profile = 1;
          } else {
            const d = Math.hypot(lu, lv);
            if (d > rr) continue;
            profile = 1 - d / rr;
          }
        } else if (along < 0 || along > len) {
          // 段外：按这一端该用的收口形状外扩
          const shape = along < 0 ? capStart : capEnd;
          // 齐口（平头）与不外扩：端面就是段身截面
          if (shape === "none" || shape === "flat") continue;
          const ext = along < 0 ? -along : along - len;
          if (shape === "square") {
            if (ext > rr || perp > rr) continue;
            profile = 1 - Math.max(ext, perp) / rr;
          } else {
            const d = Math.hypot(ext, perp);
            if (d > rr) continue;
            profile = 1 - d / rr;
          }
        } else {
          if (perp > rr) continue;
          profile = 1 - perp / rr;
        }
        // 石墨/蜡质透出的纸纹孔洞：单点 + 2x2 成簇，沿笔迹还有浓淡带
        // 石墨/蜡质透出的纸纹孔洞：单点 + 成簇 + 大块齿孔，沿笔迹还有浓淡带
        const tone = crayon ? 0.5 + 1.1 * hash2(Math.floor(along / 18), 7, seed) : 0.5 + 1.3 * hash2(Math.floor(along / 18), 7, seed);
        let holes = holeBase * tone;
        // 蜡笔中脊略透，出现一道淡淡的蜡亮带
        if (crayon && perp < r * 0.3) holes += 0.06;
        if (hash2(x, y, seed ^ 0x7f) < holes) continue;
        if (hash2(x >> 1, y >> 1, seed ^ 0x33) < holeCluster) continue;
        if (!crayon && hash2(x >> 2, y >> 2, seed ^ 0xc1) < 0.05) continue;
        // 蜡笔顺着笔迹方向留下断续的蜡丝（细笔刷上会变成阶梯，不用）
        if (crayon && r > 22 && hash2(Math.floor(perp * 0.55), Math.floor(along / 40), seed ^ 0x5d) < 0.22) continue;
        // 轮廓外缘随机掉点，边缘带一点干裂的齿感
        if (perp > rr - 1.1 && hash2(Math.floor(along / 2), side, seed ^ 0x9b) < 0.35) continue;
        // 圆点边缘自带抗锯齿，轮廓不是 1px 方块的锯齿
        if (profile > 0) path.arc(px, py, pr, 0, Math.PI * 2);
      }
    }
    mctx.fill(path);
    mctx.restore();
    this.paintMask();
  }

  /** 把遮罩按整笔固定透明度压到目标层：同一笔内不会越描越黑 */
  private paintMask() {
    const mask = this.mask;
    const ctx = this.ctx;
    if (!mask) return;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    // 滑杆即真实不透明度：100% 时笔迹实心，颗粒感只靠遮罩上的孔洞透出纸纹
    ctx.globalAlpha = this.alpha;
    ctx.drawImage(mask, 0, 0);
    ctx.restore();
  }

  private dot(x: number, y: number, pressure: number) {
    const ctx = this.paint;
    const eraser = this.opts.kind === "eraser";
    const w = Math.max(1, this.opts.size * (eraser ? 1.1 : 1) * (0.8 + 0.4 * pressure));
    const r = w / 2;
    ctx.save();
    ctx.globalCompositeOperation = eraser ? "destination-out" : "source-over";
    ctx.fillStyle = this.opts.color;
    if (this.tip === "square") {
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    } else if (this.tip === "flat") {
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(this.lastDir.y, this.lastDir.x));
      ctx.fillRect(-r * 0.4, -r, r * 0.8, r * 2);
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 橡皮按段擦除（destination-out）；方帽让相邻段互相盖住，平头留齐口但段间补关节圆 */
  private segment(x1: number, y1: number, x2: number, y2: number, pressure: number) {
    const ctx = this.ctx;
    const w = Math.max(1, this.opts.size * 1.1 * (0.8 + 0.4 * pressure));
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = this.opts.color;
    ctx.fillStyle = this.opts.color;
    ctx.lineCap = this.lineCap;
    ctx.lineJoin = "round";
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    // 齐口段在拐弯处会留一道楔形缝没擦到，补个关节圆；首段起点不补，保持齐口
    if (this.tip === "flat" && this.drawn > 0) {
      ctx.beginPath();
      ctx.arc(x1, y1, w / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private dippenWidth(pressure: number) {
    const p = Math.max(0, Math.min(1, pressure));
    // 笔尖本身有基础宽度：零压不至于细成发丝，压感只在此之上加粗
    return this.opts.size * (0.45 + 0.55 * p);
  }

  private finelineWidth(pressure: number) {
    const p = Math.max(0, Math.min(1, pressure));
    return Math.max(0.7, this.opts.size * (0.1 + 0.08 * p));
  }

  /** 线条笔的单段线宽：工笔几乎不吃压力，蘸水笔/马克笔随压力微调 */
  private lineWidth(pressure: number) {
    const k = this.opts.kind;
    if (k === "fineline") return this.finelineWidth(pressure);
    if (k === "dippen") return this.dippenWidth(pressure);
    return Math.max(1, this.opts.size * (0.8 + 0.4 * pressure));
  }

  private paintLine(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    w: number,
    cap: CanvasLineCap,
    ctx: CanvasRenderingContext2D,
  ) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = this.opts.color;
    ctx.lineCap = cap;
    ctx.lineJoin = "round";
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  /** 清掉这一笔落在实时层（或遮罩）上的画面：收笔时按笔头端面整笔重画 */
  private clearStrokeTarget() {
    const layer = this.mask ?? this.ctx.canvas;
    const ctx = this.mask ? this.mctx : this.ctx;
    ctx?.clearRect(0, 0, layer.width, layer.height);
  }

  /** 单击落点：按笔头形状盖章（平头沿默认方向压扁成窄条） */
  private stampTip(x: number, y: number, w: number, dir: { x: number; y: number }) {
    const ctx = this.paint;
    const r = Math.max(0.5, w / 2);
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.opts.color;
    if (this.tip === "square") {
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    } else if (this.tip === "flat") {
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(dir.y, dir.x));
      ctx.fillRect(-r * 0.4, -r, r * 0.8, r * 2);
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * 收笔时按段落记录整笔重画：段身用四边形（相邻段共用关节宽度），
   * 拐点补圆，首尾按笔头形状收口。整条笔带一次成型，圆帽不会盖住齐口。
   */
  private fillLineBody() {
    const ctx = this.paint;
    const n = this.segs.length;
    if (n === 0) {
      this.stampTip(this.raw.x, this.raw.y, this.lineW, this.lastDir);
      return;
    }
    const first = this.segs[0];
    const last = this.segs[n - 1];
    const d1 = Math.hypot(first.x2 - first.x1, first.y2 - first.y1) || 1;
    const dN = Math.hypot(last.x2 - last.x1, last.y2 - last.y1) || 1;
    const ux1 = (first.x2 - first.x1) / d1;
    const uy1 = (first.y2 - first.y1) / d1;
    const uxN = (last.x2 - last.x1) / dN;
    const uyN = (last.y2 - last.y1) / dN;

    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.opts.color;
    // 只裁关节圆、不裁笔身。整笔按首尾两个端面裁剪的话，凡是绕回起点的笔迹
    // （圆环、螺旋、回头笔画）都会被切掉一大段，收笔重画时笔画凭空消失。
    // 段身四边形首尾都是齐口，本来就不会越过端面；真正可能越界的只有紧邻首尾的
    // 关节圆（段长小于半径时），所以只给这两个关节圆各按自己的端面裁一次。
    const B = Math.hypot(ctx.canvas.width, ctx.canvas.height) * 2;
    const keepAheadOf = (x: number, y: number, ux: number, uy: number) => {
      const nx = -uy * B;
      const ny = ux * B;
      const fx = ux * B;
      const fy = uy * B;
      ctx.beginPath();
      ctx.moveTo(x + nx, y + ny);
      ctx.lineTo(x + fx + nx, y + fy + ny);
      ctx.lineTo(x + fx - nx, y + fy - ny);
      ctx.lineTo(x - nx, y - ny);
      ctx.closePath();
      ctx.clip();
    };

    let prevW = first.w;
    for (let i = 0; i < n; i++) {
      const s = this.segs[i];
      const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      if (len > 0.001) {
        const nx = -(s.y2 - s.y1) / len;
        const ny = (s.x2 - s.x1) / len;
        const h1 = prevW / 2;
        const h2 = s.w / 2;
        ctx.beginPath();
        ctx.moveTo(s.x1 + nx * h1, s.y1 + ny * h1);
        ctx.lineTo(s.x2 + nx * h2, s.y2 + ny * h2);
        ctx.lineTo(s.x2 - nx * h2, s.y2 - ny * h2);
        ctx.lineTo(s.x1 - nx * h1, s.y1 - ny * h1);
        ctx.closePath();
        ctx.fill();
        if (i > 0) {
          // 关节圆只补拐弯外侧的楔形缺口：半径取两段共用的边界宽度，
          // 取 max 会在加粗/收锋段上凸出一圈鼓包，像一串珠子
          ctx.save();
          if (i === 1) keepAheadOf(first.x1, first.y1, ux1, uy1);
          if (i === n - 1) keepAheadOf(last.x2, last.y2, -uxN, -uyN);
          ctx.beginPath();
          ctx.arc(s.x1, s.y1, prevW / 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      prevW = s.w;
    }
    ctx.restore();

    // 端帽在裁剪外画：平头齐口不补，方头外扩半个线宽，圆头补圆
    this.fillCap(first.x1, first.y1, -ux1, -uy1, first.w / 2);
    this.fillCap(last.x2, last.y2, uxN, uyN, last.w / 2);
  }

  /** 端帽：圆头补半圆，方头沿方向外扩半个线宽，平头不补（齐口） */
  private fillCap(x: number, y: number, dx: number, dy: number, r: number) {
    if (this.tip === "flat") return;
    const ctx = this.paint;
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.opts.color;
    if (this.tip === "round") {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const nx = -dy;
      const ny = dx;
      ctx.beginPath();
      ctx.moveTo(x + nx * r, y + ny * r);
      ctx.lineTo(x + dx * r + nx * r, y + dy * r + ny * r);
      ctx.lineTo(x + dx * r - nx * r, y + dy * r - ny * r);
      ctx.lineTo(x - nx * r, y - ny * r);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private stampNib(x: number, y: number, pressure: number) {
    const ctx = this.paint;
    const s = this.opts.size * (0.9 + 0.2 * pressure);
    const rx = Math.max(1, s * 0.5);
    const ry = Math.max(0.7, s * 0.15);
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.opts.color;
    ctx.translate(x, y);
    ctx.rotate(-0.62);
    // 鸭嘴笔默认是平头（固定角度的扁椭圆，横竖走向自然出粗细变化）；
    // 笔头形状在这里改的是盖章本身的截面：圆头成圆点，方头成方块。
    if (this.tip === "round") {
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
    } else if (this.tip === "square") {
      ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
    } else {
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private binaryDot(x: number, y: number) {
    const ctx = this.paint;
    const c = this.cell;
    const gx = Math.floor(x - c / 2);
    const gy = Math.floor(y - c / 2);
    const key = (gx + 4096) * 8192 + (gy + 4096);
    if (this.cells.has(key)) return;
    this.cells.add(key);
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = this.opts.color;
    // 像素格只有方格一种网格形状，圆头画圆点，平头/方头保持方格
    if (this.tip === "round") {
      ctx.beginPath();
      ctx.arc(gx + c / 2, gy + c / 2, c / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(gx, gy, c, c);
    }
    ctx.restore();
  }

  /**
   * 线条笔收笔：先补上平滑滞后的尾段与蘸水笔收锋，再清掉实时层上的
   * 增量画面，按笔头端面整笔重画——首尾才收口，中间段互相盖住无接缝。
   */
  private finishLine() {
    const kind = this.opts.kind;
    const last = this.prev;
    if (kind === "marker" && last && Math.hypot(this.raw.x - last.x, this.raw.y - last.y) > 0.4) {
      this.segs.push({ x1: last.x, y1: last.y, x2: this.raw.x, y2: this.raw.y, w: this.lineW });
    }
    // 蘸水笔收锋：不论笔压有无起伏都补一道短收锋，落笔像笔尖离纸的一挑；
    // 太短的笔画（点、短撇）不补，免得形变
    if (kind === "dippen" && last && this.smoothW > 0 && this.drawn > this.opts.size * 0.4) {
      const dir = this.lastDir;
      const step = Math.max(0.6, this.opts.size * 0.18);
      let w = this.smoothW;
      let cx = last.x;
      let cy = last.y;
      for (let i = 1; i <= 6; i++) {
        const nx = last.x + dir.x * step * i;
        const ny = last.y + dir.y * step * i;
        this.segs.push({ x1: cx, y1: cy, x2: nx, y2: ny, w: Math.max(0.5, w) });
        cx = nx;
        cy = ny;
        w *= 0.62;
      }
    }

    this.clearStrokeTarget();
    this.fillLineBody();
    if (this.useMask) this.paintMask();
  }

  finish() {
    if (this.isLine) {
      this.finishLine();
      this.prev = null;
      return;
    }
    // 铅笔/蜡笔：留着没落的那一段就是最后一笔，段尾按笔头形状收口
    if (this.isStamp) this.flushGrain(this.tip);
    if (this.useMask && !this.isStamp) this.paintMask();
    this.prev = null;
  }
}

/** 纸张：底色 + 细颗粒噪点。每次换纸都整层重画，内容层不受影响。 */
/** grain: 0–1 的纸纹强度，0 为纯色纸面 */
export function paintPaper(canvas: HTMLCanvasElement, hex: string, grain: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  const strength = Math.max(0, Math.min(1, grain));
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, w, h);
  if (strength > 0) {
    const dots = Math.round(((w * h) / 40) * strength);
    const light = `rgba(255,255,255,${0.05 * strength})`;
    const dark = `rgba(86,72,52,${0.032 * strength})`;
    for (let i = 0; i < dots; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.fillStyle = i % 3 === 0 ? light : dark;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.restore();
}

/**
 * 填色：用「纸张+内容」合成的画面判断边界，把颜色写进内容层。
 * 先对边界做 1px 膨胀，把粗糙笔触之间的细小缺口闭合，减少漏色。
 */
export function floodFill(
  paper: HTMLCanvasElement,
  content: HTMLCanvasElement,
  sx: number,
  sy: number,
  hex: string,
  tolerance = 56,
): boolean {
  const w = content.width;
  const h = content.height;
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return false;

  const comp = document.createElement("canvas");
  comp.width = w;
  comp.height = h;
  const cctx = comp.getContext("2d");
  if (!cctx) return false;
  cctx.drawImage(paper, 0, 0);
  cctx.drawImage(content, 0, 0);
  const data = cctx.getImageData(0, 0, w, h).data;

  const start = (sy * w + sx) * 4;
  const tr = data[start];
  const tg = data[start + 1];
  const tb = data[start + 2];
  const ta = data[start + 3];

  const barrier = new Uint8Array(w * h);
  const tol2 = tolerance * tolerance * 3;
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const dr = data[i] - tr;
    const dg = data[i + 1] - tg;
    const db = data[i + 2] - tb;
    const da = data[i + 3] - ta;
    if (dr * dr + dg * dg + db * db + da * da > tol2) barrier[p] = 1;
  }
  if (barrier[sy * w + sx]) return false;

  // 3x3 膨胀一次（横向、纵向分离），闭合 1~2px 的缝隙
  const tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      tmp[p] = barrier[p] || (x > 0 && barrier[p - 1]) || (x < w - 1 && barrier[p + 1]) ? 1 : 0;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      barrier[p] = tmp[p] || (y > 0 && tmp[p - w]) || (y < h - 1 && tmp[p + w]) ? 1 : 0;
    }
  }

  const fill = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const s = sy * w + sx;
  if (barrier[s]) return false;
  stack[top++] = s;
  fill[s] = 1;
  while (top > 0) {
    const p = stack[--top];
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0 && !barrier[p - 1] && !fill[p - 1]) {
      fill[p - 1] = 1;
      stack[top++] = p - 1;
    }
    if (x < w - 1 && !barrier[p + 1] && !fill[p + 1]) {
      fill[p + 1] = 1;
      stack[top++] = p + 1;
    }
    if (y > 0 && !barrier[p - w] && !fill[p - w]) {
      fill[p - w] = 1;
      stack[top++] = p - w;
    }
    if (y < h - 1 && !barrier[p + w] && !fill[p + w]) {
      fill[p + w] = 1;
      stack[top++] = p + w;
    }
  }

  const tint = new ImageData(w, h);
  const out = tint.data;
  const [r, g, b] = hexToRgb(hex);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    if (fill[p]) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  const layer = document.createElement("canvas");
  layer.width = w;
  layer.height = h;
  const lctx = layer.getContext("2d");
  if (!lctx) return false;
  lctx.putImageData(tint, 0, 0);
  content.getContext("2d")?.drawImage(layer, 0, 0);
  return true;
}

/**
 * 文字：逐字绘制并施加轻微旋转/位移，模拟手写排版。
 * family 直接吃计算样式里的字体串（next/font 生成的名字 + 回退列表）。
 */
export function drawTextBlock(
  ctx: CanvasRenderingContext2D,
  opts: {
    text: string;
    x: number;
    y: number;
    size: number;
    color: string;
    family: string;
    /** 手写抖动幅度：0 = 不抖，1 ≈ 默认手写感，可到 2 更夸张 */
    jitter: number;
    lineHeight?: number;
  },
) {
  const { text, x, y, size, color, family } = opts;
  const jitter = Math.max(0, opts.jitter);
  const lineHeight = opts.lineHeight ?? 1.32;
  ctx.save();
  ctx.fillStyle = color;
  ctx.textBaseline = "alphabetic";
  ctx.font = `${size}px ${family}`;
  const lines = text.split("\n");
  let cursorY = y + size * 0.86;
  lines.forEach((line, li) => {
    let cursorX = x;
    const chars = Array.from(line);
    chars.forEach((ch, ci) => {
      const w = ctx.measureText(ch).width;
      if (jitter > 0) {
        const seed = li * 131 + ci * 17;
        const rot = (hash2(seed, 0, 913) - 0.5) * 0.14 * jitter;
        const dy = (hash2(seed, 1, 417) - 0.5) * size * 0.06 * jitter;
        const dx = (hash2(seed, 2, 733) - 0.5) * size * 0.03 * jitter;
        ctx.save();
        ctx.translate(cursorX + w / 2 + dx, cursorY + dy);
        ctx.rotate(rot);
        ctx.fillText(ch, -w / 2, 0);
        ctx.restore();
        cursorX += w + (hash2(seed, 4, 521) - 0.5) * size * 0.03 * jitter;
      } else {
        ctx.fillText(ch, cursorX, cursorY);
        cursorX += w;
      }
    });
    cursorY += size * lineHeight;
  });
  ctx.restore();
}

/** 纸张 + 内容合成导出 PNG */
export function composePng(
  paper: HTMLCanvasElement,
  content: HTMLCanvasElement,
): Promise<Blob> {
  const out = document.createElement("canvas");
  out.width = content.width;
  out.height = content.height;
  const ctx = out.getContext("2d");
  if (!ctx) return Promise.reject(new Error("Canvas unavailable"));
  ctx.drawImage(paper, 0, 0);
  ctx.drawImage(content, 0, 0);
  return new Promise((resolve, reject) => {
    out.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("导出失败"));
    }, "image/png");
  });
}