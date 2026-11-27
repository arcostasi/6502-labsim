// ============================================================================
// CRT Renderer — presentation layer, fully decoupled from the TIA core.
//
// Consumes the TIA raw raster (one color code per visible clock) plus a 128-entry
// RGB palette LUT, and presents it as a CRT image. It never mutates emulation
// state. WebGL2 is used when available (palette LUT + beam/scanline profile in
// SOURCE-LINE space + phosphor persistence + optional composite); a Canvas 2D
// path is the documented fallback.
//
// Effect toggles let callers compare: raw raster, scanlines only, phosphor only,
// or the full pipeline — none of which alter the raster the core produced.
// ============================================================================

export interface CrtOptions {
  /** Scanline darkening strength, 0 (off) .. 1 (strong). */
  scanline: number;
  /** Beam thickness, ~0.5 (thin) .. 1.5 (fat). Governs the gaussian sigma. */
  beamThickness: number;
  /** Phosphor time constant in seconds; 0 disables persistence. */
  phosphorTau: number;
  /** Enable the fast composite-video approximation. */
  composite: boolean;
  /** Display gamma applied at the end of the pipeline. */
  gamma: number;
  /** Bypass all effects and show the nearest-sampled raw raster. */
  showRaw: boolean;
  /** Visible columns to crop from the left edge (hides the HMOVE comb region,
   *  matching how most 2600 emulators present the frame). */
  cropLeft: number;
  /** First raster row to show. The TIA raster is indexed by absolute scanline
   *  since VSYNC, so this skips the VSYNC + vertical-blank lines. */
  cropTop: number;
}

export const DEFAULT_CRT_OPTIONS: CrtOptions = {
  scanline: 0.35,
  beamThickness: 1.0,
  // Phosphor time constant. At 60 Hz a tau of one frame (~0.016 s) leaves a
  // pixel at ~35% brightness on the NEXT frame and ~12% after that, which reads
  // as smearing/trails on the 2600's high-contrast art. A short tau keeps the
  // slight glow of a CRT without visible trails.
  phosphorTau: 0.005,
  // Off by default: the approximation blends 18% of the left/right neighbours
  // into every pixel, which draws a 1-pixel halo ("shadow") beside every
  // high-contrast edge — very visible on the 2600's score digits and text.
  composite: false,
  gamma: 1.0,
  showRaw: false,
  cropLeft: 8,        // the leftmost 8 clocks are the HMOVE comb / hidden area
  cropTop: 40,        // NTSC: 3 VSYNC + 37 vertical-blank lines
};

export type CrtBackend = 'webgl2' | 'canvas2d';

const VERT_SRC = `#version 300 es
precision highp float;
// Fullscreen triangle; no attributes needed. vUv is in GL bottom-left origin
// space (matches both the default framebuffer and FBO textures), so the effect
// and blit passes share one convention and never double-flip. The source
// raster (row 0 = top) is flipped ONCE, at sampling time, in the effect shader.
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Effect pass: palette lookup + composite + beam profile + phosphor + gamma.
const FRAG_SRC = `#version 300 es
precision highp float;
precision highp int;
in vec2 vUv;
out vec4 fragColor;

uniform highp usampler2D uRaw;   // R8UI color codes, size = uSrcSize
uniform sampler2D uPalette;      // 128x1 RGB palette LUT (sRGB)
uniform sampler2D uHistory;      // previous presented frame (linear RGB)
uniform vec2 uSrcSize;           // visible raster size (w, h)
uniform float uScanline;
uniform float uBeam;
uniform float uComposite;
uniform float uGamma;
uniform float uDecay;            // phosphor decay factor for this dt (0..1)
uniform float uShowRaw;
uniform float uCropLeft;         // columns cropped from the left edge
uniform float uRowsPerLine;      // physical rows per source scanline

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c)   { return pow(c, vec3(1.0 / 2.2)); }

vec3 sampleCode(int x, int y) {
  x = clamp(x, 0, int(uSrcSize.x) - 1);
  y = clamp(y, 0, int(uSrcSize.y) - 1);
  uint code = texelFetch(uRaw, ivec2(x, y), 0).r;
  int idx = int(code >> 1u);           // color code bit 0 unused
  return texelFetch(uPalette, ivec2(idx, 0), 0).rgb;
}

void main() {
  // Full-width 1:1 mapping (NO horizontal rescale) so playfield, sprites and
  // ball keep their exact relative positions. The left comb region is simply
  // MASKED to black below, which hides the artifact without shifting anything.
  int sx = int(vUv.x * uSrcSize.x);
  // Source raster has row 0 at the top; vUv is bottom-origin, so flip here only.
  float srcLine = (1.0 - vUv.y) * uSrcSize.y;
  int sy = int(srcLine);

  if (float(sx) < uCropLeft) { fragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

  // Nearest-sampled logical pixel (never bilinear on the raster itself).
  vec3 rgb = sampleCode(sx, sy);

  if (uShowRaw > 0.5) {
    fragColor = vec4(rgb, 1.0);
    return;
  }

  // Fast composite: a light horizontal chroma bleed toward neighbours.
  if (uComposite > 0.5) {
    vec3 l = sampleCode(sx - 1, sy);
    vec3 r = sampleCode(sx + 1, sy);
    rgb = mix(rgb, (l + r) * 0.5, 0.18);
  }

  vec3 lin = toLinear(rgb);

  // Beam / scanline profile computed in SOURCE-LINE space (stable on resize).
  // Gaussian around the line centre; width AA'd against the pixel footprint.
  float dist = fract(srcLine) - 0.5;
  float sigma = 0.22 * uBeam;
  float aa = max(fwidth(srcLine), 1e-4);
  float beam = exp(-(dist * dist) / (2.0 * sigma * sigma));
  // A scanline pattern needs at least ~2 physical rows per source line to be
  // representable; below that it degenerates into moire/shimmer, so fade the
  // modulation out smoothly instead of drawing an aliased pattern.
  float resFade = smoothstep(1.0, 2.0, uRowsPerLine);
  beam = mix(1.0, beam, clamp(uScanline, 0.0, 1.0) * resFade);
  // Extra safety: fade further if the source line is undersampled at this pixel.
  beam = mix(beam, 1.0, clamp(aa - 0.5, 0.0, 1.0));
  lin *= beam;

  // Phosphor persistence in LINEAR space (never a fixed 50% blend).
  vec3 hist = toLinear(texture(uHistory, vUv).rgb);
  lin = max(lin, hist * uDecay);

  vec3 outc = toSrgb(lin);
  if (abs(uGamma - 1.0) > 0.001) outc = pow(outc, vec3(1.0 / uGamma));
  fragColor = vec4(outc, 1.0);
}`;

// Blit pass: copy a texture to the destination framebuffer.
const BLIT_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
void main() { fragColor = texture(uTex, vUv); }`;

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`CRT shader compile failed: ${log}`);
  }
  return sh;
}

function link(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`CRT program link failed: ${log}`);
  }
  return p;
}

export class CrtRenderer {
  readonly backend: CrtBackend;
  private readonly canvas: HTMLCanvasElement;

  // WebGL2 resources
  private gl: WebGL2RenderingContext | null = null;
  private effectProg: WebGLProgram | null = null;
  private blitProg: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private rawTex: WebGLTexture | null = null;
  private paletteTex: WebGLTexture | null = null;
  private historyTex: WebGLTexture | null = null;
  private currentTex: WebGLTexture | null = null;
  private fbo: WebGLFramebuffer | null = null;
  private fboW = 0;
  private fboH = 0;
  private paletteBuf = new Uint8Array(128 * 3);

  // Canvas 2D fallback resources
  private ctx2d: CanvasRenderingContext2D | null = null;
  private img: ImageData | null = null;

  // Fixed number of scanlines the display window shows, set by fitTo(). This is
  // a property of the TV standard, NEVER of the current frame: tying it to the
  // per-frame line count would resize the canvas whenever a game switches
  // kernel (e.g. Pitfall! while jumping), which reads as the picture zooming.
  private presentLines = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false });
    if (gl) {
      try {
        this.initGL(gl);
        this.gl = gl;
        this.backend = 'webgl2';
        return;
      } catch {
        this.gl = null; // fall through to Canvas 2D
      }
    }
    this.ctx2d = canvas.getContext('2d');
    this.ctx2d && (this.ctx2d.imageSmoothingEnabled = false);
    this.backend = 'canvas2d';
  }

  private initGL(gl: WebGL2RenderingContext) {
    this.effectProg = link(gl, VERT_SRC, FRAG_SRC);
    this.blitProg = link(gl, VERT_SRC, BLIT_FRAG_SRC);
    this.vao = gl.createVertexArray();
    this.rawTex = this.newTex(gl, gl.NEAREST);
    this.paletteTex = this.newTex(gl, gl.NEAREST);
    this.historyTex = this.newTex(gl, gl.LINEAR);
    this.currentTex = this.newTex(gl, gl.LINEAR);
    this.fbo = gl.createFramebuffer();
  }

  private newTex(gl: WebGL2RenderingContext, filter: number): WebGLTexture {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  /**
   * Size the canvas so that every source scanline maps to an EXACT integer
   * number of physical rows.
   *
   * A fractional rows-per-line (e.g. 193 lines into 768 rows = 3.98) makes the
   * beam profile beat against the pixel grid: some lines get 4 rows and others
   * 3, so horizontal bands visibly thicken and thin as content moves. Locking
   * the backing height to `srcHeight * k` makes the scanline pattern perfectly
   * periodic and stable at any canvas size. The CSS box is then derived from
   * the backing buffer (÷dpr) so the browser performs no extra rescale, and
   * the width follows the 4:3 aspect — aspect correction stays in the renderer,
   * never in the raster.
   *
   * @param requestedCssHeight desired on-screen height in CSS pixels
   * @param dpr                devicePixelRatio
   * @param presentLines       scanlines the window shows (TV-standard constant)
   */
  fitTo(requestedCssHeight: number, dpr: number, presentLines: number) {
    const src = Math.max(1, Math.trunc(presentLines));
    this.presentLines = src;
    const rowsPerLine = Math.max(1, Math.round((requestedCssHeight * dpr) / src));
    const backingH = src * rowsPerLine;
    const cssH = backingH / dpr;
    const cssW = Math.round(cssH * (4 / 3));
    const backingW = Math.max(1, Math.round(cssW * dpr));

    if (this.canvas.width !== backingW) this.canvas.width = backingW;
    if (this.canvas.height !== backingH) this.canvas.height = backingH;
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
  }

  private ensureFbo(gl: WebGL2RenderingContext, w: number, h: number) {
    if (this.fboW === w && this.fboH === h) return;
    for (const tex of [this.historyTex, this.currentTex]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    this.fboW = w;
    this.fboH = h;
  }

  private uploadPalette(gl: WebGL2RenderingContext, palette: Uint32Array) {
    for (let i = 0; i < 128; i++) {
      const rgb = palette[i] ?? 0;
      this.paletteBuf[i * 3] = (rgb >> 16) & 0xFF;
      this.paletteBuf[i * 3 + 1] = (rgb >> 8) & 0xFF;
      this.paletteBuf[i * 3 + 2] = rgb & 0xFF;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, 128, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, this.paletteBuf);
  }

  /**
   * Present one frame.
   * @param raw     raw color-code buffer (row-major, length >= width*height)
   * @param width   visible raster width (160)
   * @param height  visible raster height for this frame (variable)
   * @param palette 128-entry RGB LUT (0x00RRGGBB)
   * @param opts    effect options
   * @param dt      seconds since previous frame (for phosphor decay)
   */
  render(raw: Uint8Array, width: number, height: number, palette: Uint32Array, opts: CrtOptions, dt: number) {
    if (width <= 0 || height <= 0) return;
    // Present the fixed window height (set by fitTo), never the frame's own line
    // count: extra lines are cropped and missing ones read as black, so the
    // picture never shifts or rescales when a game changes its line count.
    // The window starts at cropTop, skipping the VSYNC/vertical-blank rows of
    // the absolute-scanline raster.
    const totalRows = Math.floor(raw.length / width);
    const top = Math.max(0, Math.min(opts.cropTop, Math.max(0, totalRows - 1)));
    const h = Math.min(this.presentLines || height, totalRows - top);
    if (h <= 0) return;
    const view = raw.subarray(top * width, (top + h) * width);
    if (this.gl) this.renderGL(this.gl, view, width, h, palette, opts, dt);
    else this.renderCanvas2D(view, width, h, palette, opts);
  }

  private renderGL(
    gl: WebGL2RenderingContext, raw: Uint8Array, width: number, height: number,
    palette: Uint32Array, opts: CrtOptions, dt: number,
  ) {
    const dstW = this.canvas.width;
    const dstH = this.canvas.height;
    this.ensureFbo(gl, dstW, dstH);

    // Upload the raw raster as an R8UI texture (exact integer color codes).
    gl.bindTexture(gl.TEXTURE_2D, this.rawTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8UI, width, height, 0, gl.RED_INTEGER,
      gl.UNSIGNED_BYTE, raw.subarray(0, width * height));
    this.uploadPalette(gl, palette);

    const decay = opts.phosphorTau > 0 ? Math.exp(-dt / opts.phosphorTau) : 0;

    // --- Pass A: effect into currentTex (reads historyTex) ---
    gl.bindVertexArray(this.vao);
    gl.useProgram(this.effectProg);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.currentTex, 0);
    gl.viewport(0, 0, dstW, dstH);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.rawTex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.paletteTex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.historyTex);

    const P = this.effectProg!;
    gl.uniform1i(gl.getUniformLocation(P, 'uRaw'), 0);
    gl.uniform1i(gl.getUniformLocation(P, 'uPalette'), 1);
    gl.uniform1i(gl.getUniformLocation(P, 'uHistory'), 2);
    gl.uniform2f(gl.getUniformLocation(P, 'uSrcSize'), width, height);
    gl.uniform1f(gl.getUniformLocation(P, 'uScanline'), opts.scanline);
    gl.uniform1f(gl.getUniformLocation(P, 'uBeam'), opts.beamThickness);
    gl.uniform1f(gl.getUniformLocation(P, 'uComposite'), opts.composite ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(P, 'uGamma'), opts.gamma);
    gl.uniform1f(gl.getUniformLocation(P, 'uDecay'), decay);
    gl.uniform1f(gl.getUniformLocation(P, 'uShowRaw'), opts.showRaw ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(P, 'uCropLeft'), Math.max(0, opts.cropLeft));
    gl.uniform1f(gl.getUniformLocation(P, 'uRowsPerLine'), dstH / height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // --- Pass B: blit currentTex to the screen ---
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.blitProg);
    gl.viewport(0, 0, dstW, dstH);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.currentTex);
    gl.uniform1i(gl.getUniformLocation(this.blitProg!, 'uTex'), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Swap history <- current for next frame's phosphor.
    const tmp = this.historyTex;
    this.historyTex = this.currentTex;
    this.currentTex = tmp;
  }

  // Canvas 2D fallback: palette-convert at native resolution then upscale with
  // nearest-neighbour. Scanlines are approximated in source-line space by
  // darkening odd sub-rows only when the output has >=2 physical rows per line.
  private renderCanvas2D(raw: Uint8Array, width: number, height: number, palette: Uint32Array, opts: CrtOptions) {
    const ctx = this.ctx2d;
    if (!ctx) return;
    if (!this.img || this.img.width !== width || this.img.height !== height) {
      this.img = ctx.createImageData(width, height);
    }
    const data = this.img.data;
    for (let i = 0; i < width * height; i++) {
      const rgb = palette[(raw[i] >> 1) & 0x7F] ?? 0;
      const o = i * 4;
      data[o] = (rgb >> 16) & 0xFF;
      data[o + 1] = (rgb >> 8) & 0xFF;
      data[o + 2] = rgb & 0xFF;
      data[o + 3] = 255;
    }
    // Draw to an offscreen-sized area then scale via drawImage for crisp pixels.
    const dstW = this.canvas.width;
    const dstH = this.canvas.height;
    ctx.imageSmoothingEnabled = false;
    // Put native image at top-left, then scale it over the whole canvas.
    ctx.clearRect(0, 0, dstW, dstH);
    // Use createImageBitmap-free path: temporarily paint then scale via putImageData
    // is not scalable; instead paint into a scratch canvas.
    const scratch = this.getScratch(width, height);
    scratch.ctx.putImageData(this.img, 0, 0);
    // Full-width draw (no horizontal rescale) to preserve positions...
    ctx.drawImage(scratch.canvas, 0, 0, width, height, 0, 0, dstW, dstH);
    // ...then mask the left comb region to match the WebGL path.
    const cl = Math.max(0, Math.min(opts.cropLeft, width - 1));
    if (cl > 0) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, Math.round((cl / width) * dstW), dstH);
    }

    if (!opts.showRaw && opts.scanline > 0) {
      const rowsPerLine = dstH / height;
      if (rowsPerLine >= 2) {
        ctx.globalAlpha = Math.min(0.6, opts.scanline);
        ctx.fillStyle = '#000';
        const lineH = dstH / height;
        for (let y = 0; y < height; y++) {
          ctx.fillRect(0, Math.round(y * lineH + lineH * 0.6), dstW, Math.max(1, lineH * 0.4));
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  private scratch?: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
  private getScratch(w: number, h: number) {
    if (!this.scratch) {
      const c = document.createElement('canvas');
      this.scratch = { canvas: c, ctx: c.getContext('2d')! };
    }
    if (this.scratch.canvas.width !== w) this.scratch.canvas.width = w;
    if (this.scratch.canvas.height !== h) this.scratch.canvas.height = h;
    return this.scratch;
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    gl.deleteProgram(this.effectProg);
    gl.deleteProgram(this.blitProg);
    gl.deleteVertexArray(this.vao);
    for (const t of [this.rawTex, this.paletteTex, this.historyTex, this.currentTex]) gl.deleteTexture(t);
    gl.deleteFramebuffer(this.fbo);
  }
}
