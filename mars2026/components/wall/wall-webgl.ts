import { supabaseRenderUrl, type WallPoster } from "@/lib/wall";
import type { WallQuad } from "@/lib/wall-geometry";

type GL = WebGL2RenderingContext | WebGLRenderingContext;

type TextureSlot = {
  state: "idle" | "loading" | "queued" | "ready" | "error";
  texture: WebGLTexture | null;
  pendingImage: HTMLImageElement | null;
  src: string;
  loadedAt: number;
  lastUsed: number;
  isLookahead: boolean;
  priority: boolean;
};

type DrawBatch = {
  textures: WebGLTexture[];
  offset: number;
  count: number;
};

const FLOATS_PER_VERTEX = 10; // x, y, w, u, v, brightness, mix, texSlot, light, alpha
const VERTICES_PER_QUAD = 6;
const FLOATS_PER_QUAD = FLOATS_PER_VERTEX * VERTICES_PER_QUAD;
const MAX_TEX_UNITS = 8;
const MAX_RESIDENT_TEXTURES = 96;
const MAX_UPLOADS_PER_FRAME = 2;
const MAX_LOOKAHEAD_INFLIGHT = 4;
const FADE_MS = 180;

// Match --ink (#0b0b0b) and .tile (#171717) on the dark studio wall.
const BG_LEVEL = 11 / 255;

// Posters fade into the same function that paints the backdrop, so distant
// ones dissolve into the water instead of showing up as flat rectangles.
const WATER_GLSL = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 u_pixels;
uniform float u_water;
uniform vec3 u_shafts;

vec3 backdrop() {
  vec3 ink = vec3(11.0 / 255.0);
  if (u_water <= 0.0) return ink;
  vec2 p = gl_FragCoord.xy / u_pixels;
  vec3 water = mix(vec3(0.014, 0.058, 0.088), vec3(0.040, 0.215, 0.245), pow(p.y, 1.5));
  // Light slanting down from the surface, shifting as the camera moves.
  float x = (p.x - 0.5) * u_pixels.x / u_pixels.y + (p.y - 1.0) * 0.45;
  float rays = sin(x * 5.0 + u_shafts.x) + sin(x * 8.7 + u_shafts.y) * 0.7
    + sin(x * 14.3 + u_shafts.z) * 0.4;
  rays = smoothstep(-0.2, 1.9, rays) * p.y * p.y;
  water += vec3(0.035, 0.130, 0.135) * rays;
  // Dither, since dark gradients show visible bands at 8 bits per channel.
  vec2 cell = mod(gl_FragCoord.xy, 64.0);
  float noise = fract(52.9829189 * fract(dot(cell, vec2(0.06711056, 0.00583715))));
  water += (noise - 0.5) / 255.0;
  return mix(ink, water, u_water);
}
`;

const WATER_VERT = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const WATER_FRAG = `${WATER_GLSL}
void main() {
  gl_FragColor = vec4(backdrop(), 1.0);
}
`;

// Values of the mix attribute that select a scenery sprite over a poster.
const MIX_FISH = 2;
const MIX_SPECK = 3;
const FISH_SLOT = -1;

const TILE_VERT = `
attribute vec2 a_pos;
attribute float a_w;
attribute vec2 a_uv;
attribute float a_brightness;
attribute float a_mix;
attribute float a_texSlot;
attribute vec2 a_fade;

uniform vec2 u_resolution;

varying vec2 v_uv;
varying float v_brightness;
varying float v_mix;
varying float v_texSlot;
varying vec2 v_fade;

void main() {
  vec2 ndc = vec2(
    (a_pos.x / u_resolution.x) * 2.0 - 1.0,
    1.0 - (a_pos.y / u_resolution.y) * 2.0
  );
  gl_Position = vec4(ndc * a_w, 0.0, a_w);
  v_uv = a_uv;
  v_brightness = a_brightness;
  v_mix = a_mix;
  v_texSlot = a_texSlot;
  v_fade = a_fade;
}
`;

const TILE_FRAG = `${WATER_GLSL}
uniform sampler2D u_tex[8];

varying vec2 v_uv;
varying float v_brightness;
varying float v_mix;
varying float v_texSlot;
varying vec2 v_fade;

const vec3 PLACEHOLDER = vec3(23.0 / 255.0);

vec4 sampleSlot(int idx, vec2 uv) {
  if (idx == 0) return texture2D(u_tex[0], uv);
  if (idx == 1) return texture2D(u_tex[1], uv);
  if (idx == 2) return texture2D(u_tex[2], uv);
  if (idx == 3) return texture2D(u_tex[3], uv);
  if (idx == 4) return texture2D(u_tex[4], uv);
  if (idx == 5) return texture2D(u_tex[5], uv);
  if (idx == 6) return texture2D(u_tex[6], uv);
  return texture2D(u_tex[7], uv);
}

void main() {
  if (v_mix > 2.5) {
    float d = length(v_uv - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.25, 1.0, d)) * v_fade.y;
    gl_FragColor = vec4(vec3(0.62, 0.86, 0.86) * a, a);
    return;
  }
  if (v_mix > 1.5) {
    vec4 fish = sampleSlot(int(v_texSlot + 0.5), v_uv);
    float a = fish.a * v_fade.y;
    gl_FragColor = vec4(mix(backdrop(), fish.rgb, v_fade.x) * a, a);
    return;
  }
  vec3 color = PLACEHOLDER;
  if (v_mix > 0.001) {
    vec4 texel = sampleSlot(int(v_texSlot + 0.5), v_uv);
    color = mix(PLACEHOLDER, texel.rgb, texel.a * v_mix);
  }
  color = mix(backdrop(), color * v_brightness, v_fade.x);
  // Premultiplied alpha, blended only when a frame has translucent posters.
  gl_FragColor = vec4(color * v_fade.y, v_fade.y);
}
`;

function compileShader(gl: GL, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(gl: GL, vertSource: string, fragSource: string) {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSource);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
  if (!vert || !frag) {
    if (vert) gl.deleteShader(vert);
    if (frag) gl.deleteShader(frag);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    return null;
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

function isPowerOfTwo(n: number) {
  return n > 0 && (n & (n - 1)) === 0;
}

function selectThumbUrl(poster: WallPoster) {
  const primary = poster.thumbnail ?? poster.preview;
  if (!primary) return "";
  if (!poster.thumbnail) return primary;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const isPhone = window.innerWidth <= 760;
  const size = isPhone ? (dpr >= 1.5 ? 360 : 280) : dpr >= 1.5 ? 480 : 360;
  return supabaseRenderUrl(poster.thumbnail, size, 72);
}

export type WaterScene = {
  amount: number; // 0 is the plain wall background, 1 is full water
  x: number;
  z: number;
};

export type WallRenderer = {
  resize: (width: number, height: number) => void;
  render: (
    quads: readonly WallQuad[],
    width: number,
    height: number,
    hoveredKey: string | null,
    hoverAmount: number,
    reduceMotion: boolean,
    water: WaterScene,
  ) => boolean;
  setFish: (sprite: HTMLCanvasElement) => void;
  prefetch: (indices: readonly number[]) => boolean;
  getSource: (index: number) => string;
  destroy: () => void;
};

export function createWallWebGL(
  canvas: HTMLCanvasElement,
  posters: readonly WallPoster[],
  onMeasure: (index: number, aspect: number) => void,
  onTextureReady: () => void,
): WallRenderer | null {
  const options: WebGLContextAttributes = {
    alpha: false,
    antialias: true,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
    preserveDrawingBuffer: false,
  };

  let isWebGL2 = true;
  let gl: GL | null = canvas.getContext("webgl2", options);
  if (!gl) {
    isWebGL2 = false;
    gl = canvas.getContext("webgl", options);
  }
  if (!gl) return null;

  let tileProgram: WebGLProgram | null = null;
  let tileBuffer: WebGLBuffer | null = null;
  let waterProgram: WebGLProgram | null = null;
  let waterBuffer: WebGLBuffer | null = null;
  let fishTexture: WebGLTexture | null = null;
  let fishSprite: HTMLCanvasElement | null = null;
  let vao: WebGLVertexArrayObject | null = null;
  let fallbackTexture: WebGLTexture | null = null;
  let anisoExt: EXT_texture_filter_anisotropic | null = null;
  let maxAniso = 1;
  let batchTexLimit = MAX_TEX_UNITS;

  let aPos = -1;
  let aW = -1;
  let aUv = -1;
  let aBrightness = -1;
  let aMix = -1;
  let aTexSlot = -1;
  let aFade = -1;
  let uResolution: WebGLUniformLocation | null = null;
  let uTex: WebGLUniformLocation | null = null;

  let destroyed = false;
  let contextLost = false;
  let frameCounter = 0;
  let pixelWidth = 0;
  let pixelHeight = 0;
  let vertexCapacity = 256;
  let vertices = new Float32Array(vertexCapacity * FLOATS_PER_QUAD);
  let lookaheadInFlight = 0;
  let priorityInFlight = 0;
  const uploadQueue: number[] = [];

  const slots: TextureSlot[] = posters.map((poster) => ({
    state: "idle",
    texture: null,
    pendingImage: null,
    src: selectThumbUrl(poster),
    loadedAt: 0,
    lastUsed: 0,
    isLookahead: false,
    priority: false,
  }));

  function bindVertexAttributes() {
    if (!gl) return;
    const stride = FLOATS_PER_VERTEX * 4;
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(aW);
    gl.vertexAttribPointer(aW, 1, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(aBrightness);
    gl.vertexAttribPointer(aBrightness, 1, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(aMix);
    gl.vertexAttribPointer(aMix, 1, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(aTexSlot);
    gl.vertexAttribPointer(aTexSlot, 1, gl.FLOAT, false, stride, 28);
    gl.enableVertexAttribArray(aFade);
    gl.vertexAttribPointer(aFade, 2, gl.FLOAT, false, stride, 32);
  }

  function initGL(): boolean {
    if (!gl) return false;
    tileProgram = linkProgram(gl, TILE_VERT, TILE_FRAG);
    waterProgram = linkProgram(gl, WATER_VERT, WATER_FRAG);
    if (!tileProgram || !waterProgram) return false;
    fishTexture = null;

    aPos = gl.getAttribLocation(tileProgram, "a_pos");
    aW = gl.getAttribLocation(tileProgram, "a_w");
    aUv = gl.getAttribLocation(tileProgram, "a_uv");
    aBrightness = gl.getAttribLocation(tileProgram, "a_brightness");
    aMix = gl.getAttribLocation(tileProgram, "a_mix");
    aTexSlot = gl.getAttribLocation(tileProgram, "a_texSlot");
    aFade = gl.getAttribLocation(tileProgram, "a_fade");
    uResolution = gl.getUniformLocation(tileProgram, "u_resolution");
    uTex = gl.getUniformLocation(tileProgram, "u_tex");

    const maxUnits = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) || 8;
    batchTexLimit = Math.max(1, Math.min(MAX_TEX_UNITS, maxUnits));

    tileBuffer = gl.createBuffer();
    fallbackTexture = gl.createTexture();
    if (!tileBuffer || !fallbackTexture) return false;

    // One oversized triangle covers the screen for the backdrop.
    waterBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, waterBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );

    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);

    if (isWebGL2) {
      const gl2 = gl as WebGL2RenderingContext;
      vao = gl2.createVertexArray();
      if (vao) {
        gl2.bindVertexArray(vao);
        bindVertexAttributes();
        gl2.bindVertexArray(null);
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, fallbackTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([23, 23, 23, 255]),
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    // Pre-bind every sampler unit in u_tex[0..7] to a valid texture so strict
    // WebGL validators never see an incomplete texture on unused units.
    for (let u = 0; u < MAX_TEX_UNITS; u++) {
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(gl.TEXTURE_2D, fallbackTexture);
    }
    gl.activeTexture(gl.TEXTURE0);

    gl.useProgram(tileProgram);
    gl.uniform1iv(uTex, [0, 1, 2, 3, 4, 5, 6, 7]);

    anisoExt =
      gl.getExtension("EXT_texture_filter_anisotropic") ||
      gl.getExtension("MOZ_EXT_texture_filter_anisotropic") ||
      gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic");
    maxAniso = anisoExt
      ? Math.min(4, gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
      : 1;

    gl.clearColor(BG_LEVEL, BG_LEVEL, BG_LEVEL, 1);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  if (!initGL()) {
    destroy();
    return null;
  }

  function evictIfNeeded() {
    if (!gl || contextLost) return;
    let resident = 0;
    let oldestIndex = -1;
    let oldestFrame = Infinity;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot.texture) {
        resident++;
        if (slot.lastUsed < oldestFrame) {
          oldestFrame = slot.lastUsed;
          oldestIndex = i;
        }
      }
    }
    // Drift can show more prints than the budget. Evicting one that is on
    // screen would only download it again on the next frame.
    if (
      resident >= MAX_RESIDENT_TEXTURES &&
      oldestIndex !== -1 &&
      oldestFrame < frameCounter
    ) {
      const victim = slots[oldestIndex];
      if (victim.texture) {
        gl.deleteTexture(victim.texture);
        victim.texture = null;
      }
      victim.pendingImage = null;
      victim.state = "idle";
    }
  }

  function uploadTexture(index: number, img: HTMLImageElement) {
    if (!gl || destroyed || contextLost) return;
    const slot = slots[index];
    if (!slot) return;
    evictIfNeeded();

    const tex = gl.createTexture();
    if (!tex) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const canMipmap =
      isWebGL2 ||
      (isPowerOfTwo(img.naturalWidth) && isPowerOfTwo(img.naturalHeight));
    if (canMipmap) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR,
      );
      if (anisoExt && maxAniso > 1) {
        gl.texParameterf(
          gl.TEXTURE_2D,
          anisoExt.TEXTURE_MAX_ANISOTROPY_EXT,
          maxAniso,
        );
      }
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }

    if (slot.texture) gl.deleteTexture(slot.texture);
    slot.texture = tex;
    slot.pendingImage = null;
    slot.state = "ready";
    slot.loadedAt = performance.now();
  }

  function ensureLoaded(index: number, priority: boolean, lookahead: boolean) {
    const slot = slots[index];
    const poster = posters[index];
    if (!slot || !poster) return;
    if (slot.state !== "idle") {
      if (priority) slot.priority = true;
      return;
    }
    const primary = selectThumbUrl(poster);
    if (!primary) {
      slot.state = "error";
      return;
    }

    slot.state = "loading";
    slot.src = primary;
    slot.isLookahead = lookahead;
    slot.priority = priority;
    if (lookahead) lookaheadInFlight++;
    if (priority) priorityInFlight++;

    let settled = false;
    const releaseCounters = () => {
      if (settled) return;
      settled = true;
      if (slot.isLookahead) {
        lookaheadInFlight = Math.max(0, lookaheadInFlight - 1);
        slot.isLookahead = false;
      }
      if (priority) {
        priorityInFlight = Math.max(0, priorityInFlight - 1);
      }
    };

    const loadUrl = (url: string, allowFallback: boolean) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      if (priority && "fetchPriority" in img) {
        (img as HTMLImageElement & { fetchPriority: string }).fetchPriority =
          "high";
      } else if (lookahead && "fetchPriority" in img) {
        (img as HTMLImageElement & { fetchPriority: string }).fetchPriority =
          "low";
      }
      img.onload = () => {
        if (destroyed) {
          releaseCounters();
          return;
        }
        const aspect =
          img.naturalWidth && img.naturalHeight
            ? img.naturalWidth / img.naturalHeight
            : 0;
        if (aspect > 0) onMeasure(index, aspect);

        const finish = () => {
          releaseCounters();
          if (destroyed) return;
          slot.src = img.currentSrc || url;
          if (contextLost) {
            slot.state = "idle";
            return;
          }
          slot.pendingImage = img;
          slot.state = "queued";
          uploadQueue.push(index);
          onTextureReady();
        };

        if (typeof img.decode === "function") {
          img.decode().then(finish, finish);
        } else {
          finish();
        }
      };
      img.onerror = () => {
        if (destroyed) {
          releaseCounters();
          return;
        }
        if (allowFallback && poster.preview && poster.preview !== url) {
          slot.src = poster.preview;
          loadUrl(poster.preview, false);
        } else {
          releaseCounters();
          slot.state = "error";
        }
      };
      img.src = url;
    };

    loadUrl(primary, true);
  }

  function drainUploadQueue(
    visibleSet: Set<number>,
    prioritySet: Set<number>,
  ) {
    let uploaded = 0;
    while (uploadQueue.length > 0 && uploaded < MAX_UPLOADS_PER_FRAME) {
      // Pick visible priority posters first, then other visible posters, then lookahead.
      let pick = 0;
      let bestRank = 3;
      for (let i = 0; i < uploadQueue.length; i++) {
        const idx = uploadQueue[i];
        const rank = prioritySet.has(idx) ? 0 : visibleSet.has(idx) ? 1 : 2;
        if (rank < bestRank) {
          bestRank = rank;
          pick = i;
          if (rank === 0) break;
        }
      }
      const index = uploadQueue.splice(pick, 1)[0];
      const slot = slots[index];
      if (!slot || slot.state !== "queued" || !slot.pendingImage) continue;
      uploadTexture(index, slot.pendingImage);
      uploaded++;
    }
  }

  function handleContextLost(event: Event) {
    event.preventDefault();
    contextLost = true;
    uploadQueue.length = 0;
    vao = null;
    fishTexture = null;
    for (const slot of slots) {
      slot.texture = null;
      slot.pendingImage = null;
      if (slot.state !== "error") {
        slot.state = "idle";
      }
    }
  }

  function handleContextRestored() {
    if (destroyed) return;
    contextLost = false;
    if (!initGL()) return;
    if (pixelWidth > 0 && pixelHeight > 0 && gl) {
      gl.viewport(0, 0, pixelWidth, pixelHeight);
    }
    onTextureReady();
  }

  canvas.addEventListener("webglcontextlost", handleContextLost);
  canvas.addEventListener("webglcontextrestored", handleContextRestored);

  function resize(width: number, height: number) {
    if (!gl || destroyed || width <= 0 || height <= 0) return;
    // Cap DPR at 2x to halve fragment work on 3x phones with no visible loss on thumbnails.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.max(1, Math.round(width * dpr));
    const nextH = Math.max(1, Math.round(height * dpr));
    if (nextW === pixelWidth && nextH === pixelHeight) return;
    pixelWidth = nextW;
    pixelHeight = nextH;
    canvas.width = nextW;
    canvas.height = nextH;
    if (!contextLost) {
      gl.viewport(0, 0, nextW, nextH);
    }
  }

  function writeQuad(
    offset: number,
    q: WallQuad,
    brightness: number,
    mix: number,
    texSlot: number,
    scale: number,
  ) {
    let { x0, x1, y0L, y1L, y0R, y1R } = q;
    if (scale !== 1) {
      const mx = (x0 + x1) * 0.5;
      const my = (y0L + y1L + y0R + y1R) * 0.25;
      x0 = mx + (x0 - mx) * scale;
      x1 = mx + (x1 - mx) * scale;
      y0L = my + (y0L - my) * scale;
      y1L = my + (y1L - my) * scale;
      y0R = my + (y0R - my) * scale;
      y1R = my + (y1R - my) * scale;
    }

    const { wL, wR, light = 1, alpha = 1 } = q;
    let p = offset;
    // Triangle 1: TL, TR, BL
    vertices[p++] = x0;
    vertices[p++] = y0L;
    vertices[p++] = wL;
    vertices[p++] = 0;
    vertices[p++] = 0;
    vertices[p++] = brightness;
    vertices[p++] = mix;
    vertices[p++] = texSlot;
    vertices[p++] = light;
    vertices[p++] = alpha;

    vertices[p++] = x1;
    vertices[p++] = y0R;
    vertices[p++] = wR;
    vertices[p++] = 1;
    vertices[p++] = 0;
    vertices[p++] = brightness;
    vertices[p++] = mix;
    vertices[p++] = texSlot;
    vertices[p++] = light;
    vertices[p++] = alpha;

    vertices[p++] = x0;
    vertices[p++] = y1L;
    vertices[p++] = wL;
    vertices[p++] = 0;
    vertices[p++] = 1;
    vertices[p++] = brightness;
    vertices[p++] = mix;
    vertices[p++] = texSlot;
    vertices[p++] = light;
    vertices[p++] = alpha;

    // Triangle 2: BL, TR, BR
    vertices[p++] = x0;
    vertices[p++] = y1L;
    vertices[p++] = wL;
    vertices[p++] = 0;
    vertices[p++] = 1;
    vertices[p++] = brightness;
    vertices[p++] = mix;
    vertices[p++] = texSlot;
    vertices[p++] = light;
    vertices[p++] = alpha;

    vertices[p++] = x1;
    vertices[p++] = y0R;
    vertices[p++] = wR;
    vertices[p++] = 1;
    vertices[p++] = 0;
    vertices[p++] = brightness;
    vertices[p++] = mix;
    vertices[p++] = texSlot;
    vertices[p++] = light;
    vertices[p++] = alpha;

    vertices[p++] = x1;
    vertices[p++] = y1R;
    vertices[p++] = wR;
    vertices[p++] = 1;
    vertices[p++] = 1;
    vertices[p++] = brightness;
    vertices[p++] = mix;
    vertices[p++] = texSlot;
    vertices[p++] = light;
    vertices[p++] = alpha;
  }

  function ensureVertexCapacity(quadCount: number) {
    if (!gl || quadCount <= vertexCapacity) return;
    while (vertexCapacity < quadCount) vertexCapacity *= 2;
    vertices = new Float32Array(vertexCapacity * FLOATS_PER_QUAD);
    gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  }

  function uploadFish() {
    if (!gl || !fishSprite) return;
    gl.activeTexture(gl.TEXTURE0);
    if (!fishTexture) {
      fishTexture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, fishTexture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    gl.bindTexture(gl.TEXTURE_2D, fishTexture);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      fishSprite,
    );
    fishSprite = null;
  }

  function setWaterUniforms(program: WebGLProgram, water: WaterScene) {
    if (!gl) return;
    // Wrap the phases here so shader precision survives long trips.
    const phase = (n: number) => n % (Math.PI * 2);
    gl.uniform2f(
      gl.getUniformLocation(program, "u_pixels"),
      pixelWidth,
      pixelHeight,
    );
    gl.uniform1f(gl.getUniformLocation(program, "u_water"), water.amount);
    gl.uniform3f(
      gl.getUniformLocation(program, "u_shafts"),
      phase(water.x * 0.16 + water.z * 0.3),
      phase(water.x * 0.3 - water.z * 0.42 + 2),
      phase(water.x * 0.5 + water.z * 0.55 + 4),
    );
  }

  const visibleSet = new Set<number>();
  const prioritySet = new Set<number>();
  const batches: DrawBatch[] = [];
  const batchSlotByPoster = new Map<number, number>();

  function render(
    quads: readonly WallQuad[],
    width: number,
    height: number,
    hoveredKey: string | null,
    hoverAmount: number,
    reduceMotion: boolean,
    water: WaterScene,
  ): boolean {
    if (!gl || destroyed || contextLost || !tileProgram || !fallbackTexture) {
      return false;
    }

    frameCounter++;
    visibleSet.clear();
    prioritySet.clear();

    for (let i = 0; i < quads.length; i++) {
      const q = quads[i];
      if (q.sprite) continue;
      visibleSet.add(q.index);
      if (q.priority) prioritySet.add(q.index);
      const slot = slots[q.index];
      if (slot) slot.lastUsed = frameCounter;
    }

    // Upload up to MAX_UPLOADS_PER_FRAME decoded textures before drawing.
    if (uploadQueue.length > 0) {
      drainUploadQueue(visibleSet, prioritySet);
    }

    uploadFish();

    // Start high-priority center tiles before outer tiles.
    for (let i = 0; i < quads.length; i++) {
      const q = quads[i];
      const slot = slots[q.index];
      if (slot && q.priority && slot.state === "idle") {
        ensureLoaded(q.index, true, false);
      }
    }

    const now = performance.now();
    let animatingFade = false;
    let hoveredQuad: WallQuad | null = null;
    let translucent = false;

    ensureVertexCapacity(quads.length);
    batches.length = 0;
    batchSlotByPoster.clear();

    let vertexOffset = 0;
    let batchStart = 0;
    let batchTextures: WebGLTexture[] = [];

    const flushBatch = () => {
      if (vertexOffset > batchStart) {
        batches.push({
          textures: batchTextures,
          offset: batchStart,
          count: vertexOffset - batchStart,
        });
        batchStart = vertexOffset;
        batchTextures = [];
        batchSlotByPoster.clear();
      }
    };

    const appendQuad = (
      q: WallQuad,
      brightness: number,
      scale: number,
    ) => {
      if (q.sprite) {
        let unit = 0;
        if (q.sprite === "fish") {
          if (!fishTexture) return;
          const bound = batchSlotByPoster.get(FISH_SLOT);
          if (bound === undefined) {
            if (batchTextures.length >= batchTexLimit) flushBatch();
            unit = batchTextures.length;
            batchTextures.push(fishTexture);
            batchSlotByPoster.set(FISH_SLOT, unit);
          } else {
            unit = bound;
          }
        }
        translucent = true;
        writeQuad(
          vertexOffset * FLOATS_PER_VERTEX,
          q,
          1,
          q.sprite === "fish" ? MIX_FISH : MIX_SPECK,
          unit,
          1,
        );
        vertexOffset += VERTICES_PER_QUAD;
        return;
      }
      const slot = slots[q.index];
      if (!slot) return;
      if ((q.alpha ?? 1) < 1) translucent = true;
      if (slot.state === "idle") ensureLoaded(q.index, false, false);

      if (!slot.texture) {
        writeQuad(vertexOffset * FLOATS_PER_VERTEX, q, brightness, 0, 0, scale);
        vertexOffset += VERTICES_PER_QUAD;
        return;
      }

      let unit = batchSlotByPoster.get(q.index);
      if (unit === undefined) {
        if (batchTextures.length >= batchTexLimit) {
          flushBatch();
        }
        unit = batchTextures.length;
        batchTextures.push(slot.texture);
        batchSlotByPoster.set(q.index, unit);
      }

      const mix = reduceMotion
        ? 1
        : Math.min(1, (now - slot.loadedAt) / FADE_MS);
      if (mix < 1) animatingFade = true;

      writeQuad(
        vertexOffset * FLOATS_PER_VERTEX,
        q,
        brightness,
        mix,
        unit,
        scale,
      );
      vertexOffset += VERTICES_PER_QUAD;
    };

    for (let i = 0; i < quads.length; i++) {
      const q = quads[i];
      if (hoveredKey && hoverAmount > 0.001 && q.key === hoveredKey) {
        hoveredQuad = q;
        continue;
      }
      appendQuad(q, 1, 1);
    }

    if (hoveredQuad) {
      appendQuad(
        hoveredQuad,
        1 + 0.07 * hoverAmount,
        1 + 0.035 * hoverAmount,
      );
    }

    flushBatch();

    gl.clear(gl.COLOR_BUFFER_BIT);

    if (water.amount > 0 && waterProgram) {
      gl.disable(gl.BLEND);
      gl.useProgram(waterProgram);
      setWaterUniforms(waterProgram, water);
      gl.bindBuffer(gl.ARRAY_BUFFER, waterBuffer);
      const position = gl.getAttribLocation(waterProgram, "a_pos");
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disableVertexAttribArray(position);
    }

    if (vertexOffset > 0) {
      if (translucent) gl.enable(gl.BLEND);
      else gl.disable(gl.BLEND);
      gl.useProgram(tileProgram);
      gl.uniform2f(uResolution, width, height);
      setWaterUniforms(tileProgram, water);

      if (isWebGL2 && vao) {
        (gl as WebGL2RenderingContext).bindVertexArray(vao);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, tileBuffer);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        0,
        vertices.subarray(0, vertexOffset * FLOATS_PER_VERTEX),
      );
      if (!isWebGL2 || !vao) {
        bindVertexAttributes();
      }

      for (let i = 0; i < batches.length; i++) {
        const batch = batches[i];
        const count = batch.textures.length;
        for (let u = 0; u < MAX_TEX_UNITS; u++) {
          gl.activeTexture(gl.TEXTURE0 + u);
          gl.bindTexture(
            gl.TEXTURE_2D,
            u < count ? batch.textures[u] : fallbackTexture,
          );
        }
        gl.drawArrays(gl.TRIANGLES, batch.offset, batch.count);
      }

      if (isWebGL2 && vao) {
        (gl as WebGL2RenderingContext).bindVertexArray(null);
      } else {
        gl.disableVertexAttribArray(aPos);
        gl.disableVertexAttribArray(aW);
        gl.disableVertexAttribArray(aUv);
        gl.disableVertexAttribArray(aBrightness);
        gl.disableVertexAttribArray(aMix);
        gl.disableVertexAttribArray(aTexSlot);
        gl.disableVertexAttribArray(aFade);
      }
      gl.activeTexture(gl.TEXTURE0);
    }

    return animatingFade || uploadQueue.length > 0;
  }

  function prefetch(indices: readonly number[]): boolean {
    if (destroyed || contextLost || priorityInFlight > 0) return false;
    for (let i = 0; i < indices.length; i++) {
      if (lookaheadInFlight >= MAX_LOOKAHEAD_INFLIGHT) return false;
      const idx = indices[i];
      const slot = slots[idx];
      if (!slot || slot.state !== "idle") continue;
      ensureLoaded(idx, false, true);
    }
    return true;
  }

  function getSource(index: number) {
    return slots[index]?.src ?? "";
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    uploadQueue.length = 0;
    canvas.removeEventListener("webglcontextlost", handleContextLost);
    canvas.removeEventListener("webglcontextrestored", handleContextRestored);
    if (gl && !contextLost) {
      for (const slot of slots) {
        if (slot.texture) gl.deleteTexture(slot.texture);
      }
      if (fallbackTexture) gl.deleteTexture(fallbackTexture);
      if (fishTexture) gl.deleteTexture(fishTexture);
      if (tileBuffer) gl.deleteBuffer(tileBuffer);
      if (waterBuffer) gl.deleteBuffer(waterBuffer);
      if (waterProgram) gl.deleteProgram(waterProgram);
      if (isWebGL2 && vao) {
        (gl as WebGL2RenderingContext).deleteVertexArray(vao);
      }
      if (tileProgram) gl.deleteProgram(tileProgram);
    }
    for (const slot of slots) {
      slot.texture = null;
      slot.pendingImage = null;
    }
  }

  function setFish(sprite: HTMLCanvasElement) {
    fishSprite = sprite;
  }

  return { resize, render, setFish, prefetch, getSource, destroy };
}
