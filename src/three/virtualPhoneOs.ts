import * as THREE from 'three';
import { PHONE_SPECS, type PhoneModelId, type VirtualAppId } from '../types/lab';

interface HitZone {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

export interface OsCallbacks {
  onTapSound: () => void;
  onRetroSound: (kind: 'eat' | 'move' | 'over') => void;
  onEarnCash: (amount: number, label: string) => void;
  onFlashlightChange: (on: boolean) => void;
  onBrightnessChange: (val: number) => void;
  onRecharge: () => void;
  onAppChange: (app: VirtualAppId) => void;
}

export interface OsRenderParams {
  temperature: number;
  integrity: number;
  batteryLevel: number;
  cash: number;
  isBurnedOut: boolean;
  elapsed: number;
  dt: number;
}

/**
 * Interactive Virtual Smartphone OS rendered on a 512x1024 CanvasTexture.
 * Supports real clicks directly on the 3D phone screen for:
 * Home desktop, Calculator, Notes, Benchmark 3D stress test, playable Snake, and Settings.
 */
export class VirtualPhoneOs {
  public readonly screenCanvas: HTMLCanvasElement;
  public readonly screenCtx: CanvasRenderingContext2D;
  public readonly screenTexture: THREE.CanvasTexture;

  public readonly crackCanvas: HTMLCanvasElement;
  public readonly crackCtx: CanvasRenderingContext2D;
  public readonly crackTexture: THREE.CanvasTexture;

  private modelId: PhoneModelId;
  private cb: OsCallbacks;

  public activeApp: VirtualAppId = 'home';
  public flashlightOn = false;
  public brightness = 1.0;

  // Hit zones recalculated each render
  private hitZones: HitZone[] = [];

  // Calculator state
  private calcDisplay = '0';
  private calcPrev: number | null = null;
  private calcOp: string | null = null;
  private calcFresh = true;

  // Notes state
  private notes: string[] = [
    'Добро пожаловать в FLUX Lab!',
    'Запустите Бенчмарк для нагрева.',
    'Поиграйте в Змейку ради $.',
  ];

  // Benchmark 3D state
  private benchAngle = 0;
  private benchCashAccum = 0;
  private benchFps = 120;

  // Snake game state
  private snakeGridW = 14;
  private snakeGridH = 14;
  private snakeBody: Array<{ x: number; y: number }> = [
    { x: 6, y: 7 },
    { x: 5, y: 7 },
    { x: 4, y: 7 },
  ];
  private snakeDir: { x: number; y: number } = { x: 1, y: 0 };
  private snakeNextDir: { x: number; y: number } = { x: 1, y: 0 };
  private snakeFood = { x: 10, y: 7 };
  public snakeScore = 0;
  private snakeGameOver = false;
  private snakeTimer = 0;

  // Damage & glitch overlays
  private deadStripes: Array<{ x: number; w: number; color: string }> = [];
  private heatSpots: Array<{ x: number; y: number; r: number; alpha: number }> = [];
  private glitchTime = 0;
  private crackCount = 0;
  private lastLagRedraw = 0;

  constructor(modelId: PhoneModelId, maxAnisotropy: number, cb: OsCallbacks) {
    this.modelId = modelId;
    this.cb = cb;

    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 512;
    this.screenCanvas.height = 1024;
    this.screenCtx = this.screenCanvas.getContext('2d')!;
    this.screenTexture = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTexture.colorSpace = THREE.SRGBColorSpace;
    this.screenTexture.anisotropy = maxAnisotropy;

    this.crackCanvas = document.createElement('canvas');
    this.crackCanvas.width = 512;
    this.crackCanvas.height = 1024;
    this.crackCtx = this.crackCanvas.getContext('2d')!;
    this.crackTexture = new THREE.CanvasTexture(this.crackCanvas);
    this.crackTexture.colorSpace = THREE.SRGBColorSpace;
    this.crackTexture.anisotropy = maxAnisotropy;

    this.render({
      temperature: 28,
      integrity: 100,
      batteryLevel: 92,
      cash: 0,
      isBurnedOut: false,
      elapsed: 0,
      dt: 0.016,
    });
  }

  public setModel(modelId: PhoneModelId): void {
    this.modelId = modelId;
    this.resetDamageAndState();
  }

  public resetDamageAndState(): void {
    this.crackCtx.clearRect(0, 0, this.crackCanvas.width, this.crackCanvas.height);
    this.crackTexture.needsUpdate = true;
    this.deadStripes = [];
    this.heatSpots = [];
    this.glitchTime = 0;
    this.crackCount = 0;
    this.activeApp = 'home';
    this.flashlightOn = false;
    this.brightness = 1.0;
    this.cb.onAppChange('home');
  }

  public setApp(app: VirtualAppId): void {
    this.activeApp = app;
    if (app === 'snake' && this.snakeGameOver) {
      this.restartSnake();
    }
    this.cb.onAppChange(app);
  }

  public handleSnakeKey(dir: 'up' | 'down' | 'left' | 'right'): void {
    if (this.activeApp !== 'snake') return;
    if (this.snakeGameOver) {
      this.restartSnake();
      return;
    }
    if (dir === 'up' && this.snakeDir.y !== 1) this.snakeNextDir = { x: 0, y: -1 };
    if (dir === 'down' && this.snakeDir.y !== -1) this.snakeNextDir = { x: 0, y: 1 };
    if (dir === 'left' && this.snakeDir.x !== 1) this.snakeNextDir = { x: -1, y: 0 };
    if (dir === 'right' && this.snakeDir.x !== -1) this.snakeNextDir = { x: 1, y: 0 };
  }

  private restartSnake(): void {
    this.snakeBody = [
      { x: 6, y: 7 },
      { x: 5, y: 7 },
      { x: 4, y: 7 },
    ];
    this.snakeDir = { x: 1, y: 0 };
    this.snakeNextDir = { x: 1, y: 0 };
    this.snakeScore = 0;
    this.snakeGameOver = false;
    this.placeSnakeFood();
  }

  private placeSnakeFood(): void {
    for (let tries = 0; tries < 50; tries++) {
      const fx = Math.floor(Math.random() * this.snakeGridW);
      const fy = Math.floor(Math.random() * this.snakeGridH);
      if (!this.snakeBody.some((p) => p.x === fx && p.y === fy)) {
        this.snakeFood = { x: fx, y: fy };
        return;
      }
    }
  }

  /**
   * Handles a raycasted touchscreen tap on the 3D phone screen.
   */
  public handleTap(uvX: number, uvY: number, isBurnedOut: boolean): boolean {
    if (isBurnedOut) return false;
    const x = uvX * this.screenCanvas.width;
    const y = (1 - uvY) * this.screenCanvas.height;

    for (let i = this.hitZones.length - 1; i >= 0; i--) {
      const z = this.hitZones[i];
      if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) {
        this.cb.onTapSound();
        z.action();
        return true;
      }
    }
    return false;
  }

  public addCrack(uvX: number, uvY: number, intensity = 1, isBrick = false): void {
    const ctx = this.crackCtx;
    const w = this.crackCanvas.width;
    const h = this.crackCanvas.height;
    const cx = uvX * w;
    const cy = (1 - uvY) * h;

    this.crackCount++;
    const scale = isBrick ? 0.45 : 1.0;

    // Shattered white glass impact core
    const coreR = (10 + Math.random() * 14) * intensity * scale;
    const coreGrad = ctx.createRadialGradient(cx, cy, 1, cx, cy, coreR * 1.9);
    coreGrad.addColorStop(0, isBrick ? 'rgba(30,38,42,0.72)' : 'rgba(240,250,255,0.92)');
    coreGrad.addColorStop(0.35, 'rgba(205,228,245,0.55)');
    coreGrad.addColorStop(1, 'rgba(205,228,245,0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Radial spiderweb fractures
    const rays = Math.floor((8 + Math.random() * 7) * Math.min(1.4, intensity) * (isBrick ? 0.5 : 1));
    const angles: number[] = [];
    for (let r = 0; r < rays; r++) {
      const angle = (r / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.36;
      angles.push(angle);
      const len = (110 + Math.random() * 320) * intensity * scale;
      let px = cx;
      let py = cy;
      let a = angle;
      const pts: Array<{ x: number; y: number }> = [{ x: px, y: py }];
      const segs = 6 + Math.floor(Math.random() * 4);
      for (let s = 1; s <= segs; s++) {
        a += (Math.random() - 0.5) * 0.42;
        px += Math.cos(a) * (len / segs);
        py += Math.sin(a) * (len / segs);
        pts.push({ x: px, y: py });
      }
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = 'rgba(10, 18, 28, 0.52)';
      ctx.lineWidth = 2.6 * (isBrick ? 0.75 : 1);
      ctx.stroke();

      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = 'rgba(235, 248, 255, 0.9)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    angles.sort((a, b) => a - b);
    for (let ring = 1; ring <= (isBrick ? 1 : 3); ring++) {
      const dist = (26 + ring * 38 + Math.random() * 14) * intensity * scale;
      ctx.beginPath();
      angles.forEach((a, idx) => {
        if (Math.random() < 0.2) return;
        const rx = cx + Math.cos(a) * dist;
        const ry = cy + Math.sin(a) * dist;
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.strokeStyle = 'rgba(220, 242, 255, 0.6)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Dead OLED stripes & ink bleed on strong impacts
    if (!isBrick && this.crackCount >= 2 && Math.random() > 0.35) {
      this.addDeadStripe(cx);
      const bleed = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30 * intensity);
      bleed.addColorStop(0, 'rgba(6, 4, 12, 0.9)');
      bleed.addColorStop(0.55, 'rgba(32, 8, 52, 0.58)');
      bleed.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bleed;
      ctx.beginPath();
      ctx.arc(cx, cy, 30 * intensity, 0, Math.PI * 2);
      ctx.fill();
    }

    this.glitchTime = 0.28;
    this.crackTexture.needsUpdate = true;
  }

  public addDeadStripe(cx: number): void {
    if (this.deadStripes.length >= 16) return;
    const palette = ['#22c55e', '#d946ef', '#00e5ff', '#f8fafc', '#09090b'];
    this.deadStripes.push({
      x: Math.max(8, Math.min(504, cx + (Math.random() - 0.5) * 40)),
      w: 2 + Math.floor(Math.random() * 5),
      color: palette[Math.floor(Math.random() * palette.length)],
    });
  }

  public addBurnMark(uvX: number, uvY: number, amount = 0.32): void {
    const ctx = this.crackCtx;
    const cx = uvX * this.crackCanvas.width;
    const cy = (1 - uvY) * this.crackCanvas.height;
    const r = 34 + Math.random() * 24;
    const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, `rgba(12, 8, 6, ${Math.min(0.65, amount)})`);
    g.addColorStop(0.5, `rgba(92, 34, 8, ${Math.min(0.45, amount * 0.7)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    this.heatSpots.push({ x: cx, y: cy, r: r * 1.1, alpha: 0.92 });
    if (this.heatSpots.length > 24) this.heatSpots.shift();
    this.crackTexture.needsUpdate = true;
  }

  public addElectricDamage(uvX: number, uvY: number): void {
    const ctx = this.crackCtx;
    const cx = uvX * this.crackCanvas.width;
    const cy = (1 - uvY) * this.crackCanvas.height;
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, 40);
    g.addColorStop(0, 'rgba(180, 245, 255, 0.85)');
    g.addColorStop(0.35, 'rgba(12, 10, 22, 0.78)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();

    this.addDeadStripe(cx);
    this.glitchTime = 0.65;
    this.crackTexture.needsUpdate = true;
  }

  public charCompletely(): void {
    const ctx = this.crackCtx;
    const w = this.crackCanvas.width;
    const h = this.crackCanvas.height;
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.54, 40, w * 0.5, h * 0.52, 560);
    grad.addColorStop(0, 'rgba(6, 4, 4, 0.98)');
    grad.addColorStop(0.55, 'rgba(14, 10, 8, 0.92)');
    grad.addColorStop(1, 'rgba(20, 12, 8, 0.88)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    this.crackTexture.needsUpdate = true;
  }

  public getAppHeatRate(): number {
    if (this.activeApp === 'benchmark') return 9.5;
    if (this.activeApp === 'snake') return 2.8;
    return 0;
  }

  public stepApps(dt: number, isBurnedOut: boolean): void {
    if (isBurnedOut) return;
    const spec = PHONE_SPECS[this.modelId];

    if (this.activeApp === 'benchmark') {
      this.benchAngle += dt * 2.8;
      this.benchCashAccum += dt * 5.2 * spec.performance;
      if (this.benchCashAccum >= 5) {
        const pay = Math.floor(this.benchCashAccum);
        this.benchCashAccum -= pay;
        this.cb.onEarnCash(pay, `Бенчмарк +$${pay}`);
      }
    }

    if (this.activeApp === 'snake' && !this.snakeGameOver) {
      this.snakeTimer += dt;
      const stepTime = 0.22;
      if (this.snakeTimer >= stepTime) {
        this.snakeTimer -= stepTime;
        this.snakeDir = this.snakeNextDir;
        const head = this.snakeBody[0];
        const nx = (head.x + this.snakeDir.x + this.snakeGridW) % this.snakeGridW;
        const ny = (head.y + this.snakeDir.y + this.snakeGridH) % this.snakeGridH;

        if (this.snakeBody.some((p) => p.x === nx && p.y === ny)) {
          this.snakeGameOver = true;
          this.cb.onRetroSound('over');
          return;
        }
        this.snakeBody.unshift({ x: nx, y: ny });
        if (nx === this.snakeFood.x && ny === this.snakeFood.y) {
          this.snakeScore++;
          const reward = Math.round(15 * spec.performance);
          this.cb.onRetroSound('eat');
          this.cb.onEarnCash(reward, `Змейка +$${reward}`);
          this.placeSnakeFood();
        } else {
          this.snakeBody.pop();
        }
      }
    }
  }

  public render(params: OsRenderParams): void {
    // Thermal throttling lag effect at >= 85°C
    if (!params.isBurnedOut && params.temperature >= 85) {
      if (params.elapsed - this.lastLagRedraw < 0.34) return;
      this.lastLagRedraw = params.elapsed;
    }

    const ctx = this.screenCtx;
    const w = this.screenCanvas.width;
    const h = this.screenCanvas.height;
    this.hitZones = [];

    if (this.glitchTime > 0) {
      this.glitchTime = Math.max(0, this.glitchTime - params.dt);
    }

    if (params.isBurnedOut) {
      ctx.fillStyle = '#050404';
      ctx.fillRect(0, 0, w, h);
      const ember = ctx.createRadialGradient(w * 0.5, h * 0.55, 8, w * 0.5, h * 0.55, 190);
      const pulse = 0.22 + Math.sin(params.elapsed * 8) * 0.1;
      ember.addColorStop(0, `rgba(255, 82, 12, ${pulse})`);
      ember.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ember;
      ctx.fillRect(0, 0, w, h);
      this.screenTexture.needsUpdate = true;
      return;
    }

    const isBrick = this.modelId === 'titan3310';
    const spec = PHONE_SPECS[this.modelId];

    // Background
    if (isBrick) {
      ctx.fillStyle = params.temperature >= 85 ? '#b3b848' : '#8ea868';
      ctx.fillRect(0, 0, w, h);
    } else {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      if (this.modelId === 'cyberFlux') {
        bg.addColorStop(0, '#040a14');
        bg.addColorStop(0.5, '#072236');
        bg.addColorStop(1, '#040d18');
      } else if (this.modelId === 'glassProMax') {
        bg.addColorStop(0, '#09101f');
        bg.addColorStop(0.5, '#132645');
        bg.addColorStop(1, '#0a1220');
      } else {
        bg.addColorStop(0, '#101826');
        bg.addColorStop(1, '#0f172a');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Ambient wallpaper glow
      const orb = ctx.createRadialGradient(w * 0.72, h * 0.3, 10, w * 0.72, h * 0.3, 280);
      orb.addColorStop(0, this.modelId === 'cyberFlux' ? 'rgba(0, 229, 255, 0.42)' : 'rgba(56, 189, 248, 0.32)');
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, w, h);
    }

    // Status bar
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.fillStyle = fg;
    ctx.font = '700 22px "Manrope", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(this.modelId === 'cyberFlux' ? 'FLUX OS' : spec.shortName, 30, 44);

    ctx.textAlign = 'right';
    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(params.batteryLevel)}%`, w - 30, 44);

    if (params.temperature >= 85 && !isBrick) {
      this.benchFps = Math.max(12, Math.round(28 + Math.sin(params.elapsed * 9) * 10));
    } else {
      this.benchFps = Math.round(60 + spec.performance * 24 + Math.sin(params.elapsed * 3) * 4);
    }

    // Draw active app screen
    if (this.activeApp === 'home') {
      this.drawHomeApp(ctx, w, h, params, isBrick);
    } else if (this.activeApp === 'calc') {
      this.drawCalcApp(ctx, w, h, isBrick);
    } else if (this.activeApp === 'notes') {
      this.drawNotesApp(ctx, w, h, isBrick);
    } else if (this.activeApp === 'benchmark') {
      this.drawBenchmarkApp(ctx, w, h, params, isBrick);
    } else if (this.activeApp === 'snake') {
      this.drawSnakeApp(ctx, w, h, isBrick);
    } else if (this.activeApp === 'settings') {
      this.drawSettingsApp(ctx, w, h, params, isBrick);
    }

    // Bottom navigation home bar (always works to return home)
    if (this.activeApp !== 'home') {
      const bx = 136;
      const by = h - 76;
      const bw = 240;
      const bh = 54;
      ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.22)' : 'rgba(255,255,255,0.14)';
      this.roundRect(ctx, bx, by, bw, bh, 27);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.font = '700 22px "Manrope", sans-serif';
      ctx.fillText('← Домой', w / 2, by + 35);
      this.hitZones.push({ x: bx, y: by, w: bw, h: bh, action: () => this.setApp('home') });
    }

    // Heat spots underneath glass
    for (const hs of this.heatSpots) {
      const hg = ctx.createRadialGradient(hs.x, hs.y, 4, hs.x, hs.y, hs.r);
      hg.addColorStop(0, `rgba(18, 12, 8, ${hs.alpha * 0.85})`);
      hg.addColorStop(0.6, `rgba(120, 42, 8, ${hs.alpha * 0.45})`);
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(hs.x, hs.y, hs.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dead OLED stripes
    for (const s of this.deadStripes) {
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, 0, s.w, h);
    }

    // Overheat >= 85°C warning overlay
    if (params.temperature >= 85) {
      const flash = Math.sin(params.elapsed * 10) > -0.2;
      ctx.fillStyle = flash ? 'rgba(220, 38, 38, 0.9)' : 'rgba(153, 27, 27, 0.84)';
      this.roundRect(ctx, 28, 68, w - 56, 86, 18);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = '800 26px "Exo 2", sans-serif';
      ctx.fillText(`⚠ ПЕРЕГРЕВ ${Math.round(params.temperature)}°C!`, w / 2, 106);
      ctx.font = '600 18px "Manrope", sans-serif';
      ctx.fillText('Система тормозит · риск возгорания', w / 2, 136);
    }

    // Electric glitch slices
    if (this.glitchTime > 0) {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0, 229, 255, 0.5)' : 'rgba(255,255,255,0.45)';
        ctx.fillRect((Math.random() - 0.5) * 50, Math.random() * h, w, 6 + Math.random() * 24);
      }
    }

    this.screenTexture.needsUpdate = true;
  }

  private drawHomeApp(
    ctx: CanvasRenderingContext2D,
    w: number,
    _h: number,
    params: OsRenderParams,
    isBrick: boolean
  ): void {
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillStyle = fg;
    ctx.font = '700 84px "Exo 2", sans-serif';
    ctx.fillText('14:28', w / 2, 198);

    // Compact live widget
    ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.16)' : 'rgba(10, 18, 30, 0.72)';
    ctx.strokeStyle = params.temperature >= 85 ? '#ef4444' : isBrick ? 'rgba(21,36,20,0.4)' : 'rgba(0, 229, 255, 0.4)';
    ctx.lineWidth = 2;
    this.roundRect(ctx, 36, 226, w - 72, 106, 22);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '600 18px "Manrope", sans-serif';
    ctx.fillStyle = isBrick ? '#1e331b' : '#94a3b8';
    ctx.fillText('ТЕМПЕРАТУРА', 62, 260);
    ctx.fillText('БАЛАНС', 292, 260);

    ctx.font = '700 36px "JetBrains Mono", monospace';
    ctx.fillStyle = params.temperature >= 85 ? '#ef4444' : isBrick ? '#152414' : '#38bdf8';
    ctx.fillText(`${Math.round(params.temperature)}°C`, 62, 308);
    ctx.fillStyle = isBrick ? '#152414' : '#4ade80';
    ctx.fillText(`$${Math.round(params.cash)}`, 292, 308);

    // 5 big interactive app cards
    const apps: Array<{ id: VirtualAppId; label: string; sub: string; color: string; glyph: string }> = [
      { id: 'snake', label: 'Змейка', sub: 'Играть +$', color: '#22c55e', glyph: '◈' },
      { id: 'benchmark', label: 'Бенчмарк 3D', sub: 'Стресс +$', color: '#f97316', glyph: '▲' },
      { id: 'calc', label: 'Калькулятор', sub: 'Считать', color: '#3b82f6', glyph: '=' },
      { id: 'notes', label: 'Заметки', sub: 'Лог тестов', color: '#eab308', glyph: '≡' },
      { id: 'settings', label: 'Настройки', sub: this.flashlightOn ? 'Фонарь ВКЛ' : 'Яркость', color: '#00e5ff', glyph: '⚙' },
    ];

    const startY = 368;
    const cardH = 104;
    const gap = 16;

    apps.forEach((app, i) => {
      const x = 36;
      const y = startY + i * (cardH + gap);
      const cw = w - 72;

      ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.18)' : 'rgba(15, 24, 38, 0.85)';
      ctx.strokeStyle = isBrick ? 'rgba(21,36,20,0.35)' : 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 2;
      this.roundRect(ctx, x, y, cw, cardH, 22);
      ctx.fill();
      ctx.stroke();

      // Icon square
      ctx.fillStyle = app.color;
      this.roundRect(ctx, x + 18, y + 18, 68, 68, 16);
      ctx.fill();

      ctx.fillStyle = '#071018';
      ctx.textAlign = 'center';
      ctx.font = '800 34px "Exo 2", sans-serif';
      ctx.fillText(app.glyph, x + 52, y + 63);

      // Text
      ctx.textAlign = 'left';
      ctx.fillStyle = fg;
      ctx.font = '700 28px "Exo 2", sans-serif';
      ctx.fillText(app.label, x + 106, y + 48);
      ctx.fillStyle = isBrick ? '#1e331b' : '#94a3b8';
      ctx.font = '500 19px "Manrope", sans-serif';
      ctx.fillText(app.sub, x + 106, y + 78);

      ctx.textAlign = 'right';
      ctx.fillStyle = isBrick ? '#152414' : '#38bdf8';
      ctx.font = '700 26px "Manrope", sans-serif';
      ctx.fillText('›', x + cw - 24, y + 60);

      this.hitZones.push({
        x,
        y,
        w: cw,
        h: cardH,
        action: () => this.setApp(app.id),
      });
    });
  }

  private drawCalcApp(ctx: CanvasRenderingContext2D, w: number, _h: number, isBrick: boolean): void {
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillStyle = fg;
    ctx.font = '700 30px "Exo 2", sans-serif';
    ctx.fillText('Калькулятор', 36, 118);

    // Display box
    ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.2)' : 'rgba(8, 14, 24, 0.9)';
    this.roundRect(ctx, 32, 150, w - 64, 128, 22);
    ctx.fill();
    ctx.fillStyle = isBrick ? '#152414' : '#00e5ff';
    ctx.textAlign = 'right';
    ctx.font = '700 62px "JetBrains Mono", monospace';
    ctx.fillText(this.calcDisplay.slice(0, 10), w - 52, 236);

    const buttons = [
      ['7', '8', '9', '÷'],
      ['4', '5', '6', '×'],
      ['1', '2', '3', '−'],
      ['C', '0', '=', '+'],
    ];

    const startX = 32;
    const startY = 310;
    const bw = 104;
    const bh = 128;
    const gap = 10;

    buttons.forEach((row, r) => {
      row.forEach((label, c) => {
        const x = startX + c * (bw + gap);
        const y = startY + r * (bh + gap);
        const isOp = ['÷', '×', '−', '+', '='].includes(label);
        const isClr = label === 'C';

        ctx.fillStyle = isOp
          ? '#00b8d4'
          : isClr
            ? '#ef4444'
            : isBrick
              ? 'rgba(21,36,20,0.22)'
              : 'rgba(30, 41, 59, 0.9)';
        this.roundRect(ctx, x, y, bw, bh, 22);
        ctx.fill();

        ctx.fillStyle = isOp || isClr ? '#071018' : fg;
        ctx.textAlign = 'center';
        ctx.font = '700 44px "JetBrains Mono", monospace';
        ctx.fillText(label, x + bw / 2, y + 78);

        this.hitZones.push({
          x,
          y,
          w: bw,
          h: bh,
          action: () => this.pressCalcButton(label),
        });
      });
    });
  }

  private pressCalcButton(label: string): void {
    if (label === 'C') {
      this.calcDisplay = '0';
      this.calcPrev = null;
      this.calcOp = null;
      this.calcFresh = true;
      return;
    }
    if (['+', '−', '×', '÷'].includes(label)) {
      this.calcPrev = parseFloat(this.calcDisplay) || 0;
      this.calcOp = label;
      this.calcFresh = true;
      return;
    }
    if (label === '=') {
      if (this.calcOp && this.calcPrev !== null) {
        const cur = parseFloat(this.calcDisplay) || 0;
        let res = cur;
        if (this.calcOp === '+') res = this.calcPrev + cur;
        if (this.calcOp === '−') res = this.calcPrev - cur;
        if (this.calcOp === '×') res = this.calcPrev * cur;
        if (this.calcOp === '÷') res = cur === 0 ? 0 : this.calcPrev / cur;
        this.calcDisplay = String(Number(res.toFixed(4)));
        this.calcPrev = null;
        this.calcOp = null;
        this.calcFresh = true;
      }
      return;
    }
    if (this.calcFresh || this.calcDisplay === '0') {
      this.calcDisplay = label;
      this.calcFresh = false;
    } else if (this.calcDisplay.length < 9) {
      this.calcDisplay += label;
    }
  }

  private drawNotesApp(ctx: CanvasRenderingContext2D, w: number, _h: number, isBrick: boolean): void {
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillStyle = fg;
    ctx.font = '700 30px "Exo 2", sans-serif';
    ctx.fillText('Заметки', 36, 118);

    ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.16)' : 'rgba(12, 18, 30, 0.85)';
    this.roundRect(ctx, 32, 148, w - 64, 520, 22);
    ctx.fill();

    ctx.font = '500 24px "Manrope", sans-serif';
    ctx.fillStyle = fg;
    this.notes.slice(-9).forEach((note, i) => {
      ctx.fillText(`• ${note}`, 52, 200 + i * 52);
    });

    const addBtn = { x: 32, y: 696, w: w - 64, h: 86 };
    ctx.fillStyle = '#00e5ff';
    this.roundRect(ctx, addBtn.x, addBtn.y, addBtn.w, addBtn.h, 20);
    ctx.fill();
    ctx.fillStyle = '#061018';
    ctx.textAlign = 'center';
    ctx.font = '700 28px "Exo 2", sans-serif';
    ctx.fillText('+ Записать замер (+$5)', w / 2, addBtn.y + 53);
    this.hitZones.push({
      ...addBtn,
      action: () => {
        const stamps = ['Экран проверен', 'Кнопки работают', 'Тест стабилен', 'Корпус цел'];
        this.notes.push(stamps[Math.floor(Math.random() * stamps.length)]);
        this.cb.onEarnCash(5, 'Заметка +$5');
      },
    });

    const clrBtn = { x: 32, y: 800, w: w - 64, h: 72 };
    ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
    this.roundRect(ctx, clrBtn.x, clrBtn.y, clrBtn.w, clrBtn.h, 20);
    ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.font = '700 24px "Manrope", sans-serif';
    ctx.fillText('Очистить заметки', w / 2, clrBtn.y + 45);
    this.hitZones.push({
      ...clrBtn,
      action: () => {
        this.notes = ['Список очищен.'];
      },
    });
  }

  private drawBenchmarkApp(
    ctx: CanvasRenderingContext2D,
    w: number,
    _h: number,
    params: OsRenderParams,
    isBrick: boolean
  ): void {
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fb923c';
    ctx.font = '800 30px "Exo 2", sans-serif';
    ctx.fillText('БЕНЧМАРК 3D — СТРЕСС', w / 2, 128);

    // Viewport box with spinning 3D wireframe cube
    ctx.fillStyle = '#040810';
    ctx.strokeStyle = params.temperature >= 85 ? '#ef4444' : '#f97316';
    ctx.lineWidth = 3;
    this.roundRect(ctx, 36, 160, w - 72, 420, 24);
    ctx.fill();
    ctx.stroke();

    // Project 3D cube vertices
    const verts = [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const a = this.benchAngle;
    const proj = verts.map(([x, y, z]) => {
      const rx = x * Math.cos(a) - z * Math.sin(a);
      const rz = x * Math.sin(a) + z * Math.cos(a);
      const ry = y * Math.cos(a * 0.7) - rz * Math.sin(a * 0.7);
      const rz2 = y * Math.sin(a * 0.7) + rz * Math.cos(a * 0.7);
      const s = 340 / (rz2 + 3.8);
      return { x: w / 2 + rx * s, y: 370 + ry * s };
    });

    ctx.strokeStyle = params.temperature >= 85 ? '#ef4444' : '#00e5ff';
    ctx.lineWidth = 4;
    edges.forEach(([i, j]) => {
      ctx.beginPath();
      ctx.moveTo(proj[i].x, proj[i].y);
      ctx.lineTo(proj[j].x, proj[j].y);
      ctx.stroke();
    });

    // Live stress metrics
    ctx.textAlign = 'left';
    ctx.fillStyle = fg;
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(`FPS: ${this.benchFps}`, 48, 646);
    ctx.fillStyle = params.temperature >= 85 ? '#ef4444' : '#fb923c';
    ctx.fillText(`GPU: 99%  TEMP: ${Math.round(params.temperature)}°C`, 48, 694);

    // Heating bar
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    this.roundRect(ctx, 48, 728, w - 96, 36, 18);
    ctx.fill();
    const fillRatio = Math.min(1, Math.max(0.05, (params.temperature - 25) / 80));
    ctx.fillStyle = params.temperature >= 85 ? '#ef4444' : '#f97316';
    this.roundRect(ctx, 48, 728, (w - 96) * fillRatio, 36, 18);
    ctx.fill();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 24px "Manrope", sans-serif';
    ctx.fillText('Заработок активен · осторожно с нагревом!', w / 2, 828);
  }

  private drawSnakeApp(ctx: CanvasRenderingContext2D, w: number, _h: number, isBrick: boolean): void {
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillStyle = fg;
    ctx.font = '700 28px "Exo 2", sans-serif';
    ctx.fillText('Змейка', 36, 112);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(`Счёт: ${this.snakeScore}`, w - 36, 112);

    // Play field
    const boardX = 36;
    const boardY = 140;
    const boardS = 440;
    const cell = boardS / this.snakeGridW;

    ctx.fillStyle = isBrick ? '#7c945a' : '#050a12';
    ctx.strokeStyle = isBrick ? '#152414' : '#22c55e';
    ctx.lineWidth = 3;
    this.roundRect(ctx, boardX, boardY, boardS, boardS, 14);
    ctx.fill();
    ctx.stroke();

    // Food
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(boardX + this.snakeFood.x * cell + 3, boardY + this.snakeFood.y * cell + 3, cell - 6, cell - 6);

    // Snake body
    this.snakeBody.forEach((p, idx) => {
      ctx.fillStyle = isBrick ? '#152414' : idx === 0 ? '#4ade80' : '#22c55e';
      ctx.fillRect(boardX + p.x * cell + 2, boardY + p.y * cell + 2, cell - 4, cell - 4);
    });

    if (this.snakeGameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(boardX, boardY, boardS, boardS);
      ctx.fillStyle = '#f87171';
      ctx.textAlign = 'center';
      ctx.font = '800 38px "Exo 2", sans-serif';
      ctx.fillText('ИГРА ОКОНЧЕНА', w / 2, boardY + 190);
      ctx.fillStyle = '#4ade80';
      ctx.font = '700 26px "Manrope", sans-serif';
      ctx.fillText('Нажмите для рестарта', w / 2, boardY + 250);
      this.hitZones.push({
        x: boardX,
        y: boardY,
        w: boardS,
        h: boardS,
        action: () => this.restartSnake(),
      });
    }

    // Large tappable on-screen D-pad controls
    const cx = w / 2;
    const cy = 748;
    const btn = (x: number, y: number, bw: number, bh: number, label: string, dir: 'up' | 'down' | 'left' | 'right') => {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      this.roundRect(ctx, x, y, bw, bh, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.font = '800 38px "Exo 2", sans-serif';
      ctx.fillText(label, x + bw / 2, y + bh / 2 + 13);
      this.hitZones.push({
        x,
        y,
        w: bw,
        h: bh,
        action: () => {
          this.cb.onRetroSound('move');
          this.handleSnakeKey(dir);
        },
      });
    };

    btn(cx - 58, cy - 134, 116, 92, '▲', 'up');
    btn(cx - 58, cy + 44, 116, 92, '▼', 'down');
    btn(cx - 196, cy - 45, 126, 92, '◀', 'left');
    btn(cx + 70, cy - 45, 126, 92, '▶', 'right');
  }

  private drawSettingsApp(
    ctx: CanvasRenderingContext2D,
    w: number,
    _h: number,
    params: OsRenderParams,
    isBrick: boolean
  ): void {
    const fg = isBrick ? '#152414' : '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillStyle = fg;
    ctx.font = '700 30px "Exo 2", sans-serif';
    ctx.fillText('Настройки', 36, 118);

    // 1. Brightness control
    ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.16)' : 'rgba(15, 24, 38, 0.85)';
    this.roundRect(ctx, 32, 160, w - 64, 168, 22);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.font = '700 24px "Manrope", sans-serif';
    ctx.fillText(`Яркость экрана: ${Math.round(this.brightness * 100)}%`, 54, 210);

    const bMinus = { x: 54, y: 236, w: 176, h: 68 };
    const bPlus = { x: 282, y: 236, w: 176, h: 68 };
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    this.roundRect(ctx, bMinus.x, bMinus.y, bMinus.w, bMinus.h, 16);
    ctx.fill();
    this.roundRect(ctx, bPlus.x, bPlus.y, bPlus.w, bPlus.h, 16);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = fg;
    ctx.font = '700 30px "JetBrains Mono", monospace';
    ctx.fillText('−', bMinus.x + bMinus.w / 2, bMinus.y + 44);
    ctx.fillText('+', bPlus.x + bPlus.w / 2, bPlus.y + 44);

    this.hitZones.push({
      ...bMinus,
      action: () => {
        this.brightness = Math.max(0.3, Number((this.brightness - 0.15).toFixed(2)));
        this.cb.onBrightnessChange(this.brightness);
      },
    });
    this.hitZones.push({
      ...bPlus,
      action: () => {
        this.brightness = Math.min(1.25, Number((this.brightness + 0.15).toFixed(2)));
        this.cb.onBrightnessChange(this.brightness);
      },
    });

    // 2. Real 3D Flashlight toggle
    const fBtn = { x: 32, y: 356, w: w - 64, h: 120 };
    ctx.fillStyle = this.flashlightOn ? '#facc15' : 'rgba(15, 24, 38, 0.85)';
    this.roundRect(ctx, fBtn.x, fBtn.y, fBtn.w, fBtn.h, 22);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = this.flashlightOn ? '#090d14' : fg;
    ctx.font = '800 28px "Exo 2", sans-serif';
    ctx.fillText(this.flashlightOn ? 'Фонарик: ВКЛЮЧЕН' : 'Фонарик: ВЫКЛЮЧЕН', w / 2, fBtn.y + 70);
    this.hitZones.push({
      ...fBtn,
      action: () => {
        this.flashlightOn = !this.flashlightOn;
        this.cb.onFlashlightChange(this.flashlightOn);
      },
    });

    // 3. Battery charge panel
    ctx.fillStyle = isBrick ? 'rgba(21,36,20,0.16)' : 'rgba(15, 24, 38, 0.85)';
    this.roundRect(ctx, 32, 504, w - 64, 180, 22);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = fg;
    ctx.font = '700 24px "Manrope", sans-serif';
    ctx.fillText(`Заряд батареи: ${Math.round(params.batteryLevel)}%`, 54, 558);

    const chBtn = { x: 54, y: 588, w: w - 108, h: 72 };
    ctx.fillStyle = '#22c55e';
    this.roundRect(ctx, chBtn.x, chBtn.y, chBtn.w, chBtn.h, 16);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#061018';
    ctx.font = '800 24px "Exo 2", sans-serif';
    ctx.fillText('Подзарядить до 100%', w / 2, chBtn.y + 45);
    this.hitZones.push({
      ...chBtn,
      action: () => this.cb.onRecharge(),
    });
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  public dispose(): void {
    this.screenTexture.dispose();
    this.crackTexture.dispose();
  }
}
