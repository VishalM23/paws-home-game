import * as THREE from 'three';

export type ProceduralTextureKey =
  | 'grass'
  | 'cobblestone'
  | 'wood'
  | 'stucco'
  | 'awningRedCream'
  | 'awningTealCream'
  | 'calicoFur'
  | 'softCircle'
  | 'heartSprite';

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export class ProceduralTextures {
  public readonly grass: THREE.CanvasTexture;
  public readonly cobblestone: THREE.CanvasTexture;
  public readonly wood: THREE.CanvasTexture;
  public readonly stucco: THREE.CanvasTexture;
  public readonly awningRedCream: THREE.CanvasTexture;
  public readonly awningTealCream: THREE.CanvasTexture;
  public readonly calicoFur: THREE.CanvasTexture;
  public readonly softCircle: THREE.CanvasTexture;
  public readonly heartSprite: THREE.CanvasTexture;

  private readonly allTextures: THREE.CanvasTexture[] = [];
  private readonly cache = new Map<ProceduralTextureKey, THREE.CanvasTexture>();

  constructor() {
    this.grass = this.createGrassTexture();
    this.cobblestone = this.createCobblestoneTexture();
    this.wood = this.createWoodTexture();
    this.stucco = this.createStuccoTexture();
    this.awningRedCream = this.createAwningTexture('#d85b4a', '#fff4e0', 101);
    this.awningTealCream = this.createAwningTexture('#3e8f8b', '#fff4e0', 202);
    this.calicoFur = this.createCalicoFurTexture();
    this.softCircle = this.createSoftCircleTexture();
    this.heartSprite = this.createHeartSpriteTexture();

    this.cache.set('grass', this.grass);
    this.cache.set('cobblestone', this.cobblestone);
    this.cache.set('wood', this.wood);
    this.cache.set('stucco', this.stucco);
    this.cache.set('awningRedCream', this.awningRedCream);
    this.cache.set('awningTealCream', this.awningTealCream);
    this.cache.set('calicoFur', this.calicoFur);
    this.cache.set('softCircle', this.softCircle);
    this.cache.set('heartSprite', this.heartSprite);
  }

  public get(key: ProceduralTextureKey): THREE.CanvasTexture {
    const tex = this.cache.get(key);
    if (!tex) {
      throw new Error(`Unknown procedural texture key: ${key}`);
    }
    return tex;
  }

  private createCanvas(width: number, height: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context for procedural texture');
    }
    return { canvas, ctx };
  }

  private registerTexture(
    canvas: HTMLCanvasElement,
    options: {
      repeat?: boolean;
      repeatX?: number;
      repeatY?: number;
      srgb?: boolean;
    } = {}
  ): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    const repeat = options.repeat ?? true;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    if (repeat && (options.repeatX !== undefined || options.repeatY !== undefined)) {
      tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
    }
    if (options.srgb !== false) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.allTextures.push(tex);
    return tex;
  }

  private createGrassTexture(): THREE.CanvasTexture {
    const size = 512;
    const { canvas, ctx } = this.createCanvas(size, size);
    const rand = mulberry32(1337);

    ctx.fillStyle = '#6da652';
    ctx.fillRect(0, 0, size, size);

    // Dappled warm sunlight and soft shade patches (tileable by wrapping edges)
    for (let i = 0; i < 65; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 28 + rand() * 56;
      const sunny = rand() > 0.42;
      const color = sunny ? 'rgba(165, 209, 98, 0.24)' : 'rgba(72, 122, 54, 0.22)';
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) {
            continue;
          }
          const grad = ctx.createRadialGradient(x + ox, y + oy, 2, x + ox, y + oy, r);
          grad.addColorStop(0, color);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Crisp painterly grass blade strokes
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const h = 6 + rand() * 12;
      const tilt = (rand() - 0.5) * 6;
      const shade = rand();
      ctx.strokeStyle =
        shade > 0.65
          ? 'rgba(182, 224, 114, 0.48)'
          : shade > 0.28
            ? 'rgba(104, 162, 74, 0.48)'
            : 'rgba(65, 110, 48, 0.44)';
      ctx.lineWidth = 1.1 + rand() * 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + tilt * 0.5, y - h * 0.55, x + tilt, y - h);
      ctx.stroke();
    }

    // Occasional tiny clover/flower specks
    for (let i = 0; i < 36; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 245, 196, 0.7)' : 'rgba(246, 224, 146, 0.6)';
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + rand() * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    return this.registerTexture(canvas, { repeat: true, srgb: true });
  }

  private createCobblestoneTexture(): THREE.CanvasTexture {
    const size = 512;
    const { canvas, ctx } = this.createCanvas(size, size);
    const rand = mulberry32(4242);

    // Warm mortar base
    ctx.fillStyle = '#8d8174';
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 8;
    const cellW = size / cols;
    const cellH = size / rows;

    const palette = ['#b7aba0', '#c4b8aa', '#a99e92', '#cfc2b2', '#9e9285'];

    for (let row = 0; row < rows; row++) {
      const rowOffset = row % 2 === 1 ? cellW * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const cx = col * cellW + rowOffset + cellW * 0.5 + (rand() - 0.5) * 5;
        const cy = row * cellH + cellH * 0.5 + (rand() - 0.5) * 4;
        const w = cellW * (0.78 + rand() * 0.1);
        const h = cellH * (0.74 + rand() * 0.12);
        const radius = 11 + rand() * 5;

        const baseColor = palette[Math.floor(rand() * palette.length)];

        // Subtle drop shadow in mortar
        ctx.fillStyle = 'rgba(58, 49, 42, 0.35)';
        this.roundRect(ctx, cx - w * 0.5 + 2, cy - h * 0.5 + 3, w, h, radius);
        ctx.fill();

        // Stone body
        ctx.fillStyle = baseColor;
        this.roundRect(ctx, cx - w * 0.5, cy - h * 0.5, w, h, radius);
        ctx.fill();

        // Warm sunlit top highlight
        const grad = ctx.createLinearGradient(cx, cy - h * 0.5, cx, cy + h * 0.5);
        grad.addColorStop(0, 'rgba(255, 245, 224, 0.28)');
        grad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(1, 'rgba(60, 50, 40, 0.18)');
        ctx.fillStyle = grad;
        this.roundRect(ctx, cx - w * 0.5, cy - h * 0.5, w, h, radius);
        ctx.fill();
      }
    }

    // Subtle stone grain speckles
    for (let i = 0; i < 900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 250, 240, 0.14)' : 'rgba(65, 55, 45, 0.12)';
      ctx.fillRect(x, y, 2, 2);
    }

    return this.registerTexture(canvas, { repeat: true, srgb: true });
  }

  private createWoodTexture(): THREE.CanvasTexture {
    const size = 512;
    const { canvas, ctx } = this.createCanvas(size, size);
    const rand = mulberry32(777);

    const planks = 6;
    const plankH = size / planks;
    const woodTones = ['#b98251', '#c48d5a', '#ae7747', '#ca9664', '#b47d4c'];

    for (let p = 0; p < planks; p++) {
      const y = p * plankH;
      ctx.fillStyle = woodTones[p % woodTones.length];
      ctx.fillRect(0, y, size, plankH);

      // Grain streaks
      for (let g = 0; g < 38; g++) {
        const gy = y + rand() * plankH;
        const alpha = 0.08 + rand() * 0.14;
        ctx.strokeStyle = rand() > 0.4 ? `rgba(98, 56, 26, ${alpha})` : `rgba(235, 195, 140, ${alpha})`;
        ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        const wave = (rand() - 0.5) * 6;
        ctx.bezierCurveTo(size * 0.33, gy + wave, size * 0.66, gy - wave, size, gy);
        ctx.stroke();
      }

      // Plank seam
      ctx.fillStyle = 'rgba(72, 42, 20, 0.55)';
      ctx.fillRect(0, y, size, 2.5);
      ctx.fillStyle = 'rgba(250, 224, 185, 0.22)';
      ctx.fillRect(0, y + 2.5, size, 1.5);

      // Staggered vertical plank joint + nail dots
      const jointX = ((p * 173 + 90) % (size - 80)) + 40;
      ctx.fillStyle = 'rgba(72, 42, 20, 0.5)';
      ctx.fillRect(jointX, y, 2, plankH);

      ctx.fillStyle = 'rgba(65, 45, 32, 0.55)';
      for (const ny of [y + 12, y + plankH - 12]) {
        ctx.beginPath();
        ctx.arc(jointX - 9, ny, 2.2, 0, Math.PI * 2);
        ctx.arc(jointX + 11, ny, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return this.registerTexture(canvas, { repeat: true, srgb: true });
  }

  private createStuccoTexture(): THREE.CanvasTexture {
    const size = 512;
    const { canvas, ctx } = this.createCanvas(size, size);
    const rand = mulberry32(9090);

    // Warm sunlit cream-terracotta plaster base
    ctx.fillStyle = '#ead8be';
    ctx.fillRect(0, 0, size, size);

    // Soft plaster blotches
    for (let i = 0; i < 90; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 20 + rand() * 48;
      const warm = rand() > 0.45;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, warm ? 'rgba(224, 188, 150, 0.25)' : 'rgba(255, 248, 232, 0.28)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle warm brick accents peeking softly through stucco
    const brickRows = 8;
    const brickCols = 4;
    const bw = size / brickCols;
    const bh = size / brickRows;
    for (let r = 0; r < brickRows; r++) {
      for (let c = 0; c < brickCols; c++) {
        if (rand() > 0.25) continue;
        const bx = c * bw + (r % 2 === 1 ? bw * 0.5 : 0);
        const by = r * bh;
        ctx.fillStyle = 'rgba(202, 134, 102, 0.16)';
        this.roundRect(ctx, bx % size, by + 4, bw * 0.85, bh * 0.72, 4);
        ctx.fill();
      }
    }

    // Fine sand grain
    for (let i = 0; i < 2000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(138, 104, 78, 0.12)' : 'rgba(255, 252, 244, 0.18)';
      ctx.fillRect(x, y, 1.8, 1.8);
    }

    return this.registerTexture(canvas, { repeat: true, srgb: true });
  }

  private createAwningTexture(
    stripeColor: string,
    creamColor: string,
    seed: number
  ): THREE.CanvasTexture {
    const size = 256;
    const { canvas, ctx } = this.createCanvas(size, size);
    const rand = mulberry32(seed);

    const stripes = 8;
    const stripeW = size / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? stripeColor : creamColor;
      ctx.fillRect(i * stripeW, 0, stripeW + 0.5, size);
    }

    // Subtle fabric weave lines
    ctx.strokeStyle = 'rgba(60, 40, 25, 0.06)';
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }

    return this.registerTexture(canvas, { repeat: true, srgb: true });
  }

  private createCalicoFurTexture(): THREE.CanvasTexture {
    const size = 512;
    const { canvas, ctx } = this.createCanvas(size, size);
    const rand = mulberry32(5555);

    // Warm cream base fur
    ctx.fillStyle = '#fff3df';
    ctx.fillRect(0, 0, size, size);

    // Ginger calico patches
    for (let i = 0; i < 16; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 38 + rand() * 68;
      const ry = 32 + rand() * 58;
      const rot = rand() * Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = rand() > 0.35 ? 'rgba(232, 134, 62, 0.85)' : 'rgba(216, 112, 48, 0.78)';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Dark caramel / espresso calico patches
    for (let i = 0; i < 9; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 24 + rand() * 44;
      const ry = 20 + rand() * 38;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = 'rgba(92, 60, 42, 0.78)';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Fine directional fur strokes for soft coat feel
    for (let i = 0; i < 2400; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 5 + rand() * 8;
      const angle = (rand() - 0.5) * 0.45;
      ctx.strokeStyle =
        rand() > 0.5 ? 'rgba(255, 250, 240, 0.25)' : 'rgba(120, 74, 42, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sin(angle) * len, y + Math.cos(angle) * len);
      ctx.stroke();
    }

    return this.registerTexture(canvas, { repeat: true, srgb: true });
  }

  private createSoftCircleTexture(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = this.createCanvas(size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(0.35, 'rgba(255, 255, 255, 0.65)');
    grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.16)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    return this.registerTexture(canvas, { repeat: false, srgb: false });
  }

  private createHeartSpriteTexture(): THREE.CanvasTexture {
    const size = 128;
    const { canvas, ctx } = this.createCanvas(size, size);
    ctx.clearRect(0, 0, size, size);

    // Soft outer glow
    const glow = ctx.createRadialGradient(64, 62, 6, 64, 64, 58);
    glow.addColorStop(0, 'rgba(255, 175, 195, 0.65)');
    glow.addColorStop(0.6, 'rgba(255, 130, 165, 0.2)');
    glow.addColorStop(1, 'rgba(255, 130, 165, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, size, size);

    // Heart path centered at (64, 66)
    ctx.save();
    ctx.translate(64, 68);
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.bezierCurveTo(-6, 22, -38, 2, -38, -18);
    ctx.bezierCurveTo(-38, -36, -16, -42, 0, -24);
    ctx.bezierCurveTo(16, -42, 38, -36, 38, -18);
    ctx.bezierCurveTo(38, 2, 6, 22, 0, 28);
    ctx.closePath();

    const fillGrad = ctx.createLinearGradient(0, -36, 0, 28);
    fillGrad.addColorStop(0, '#ffd4e0');
    fillGrad.addColorStop(0.45, '#ff7b9c');
    fillGrad.addColorStop(1, '#e84870');
    ctx.fillStyle = fillGrad;
    ctx.fill();

    // Specular highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(-15, -18, 8, 5, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    return this.registerTexture(canvas, { repeat: false, srgb: true });
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const radius = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  public dispose(): void {
    for (const tex of this.allTextures) {
      tex.dispose();
    }
    this.allTextures.length = 0;
    this.cache.clear();
  }
}
