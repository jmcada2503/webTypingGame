import * as THREE from 'three';

/** Live-tunable from the sandbox panel ("Juice: Screen filters"). */
export const SCREEN_FILTERS = {
  /** Old-monitor scanlines: dark horizontal bands every `scanPeriod` device pixels. */
  scanlines: true,
  scanStrength: 0.4,
  scanPeriod: 4,
  /** Glow (bloom) around bright areas. */
  glow: true,
  glowStrength: 1.1,
  /** Blur spread, in half-resolution texels. */
  glowRadius: 2.5,
  /** Brightness (0..1) a pixel needs before it glows. */
  glowThreshold: 0.15,
  /** Darker edges and corners, 0 = off. */
  vignette: 0.9,
  /** Old-monitor screen bulge (0 = flat); the picture sits inside a rounded, curved frame. */
  curvature: 0.35,
  /** Rounded screen corners, as a fraction of the screen height. */
  cornerRadius: 0.09,
  /** Red / blue fringes (device px at the screen edges). */
  aberration: 4,
  /** Tube glass: a faint gray inside the screen so its curved shape shows on black. */
  glass: 0.06,
  /** Grain and brightness flicker, 0 = off. */
  noise: 0.08,
  flicker: 0.04,
};

/** One-off screen flash (0..1), e.g. when a life is lost: the screen dips to black + stronger color fringes. */
export const SCREEN_HIT = { level: 0 };

/**
 * Screen-change effect (see `ScreenTransition`). `level` 0 = normal, 1 = fully "between channels"; the caller
 * ramps it 0 -> 1, swaps the picture, then 1 -> 0. `mode`: 1 channel flip, 2 TV off/on, 3 static cut, 4 glitch.
 * `quiet`: a tear inside the Match (Hack), not a screen change: it has a sound of its own.
 */
export const SCREEN_TRANSITION = { mode: 1, level: 0, quiet: false };

/**
 * The picture turned inside the monitor (Screen flip power-up): `angle` in radians, against the clock, 0 = off.
 * `upright` travels round with the picture but is never turned itself: the Typed word. In picture units, 0..1, y up.
 */
export const SCREEN_FLIP = { angle: 0, upright: { x: 0.5, y: 0.1, halfW: 0, halfH: 0 } };

export const anyFilterOn = () => {
  const f = SCREEN_FILTERS;
  return f.scanlines || f.glow || f.vignette > 0 || f.curvature > 0 || f.aberration > 0 || f.noise > 0 || f.flicker > 0 || f.glass > 0 || SCREEN_HIT.level > 0 || SCREEN_TRANSITION.level > 0 || SCREEN_FLIP.angle !== 0;
};

const VERT = 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * Screen filters drawn over the finished frame (ASCII + text + overlay): the frame is rendered
 * into `frameRT`, then a bright pass + two-pass blur at half resolution builds the glow, and the
 * final pass adds glow, scanlines and vignette on the way to the screen.
 */
export class ScreenFilters {
  readonly frameRT = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  private readonly blurA = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly blurB = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly bright: { scene: THREE.Scene; mat: THREE.ShaderMaterial };
  private readonly blur: { scene: THREE.Scene; mat: THREE.ShaderMaterial };
  private readonly final: { scene: THREE.Scene; mat: THREE.ShaderMaterial };

  constructor(
    private readonly quad: THREE.PlaneGeometry,
    private readonly ortho: THREE.Camera,
  ) {
    for (const rt of [this.blurA, this.blurB]) rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;

    this.bright = this.pass(
      /* glsl */ `
      precision highp float;
      uniform sampler2D tFrame; uniform vec2 res; uniform float threshold;
      out vec4 outColor;
      void main() {
        vec3 c = texture(tFrame, gl_FragCoord.xy / res).rgb;
        float L = max(c.r, max(c.g, c.b));
        outColor = vec4(c * smoothstep(threshold, threshold + 0.15, L), 1.0);
      }`,
      { tFrame: { value: this.frameRT.texture }, res: { value: new THREE.Vector2(1, 1) }, threshold: { value: 0.25 } },
    );

    this.blur = this.pass(
      /* glsl */ `
      precision highp float;
      uniform sampler2D tSrc; uniform vec2 res; uniform vec2 dir;
      out vec4 outColor;
      void main() {
        vec2 uv = gl_FragCoord.xy / res;
        vec2 o = dir / res;
        vec3 s = texture(tSrc, uv).rgb * 0.227;
        s += (texture(tSrc, uv + o * 1.38).rgb + texture(tSrc, uv - o * 1.38).rgb) * 0.316;
        s += (texture(tSrc, uv + o * 3.23).rgb + texture(tSrc, uv - o * 3.23).rgb) * 0.070;
        outColor = vec4(s, 1.0);
      }`,
      { tSrc: { value: null }, res: { value: new THREE.Vector2(1, 1) }, dir: { value: new THREE.Vector2(1, 0) } },
    );

    this.final = this.pass(
      /* glsl */ `
      precision highp float;
      uniform sampler2D tFrame; uniform sampler2D tGlow; uniform vec2 res;
      uniform float glow; uniform float scan; uniform float scanPeriod; uniform float vignette;
      uniform float curvature; uniform float cornerRadius; uniform float aberration;
      uniform float noise; uniform float flicker; uniform float time; uniform float glass; uniform float hit;
      uniform float tMode; uniform float tLevel;
      uniform float flip; uniform vec4 upright;
      out vec4 outColor;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

      void main() {
        vec2 screenUv = gl_FragCoord.xy / res;
        // Barrel bulge: the picture shrinks toward its corners inside a curved frame.
        vec2 cc = screenUv - 0.5;
        vec2 uv = cc * (1.0 + curvature * dot(cc, cc)) + 0.5;
        // Rounded-rectangle screen edge (in picture space, so the frame curves with the bulge).
        float aspect = res.x / res.y;
        vec2 q = abs(uv - 0.5) * vec2(aspect, 1.0);
        vec2 halfSize = vec2(0.5 * aspect, 0.5);
        float rad = cornerRadius;
        vec2 dq = q - (halfSize - rad);
        float dist = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - rad;
        float inside = curvature > 0.0 ? 1.0 - smoothstep(-1.5 / res.y, 1.5 / res.y, dist) : 1.0;
        if (inside <= 0.0) { outColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

        // ---- screen-change effect (prototype) ----
        vec2 tuv = uv;
        float tBright = 1.0; float tSnow = 0.0; float tAb = 1.0; bool tBlack = false; vec3 tLine = vec3(0.0);
        if (tLevel > 0.0) {
          float k = tLevel;
          if (tMode > 0.5 && tMode < 1.5) {
            // Channel flip: the picture rolls vertically, tears sideways, and sinks into snow.
            tuv.y = fract(uv.y + k * k * 0.7 + sin(time * 30.0) * 0.01 * k);
            tuv.x += (hash(vec2(floor(uv.y * 60.0), floor(time * 30.0))) - 0.5) * 0.25 * k;
            tSnow = k * k * 0.85;
            tAb = 1.0 + 4.0 * k;
          } else if (tMode > 1.5 && tMode < 2.5) {
            // TV off / on: collapse to a bright line, then to a dot (and back on the way in).
            float h = pow(1.0 - k, 3.0);
            float w = 1.0 - smoothstep(0.8, 1.0, k);
            vec2 p = uv - 0.5;
            tuv = 0.5 + p / vec2(max(w, 0.0005), max(h, 0.0005));
            tBlack = abs(tuv.x - 0.5) > 0.5 || abs(tuv.y - 0.5) > 0.5;
            tBright = 1.0 + 2.5 * (1.0 - h);
            float lineMask = step(abs(p.y), 0.003 + 0.5 * h) * step(abs(p.x), 0.5 * w);
            tLine = vec3(1.0) * lineMask * smoothstep(0.0, 0.2, w) * smoothstep(0.35, 0.8, k) * 1.4;
          } else if (tMode > 2.5 && tMode < 3.5) {
            // Static cut: a quick burst of snow with a little sideways jitter.
            tSnow = smoothstep(0.0, 0.6, k);
            tuv.x += (hash(vec2(floor(uv.y * 90.0), floor(time * 40.0))) - 0.5) * 0.05 * k;
          } else {
            // Glitch: slices of the picture jump sideways, colors split hard.
            float frameId = floor(time * 20.0);
            float row = floor(uv.y * 22.0 + frameId * 3.0);
            float on = step(0.45, hash(vec2(row, frameId)));
            tuv.x += (hash(vec2(row, 7.0)) - 0.5) * 0.5 * k * on;
            tAb = 1.0 + 9.0 * k;
            tBright = 1.0 + 0.5 * k * on;
          }
        }

        if (flip != 0.0) {
          // Turned picture; a bit smaller on the way round, so its corners stay inside the tube.
          float zoom = 1.0 - 0.4 * abs(sin(flip));
          mat2 turn = mat2(cos(flip), sin(flip), -sin(flip), cos(flip));
          vec2 sq = vec2(aspect, 1.0);
          vec2 p = (tuv - 0.5) * sq;
          vec2 q = (p - turn * ((upright.xy - 0.5) * sq) * zoom) / sq;
          if (all(lessThan(abs(q), upright.zw))) tuv = upright.xy + q;
          else {
            tuv = (p * turn) / zoom / sq + 0.5; // p * turn = turned back
            vec2 h = abs(tuv - upright.xy);
            tBlack = tBlack || abs(tuv.x - 0.5) > 0.5 || abs(tuv.y - 0.5) > 0.5 || all(lessThan(h, upright.zw));
          }
        }

        vec3 c;
        if (aberration > 0.0) {
          // Fringes grow toward the edges, mostly sideways.
          vec2 dir = vec2(cc.x * 2.0 + (tAb - 1.0) * 0.5, cc.y * 0.6) * (aberration * (1.0 + hit * 3.0) * tAb) / res;
          c = vec3(texture(tFrame, tuv + dir).r, texture(tFrame, tuv).g, texture(tFrame, tuv - dir).b);
          c += 0.35 * vec3(0.0, 0.0, texture(tFrame, tuv + dir * 1.5).b) + 0.35 * vec3(texture(tFrame, tuv - dir * 1.5).r, 0.0, 0.0);
        } else {
          c = texture(tFrame, tuv).rgb;
        }
        c += texture(tGlow, tuv).rgb * glow;
        c *= tBright;
        // Tube glass: dark gray, a touch blue-green, so the screen reads as a lit tube.
        c += glass * vec3(0.85, 1.0, 0.95);
        if (tBlack) c = glass * vec3(0.85, 1.0, 0.95);
        c += tLine;
        if (tSnow > 0.0) c = mix(c, vec3(hash(gl_FragCoord.xy + fract(time) * 77.0)) * 0.9, tSnow);
        if (scan > 0.0) {
          // Smooth dark band once per period; brighten a little so the screen doesn't just dim.
          float y = mod(gl_FragCoord.y, scanPeriod) / scanPeriod;
          float band = 0.5 + 0.5 * cos(y * 6.2831853);
          c *= (1.0 - scan * band) * (1.0 + scan * 0.35);
        }
        if (vignette > 0.0) {
          // Darker toward the edges, strongest in the corners (old tube falloff).
          vec2 e = uv * (1.0 - uv.yx);
          float v = pow(clamp(e.x * e.y * 16.0, 0.0, 1.0), 0.6 * vignette);
          c *= mix(1.0, v, clamp(vignette, 0.0, 1.0));
        }
        if (noise > 0.0) c += (hash(gl_FragCoord.xy + fract(time) * 100.0) - 0.5) * noise;
        if (flicker > 0.0) c *= 1.0 + flicker * sin(time * 60.0) * 0.5 + flicker * (hash(vec2(floor(time * 24.0), 3.0)) - 0.5);
        if (hit > 0.0) {
          // Life lost: the screen dips to black, then fades back.
          c *= 1.0 - 0.94 * hit * hit;
        }
        outColor = vec4(max(c, 0.0) * inside, 1.0);
      }`,
      {
        tFrame: { value: this.frameRT.texture },
        tGlow: { value: this.blurA.texture },
        res: { value: new THREE.Vector2(1, 1) },
        glow: { value: 0 },
        scan: { value: 0 },
        scanPeriod: { value: 3 },
        vignette: { value: 0 },
        curvature: { value: 0 },
        cornerRadius: { value: 0.06 },
        aberration: { value: 0 },
        noise: { value: 0 },
        flicker: { value: 0 },
        time: { value: 0 },
        glass: { value: 0 },
        hit: { value: 0 },
        tMode: { value: 1 },
        tLevel: { value: 0 },
        flip: { value: 0 },
        upright: { value: new THREE.Vector4() },
      },
    );
  }

  private pass(frag: string, uniforms: Record<string, THREE.IUniform>) {
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: VERT,
      fragmentShader: frag,
    });
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(this.quad, mat));
    return { scene, mat };
  }

  resize(w: number, h: number) {
    this.frameRT.setSize(w, h);
    const hw = Math.max(1, Math.floor(w / 2));
    const hh = Math.max(1, Math.floor(h / 2));
    this.blurA.setSize(hw, hh);
    this.blurB.setSize(hw, hh);
    this.bright.mat.uniforms.res.value.set(hw, hh);
    this.blur.mat.uniforms.res.value.set(hw, hh);
    this.final.mat.uniforms.res.value.set(w, h);
  }

  /** Draw `frameRT` to the screen with the filters on. */
  apply(gl: THREE.WebGLRenderer) {
    const f = SCREEN_FILTERS;
    const fu = this.final.mat.uniforms;
    if (f.glow) {
      this.bright.mat.uniforms.threshold.value = f.glowThreshold;
      gl.setRenderTarget(this.blurA);
      gl.render(this.bright.scene, this.ortho);
      const bu = this.blur.mat.uniforms;
      for (let i = 0; i < 2; i++) {
        bu.tSrc.value = this.blurA.texture;
        bu.dir.value.set(f.glowRadius, 0);
        gl.setRenderTarget(this.blurB);
        gl.render(this.blur.scene, this.ortho);
        bu.tSrc.value = this.blurB.texture;
        bu.dir.value.set(0, f.glowRadius);
        gl.setRenderTarget(this.blurA);
        gl.render(this.blur.scene, this.ortho);
      }
    }
    fu.glow.value = f.glow ? f.glowStrength : 0;
    fu.scan.value = f.scanlines ? f.scanStrength : 0;
    fu.scanPeriod.value = Math.max(2, f.scanPeriod);
    fu.vignette.value = f.vignette;
    fu.curvature.value = f.curvature;
    fu.cornerRadius.value = f.cornerRadius;
    fu.aberration.value = f.aberration;
    fu.noise.value = f.noise;
    fu.flicker.value = f.flicker;
    fu.glass.value = f.glass;
    fu.hit.value = SCREEN_HIT.level;
    fu.tMode.value = SCREEN_TRANSITION.mode;
    fu.tLevel.value = SCREEN_TRANSITION.level;
    const { angle, upright } = SCREEN_FLIP;
    fu.flip.value = angle;
    fu.upright.value.set(upright.x, upright.y, upright.halfW, upright.halfH);
    fu.time.value = (performance.now() / 1000) % 1000;
    gl.setRenderTarget(null);
    gl.render(this.final.scene, this.ortho);
  }

  dispose() {
    for (const rt of [this.frameRT, this.blurA, this.blurB]) rt.dispose();
    for (const p of [this.bright, this.blur, this.final]) p.mat.dispose();
  }
}
