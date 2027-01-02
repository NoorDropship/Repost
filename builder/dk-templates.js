/* ============================================================================
   dk-templates.js — r127 EXACT-SOURCE store templates (dokkanio.com)
   ----------------------------------------------------------------------------
   Every engine below is a faithful vanilla-JS port of the REAL published code
   from the component authors the owner linked. NO invented visuals.

   Exact sources (all self-hosted here, no CDNs):
   1. Grainient                — reactbits.dev registry  https://reactbits.dev/r/Grainient-JS-CSS
                                 (React Bits, MIT — WebGL2 dual-pass shader, verbatim GLSL)
   2. Image Stream Hero        — ruixen.com registry     https://ruixen.com/r/image-stream-hero
                                 (corridor geometry PATH + keyframes() generator, verbatim)
   3. Beams Background         — github.com/kokonut-labs/kokonutui commit 031200f (MIT)
                                 (canvas beam engine, verbatim: MINIMUM_BEAMS 20, blur(35px))
   4. Halftone Nebula          — github.com/Kedhareswer/21stdev-my-components
                                 /components/halftone-nebula (raw WebGL2 + FRAG, verbatim)
   5. Infinite Perspective Slider — github.com/Hyperiux-Immersion-Labs/hyperiux-components
                                 /registry/effects/scroll/infinite-perspective-slider (verbatim
                                 math; documented deviations: gsap.quickSetter replaced with
                                 direct style writes, SplitText hover text omitted)
   6. Astronomy Club bubbles   — github.com/Kedhareswer/21stdev-my-components
                                 /components/astro-association-template (= the 21st.dev
                                 "astronomy-club bubble poster" per the author's own
                                 dev/21st-links.json) — mulberry32 + buildBubbles + the live
                                 canvas Bubbles engine + bubbleCss, verbatim
   Picker aesthetic            — Reading Morph Card (same repo) exact .rmc-* visual CSS
                                 (radius 22px, shadow, Geist, #e2763f) applied to template cards.

   7. Animated Shader Hero    — 21st.dev @ravikatiyar162 (source supplied verbatim
                                 by the owner; GLSL by Matthias Hurrle, kept verbatim;
                                 canvas sizes to the hero box — documented deviation)
   8. Product Rail Gallery    — the owner pasted the component's real source
                                 (ClothingRailHero); rail spring physics ported
                                 verbatim in photo mode (see function header)
   ============================================================================ */
(function () {
  'use strict';
  if (window.dkTemplates) return;

  /* ------------------------------------------------------------------ *
   *  r149: GLOBAL 30fps CAP for every engine animation loop.           *
   *  Every requestAnimationFrame inside this file is an effect loop    *
   *  (shaders, canvases, sliders). Capping them to ~30 frames per      *
   *  second halves the GPU/CPU cost with no visible difference for     *
   *  background effects - this is what makes stores with a template    *
   *  stop lagging. Installed ONCE, before any engine mounts.           *
   * ------------------------------------------------------------------ */
  try {
    if (!window.__dkRafCapped) {
      window.__dkRafCapped = true;
      var __origRaf = window.requestAnimationFrame
        ? window.requestAnimationFrame.bind(window)
        : function (cb) { return setTimeout(function () { cb(Date.now()); }, 16); };
      var __lastFrame = 0;
      window.requestAnimationFrame = function (cb) {
        var queued = function (now) {
          if (now - __lastFrame >= 30) { __lastFrame = now; cb(now); }
          else { __origRaf(queued); }
        };
        return __origRaf(queued);
      };
    }
  } catch (_eRaf) {}

  /* ------------------------------------------------------------------ *
   *  Shared engine plumbing                                            *
   * ------------------------------------------------------------------ */
  var DISPOSERS = typeof WeakMap === 'function' ? new WeakMap() : new Map();
  function remember(host, fn) {
    var list = DISPOSERS.get(host);
    if (!list) { list = []; DISPOSERS.set(host, list); }
    list.push(fn);
  }
  function destroyHost(host) {
    if (!host) return;
    var list = DISPOSERS.get(host);
    if (list) { for (var i = 0; i < list.length; i++) { try { list[i](); } catch (_e) {} } DISPOSERS.delete(host); }
    var layers = host.querySelectorAll('[data-dk-engine]');
    for (var j = 0; j < layers.length; j++) { if (layers[j].parentNode) layers[j].parentNode.removeChild(layers[j]); }
  }
  function engineLayer(host, engineId, interactive) {
    var layer = document.createElement('div');
    layer.setAttribute('data-dk-engine', engineId);
    if (interactive) layer.setAttribute('data-interactive', '1');
    layer.setAttribute('aria-hidden', 'true');
    if (host.firstChild) host.insertBefore(layer, host.firstChild); else host.appendChild(layer);
    return layer;
  }
  function imgsFrom(opts) {
    try {
      if (opts && typeof opts.images === 'function') {
        var r = opts.images(); return Array.isArray(r) ? r.filter(Boolean) : [];
      }
      if (opts && Array.isArray(opts.images)) return opts.images.filter(Boolean);
    } catch (_e) {}
    return [];
  }

  /* ==================================================================== *
   *  1. GRAINIENT — React Bits, https://reactbits.dev/r/Grainient-JS-CSS *
   *  Verbatim constants, GLSL and engine.                                *
   * ==================================================================== */
  var MAX_COLORS = 8;
  var MAX_STIRS = 24;
  var MAX_TWIRLS = 4;
  var STIR_LIFE = 1.3;
  var STIR_STEP = 0.06;
  var TWIRL_LIFE = 2.6;
  var INTRO_SECONDS = 1.6;
  var GRAINIENT_DEFAULT_COLORS = ['#120f17', '#2a0f0a', '#9a3412', '#f97316', '#fed7aa'];
  var TYPES = { linear: 0, radial: 1 };
  var LIFT = 0.2;

  var VERTEX = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  var FIELD = `#version 300 es
precision highp float;
precision highp int;
uniform float uAspect;
uniform float uTime;
uniform vec3 uRamp[8];
uniform int uCount;
uniform int uType;
uniform vec2 uDir;
uniform float uExtent;
uniform float uBands;
uniform float uSoftness;
uniform float uFlow;
uniform float uScale;
uniform float uSilk;
uniform vec4 uStir[24];
uniform float uStirWeight[24];
uniform vec4 uTwirl[4];
uniform vec2 uSeed;
uniform float uContrast;
uniform float uSaturation;
uniform float uSettle;
uniform float uReveal;
in vec2 vUv;
out vec4 outColor;

vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.103, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash2(i), f);
  float b = dot(hash2(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(hash2(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(hash2(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return 0.5 + 0.5 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec2 drift(vec2 p, float t) {
  vec2 w1 = vec2(
    noise(p * 0.85 + vec2(t * 0.11, t * 0.07)),
    noise(p * 0.85 + vec2(4.1, 1.7) - vec2(t * 0.08, t * 0.12))
  );
  vec2 w2 = vec2(
    noise(p * 1.55 + w1 * 1.8 + vec2(1.3, 7.1) + t * 0.05),
    noise(p * 1.55 + w1 * 1.8 + vec2(6.4, 2.2) - t * 0.06)
  );
  return (w1 - 0.5) * 1.1 + (w2 - 0.5) * 0.55;
}

vec2 warp(vec2 p) {
  vec2 q = p / uScale;
  if (uType == 1) {
    float turn = uTime * 0.35;
    q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
  } else {
    q += vec2(-uDir.y, uDir.x) * uTime * 0.45;
  }
  return p + drift(q + uSeed, uTime) * uFlow * uScale * uSettle;
}

float coord(vec2 p) {
  vec2 w = warp(p);
  return uType == 1 ? 1.0 - length(w) * 1.1 : dot(w, uDir) / uExtent + 0.5;
}

vec3 labToRgb(vec3 lab) {
  float l = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  l = l * l * l;
  m = m * m * m;
  s = s * s * s;
  return vec3(
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 encode(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
  for (int i = 0; i < 24; i++) {
    float w = uStirWeight[i];
    if (w <= 0.0) continue;
    vec2 d = p - uStir[i].xy;
    p -= uStir[i].zw * w * exp(-dot(d, d) / 0.045);
  }
  for (int i = 0; i < 4; i++) {
    float angle = uTwirl[i].z;
    if (angle == 0.0) continue;
    vec2 d = p - uTwirl[i].xy;
    float a = angle * exp(-dot(d, d) / (uTwirl[i].w * uTwirl[i].w));
    float c = cos(a);
    float s = sin(a);
    p = uTwirl[i].xy + mat2(c, -s, s, c) * d;
  }
  float raw = coord(p);
  float s = raw;
  if (uBands > 1.0) {
    s *= uBands;
    float cycle = floor(s);
    s = fract(s);
    if (mod(cycle, 2.0) > 0.5) s = 1.0 - s;
  }
  s = clamp(s, 0.0, 1.0);
  float scaled = s * float(uCount - 1);
  int index = int(min(floor(scaled), float(uCount - 2)));
  float f = scaled - float(index);
  float edge = max(uSoftness * 0.5, fwidth(scaled) * 0.75);
  float shaped = smoothstep(0.5 - edge, 0.5 + edge, f);
  vec3 from = uRamp[0];
  vec3 to = uRamp[1];
  for (int i = 0; i < 7; i++) {
    if (i == index) {
      from = uRamp[i];
      to = uRamp[i + 1];
    }
  }
  vec3 lab = mix(from, to, shaped);
  if (uSilk > 0.0) {
    vec2 grad = vec2(coord(p + vec2(0.004, 0.0)) - raw, coord(p + vec2(0.0, 0.004)) - raw) / 0.004;
    vec2 slope = grad * sin(3.14159265 * clamp(raw, 0.0, 1.0) * uBands) * uSilk * 4.0;
    vec3 normal = normalize(vec3(-slope, 1.0));
    vec3 light = normalize(vec3(-uDir.y, uDir.x, 1.2));
    float diffuse = dot(normal, light) - light.z;
    lab = uRamp[0] + (lab - uRamp[0]) * (1.0 + (diffuse * 0.35 + max(diffuse, 0.0) * diffuse * 0.6) * uSilk);
  }
  lab = mix(uRamp[0], lab, smoothstep(0.0, 1.0, uReveal * 1.5 - length(vUv - 0.5) * 0.6));
  lab.x = (lab.x - 0.55) * uContrast + 0.55;
  lab.yz *= uSaturation;
  outColor = vec4(encode(labToRgb(lab)), 1.0);
}`;

  var COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uField;
uniform float uGrain;
uniform float uGrainSize;
uniform float uFrame;
in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float clump(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.y));
}

void main() {
  vec3 color = texture(uField, vUv).rgb;
  vec2 pixel = gl_FragCoord.xy + uFrame * vec2(17.0, 59.0);
  float fine = hash(pixel) + hash(pixel + 7.13) - 1.0;
  float coarse = (clump(pixel / max(uGrainSize, 1.0)) - 0.5) * 2.0;
  float grain = mix(fine, coarse, clamp(uGrainSize - 1.0, 0.0, 1.0) * 0.8);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color += grain * uGrain * (0.45 + 2.2 * luma * (1.0 - luma));
  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;

  var gClamp = function (value, min, max) { return Math.min(max, Math.max(min, value)); };
  var toLinear = function (value) { return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4); };
  var toLab = function (rgb) {
    var lr = toLinear(rgb[0]), lg = toLinear(rgb[1]), lb = toLinear(rgb[2]);
    var l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    var m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    var s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    ];
  };
  var compile = function (gl, type, source) {
    var shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  };
  var link = function (gl, fragmentSource) {
    var vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    var fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
    var program = gl.createProgram();
    if (!vertex || !fragment || !program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return null; }
    var uniforms = {};
    var count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < count; i++) {
      var info = gl.getActiveUniform(program, i);
      if (!info) continue;
      var name = info.name.replace(/\[0\]$/, '');
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program: program, uniforms: uniforms };
  };

  function mountGrainient(host, opts) {
    var o = opts || {};
    var palette = (Array.isArray(o.colors) && o.colors.length ? o.colors : GRAINIENT_DEFAULT_COLORS).slice(0, MAX_COLORS);
    var settings = {
      colors: palette.length > 1 ? palette : [palette[0], palette[0]],
      type: TYPES[o.type] != null ? TYPES[o.type] : 0,
      angle: o.angle != null ? o.angle : 55,
      bands: gClamp(o.bands != null ? o.bands : 1, 1, 8),
      speed: Math.max(0, o.speed != null ? o.speed : 1),
      flow: gClamp(o.flow != null ? o.flow : 0.8, 0, 3),
      scale: gClamp(o.scale != null ? o.scale : 1, 0.25, 3),
      softness: gClamp(o.softness != null ? o.softness : 1, 0, 1),
      silk: gClamp(o.silk != null ? o.silk : 0.35, 0, 1),
      grainAmount: gClamp(o.grainAmount != null ? o.grainAmount : 0.08, 0, 0.5),
      grainSize: gClamp(o.grainSize != null ? o.grainSize : 1.2, 0.5, 4),
      grainAnimated: o.grainAnimated !== false,
      contrast: gClamp(o.contrast != null ? o.contrast : 1, 0.2, 2),
      saturation: gClamp(o.saturation != null ? o.saturation : 1, 0, 2),
      variation: Math.max(0, o.variation != null ? o.variation : 0),
      interactive: o.interactive !== false,
      stir: gClamp(o.stir != null ? o.stir : 1, 0, 2),
      clickSwirl: o.clickSwirl !== false,
      intro: o.intro !== false,
      lightMode: !!o.lightMode,
      dpr: o.dpr
    };
    var layer = engineLayer(host, 'grainient', false);
    layer.className = 'grainient-container';
    var canvas = document.createElement('canvas');
    canvas.className = 'grainient-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    layer.appendChild(canvas);

    var gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    if (!container() || !gl) { return layer; }
    function container() { return layer; }

    var field = link(gl, FIELD);
    var composite = link(gl, COMPOSITE);
    if (!field || !composite) return layer;
    var fu = field.uniforms;
    var cu = composite.uniforms;
    var vao = gl.createVertexArray();
    var target = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var buffer = gl.createFramebuffer();
    var fieldSize = { width: 0, height: 0 };

    var probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    var colorCache = new Map();
    var parse = function (value) {
      var key = String(value);
      var cached = colorCache.get(key);
      if (cached) return cached;
      var rgb = [0, 0, 0];
      if (probe) {
        probe.clearRect(0, 0, 1, 1);
        probe.fillStyle = '#000000';
        probe.fillStyle = key;
        probe.fillRect(0, 0, 1, 1);
        var d = probe.getImageData(0, 0, 1, 1).data;
        rgb = [d[0] / 255, d[1] / 255, d[2] / 255];
      }
      colorCache.set(key, rgb);
      return rgb;
    };

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches || false;
    var view = { width: 1, height: 1, ratio: 1 };
    var ramp = new Float32Array(MAX_COLORS * 3);
    var stirs = new Float32Array(MAX_STIRS * 4);
    var stirWeights = new Float32Array(MAX_STIRS);
    var twirls = new Float32Array(MAX_TWIRLS * 4);
    var trail = [];
    var spins = [];
    var pointer = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, inside: false, fresh: true };
    var paletteKey = '';
    var time = 0;
    var introClock = settings.intro && !reduce ? 0 : 1;
    var frameSeed = 0;
    var grainClock = 0;
    var raf = 0;
    var last = 0;
    var visible = true;

    var syncPalette = function () {
      var s = settings;
      var key = s.colors.join(',') + '|' + s.lightMode;
      if (key === paletteKey) return;
      paletteKey = key;
      var labs = s.colors.map(function (color) { return toLab(parse(color)); });
      if (!s.lightMode) {
        labs.forEach(function (lab, i) { ramp.set(lab, i * 3); });
      } else {
        var blank = labs.map(function (lab) { return Math.abs(lab[0] - labs[0][0]) < 0.1; });
        var tints = labs.filter(function (_, i) { return !blank[i]; }).reverse();
        labs.forEach(function (_, i) {
          var t = blank[i] ? [1, 0, 0] : tints.shift();
          ramp.set([t[0] + (1 - t[0]) * LIFT, t[1] * (1 - LIFT), t[2] * (1 - LIFT)], i * 3);
        });
      }
    };

    var draw = function () {
      var s = settings;
      var aspect = view.width / view.height;
      syncPalette();
      gl.bindVertexArray(vao);
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.viewport(0, 0, fieldSize.width, fieldSize.height);
      gl.useProgram(field.program);
      gl.uniform1f(fu.uAspect, aspect);
      gl.uniform1f(fu.uTime, time);
      gl.uniform3fv(fu.uRamp, ramp);
      gl.uniform1i(fu.uCount, s.colors.length);
      var radians = (s.angle * Math.PI) / 180;
      gl.uniform1i(fu.uType, s.type);
      gl.uniform2f(fu.uDir, Math.sin(radians), Math.cos(radians));
      gl.uniform1f(fu.uExtent, aspect * Math.abs(Math.sin(radians)) + Math.abs(Math.cos(radians)));
      gl.uniform1f(fu.uBands, s.bands);
      gl.uniform1f(fu.uSoftness, s.softness);
      gl.uniform1f(fu.uFlow, s.flow);
      gl.uniform1f(fu.uScale, s.scale);
      gl.uniform1f(fu.uSilk, s.silk);
      gl.uniform4fv(fu.uStir, stirs);
      gl.uniform1fv(fu.uStirWeight, stirWeights);
      gl.uniform4fv(fu.uTwirl, twirls);
      gl.uniform2f(fu.uSeed, s.variation * 3.17, s.variation * 1.91);
      gl.uniform1f(fu.uContrast, s.contrast);
      gl.uniform1f(fu.uSaturation, s.saturation);
      gl.uniform1f(fu.uSettle, introClock * introClock * (3 - 2 * introClock));
      gl.uniform1f(fu.uReveal, introClock);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(composite.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, target);
      gl.uniform1i(cu.uField, 0);
      gl.uniform1f(cu.uGrain, s.grainAmount);
      gl.uniform1f(cu.uGrainSize, s.grainSize * view.ratio);
      gl.uniform1f(cu.uFrame, frameSeed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    var resize = function () {
      view.width = Math.max(1, layer.clientWidth);
      view.height = Math.max(1, layer.clientHeight);
      view.ratio = Math.min(settings.dpr || window.devicePixelRatio || 1, window.DK_MAX_DPR || 2);
      var pixelWidth = Math.max(1, Math.round(view.width * view.ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      var pixelHeight = Math.max(1, Math.round(view.height * view.ratio));
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      var width = Math.max(1, Math.round(canvas.width / 2));
      var height = Math.max(1, Math.round(canvas.height / 2));
      if (width !== fieldSize.width || height !== fieldSize.height) {
        fieldSize.width = width;
        fieldSize.height = height;
        gl.bindTexture(gl.TEXTURE_2D, target);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      draw();
      wake();
    };

    var updateTouches = function (dt, aspect) {
      var s = settings;
      var follow = 1 - Math.exp(-dt / 0.06);
      var px = pointer.sx;
      var py = pointer.sy;
      pointer.sx += (pointer.x - pointer.sx) * follow;
      pointer.sy += (pointer.y - pointer.sy) * follow;
      var vx = ((pointer.sx - px) / dt) * aspect;
      var vy = (pointer.sy - py) / dt;
      pointer.vx = vx;
      var head = trail[0];
      trail.forEach(function (sample) { if (sample.done) sample.age += dt; });
      if (s.interactive && pointer.inside && Math.hypot(vx, vy) > 0.02 && !reduce) {
        if (!head || head.done) {
          trail.unshift({ x: 0, y: 0, vx: 0, vy: 0, age: 0, grow: 0, done: false });
          if (trail.length > MAX_STIRS) trail.pop();
        }
        var live = trail[0];
        live.x = (pointer.sx - 0.5) * aspect;
        live.y = pointer.sy - 0.5;
        live.vx = vx;
        live.vy = vy;
        live.grow = Math.min(1, live.grow + dt / STIR_STEP);
        live.done = live.grow >= 1;
      } else if (head) {
        head.done = true;
      }
      while (trail.length && trail[trail.length - 1].age > STIR_LIFE) trail.pop();
      for (var i = 0; i < MAX_STIRS; i++) {
        var sample = trail[i];
        if (!sample) { stirWeights[i] = 0; continue; }
        var fade = 1 - sample.age / STIR_LIFE;
        var cap = Math.min(1, 2.2 / Math.max(Math.hypot(sample.vx, sample.vy), 0.001));
        stirs.set([sample.x, sample.y, sample.vx * cap, sample.vy * cap], i * 4);
        stirWeights[i] = fade * fade * sample.grow * s.stir * 0.05;
      }
      spins.forEach(function (spin) { spin.age += dt; });
      while (spins.length && spins[spins.length - 1].age > TWIRL_LIFE) spins.pop();
      for (var k = 0; k < MAX_TWIRLS; k++) {
        var spin = spins[k];
        if (!spin) { twirls[k * 4 + 2] = 0; continue; }
        var kk = spin.age / TWIRL_LIFE;
        var envelope = Math.min(1, spin.age / 0.18) * (1 - kk) * (1 - kk);
        twirls.set([spin.x, spin.y, spin.direction * 2.4 * envelope, 0.16 + 0.1 * Math.min(1, spin.age / 0.5)], k * 4);
      }
    };

    var frame = function (now) {
      raf = 0;
      if (!visible || document.hidden) return;
      var s = settings;
      var dt = last ? gClamp((now - last) / 1000, 0.001, 0.05) : 1 / 60;
      last = now;
      if (!reduce) time += dt * s.speed * 0.16;
      if (introClock < 1) introClock = Math.min(1, introClock + dt / INTRO_SECONDS);
      grainClock += dt;
      if (s.grainAnimated && !reduce && grainClock > 1 / 24) {
        grainClock = 0;
        frameSeed = (frameSeed + 1) % 97;
      }
      updateTouches(dt, view.width / view.height);
      draw();
      var busy = (!reduce && (s.speed > 0 || s.grainAnimated)) || introClock < 1 || trail.length > 0 || spins.length > 0;
      if (busy) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    function wake() {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }

    var locate = function (event) {
      var rect = layer.getBoundingClientRect();
      var x = (event.clientX - rect.left) / Math.max(1, rect.width);
      var y = 1 - (event.clientY - rect.top) / Math.max(1, rect.height);
      pointer.inside = x >= 0 && x <= 1 && y >= 0 && y <= 1;
      pointer.x = x;
      pointer.y = y;
      if (pointer.fresh || !pointer.inside) {
        pointer.sx = x;
        pointer.sy = y;
        pointer.fresh = false;
      }
    };
    var onPointerMove = function (event) {
      if (!visible || document.hidden) return;
      locate(event);
      if (pointer.inside || trail.length) wake();
    };
    var onPointerDown = function (event) {
      if (!visible || document.hidden) return;
      locate(event);
      if (!pointer.inside || !settings.clickSwirl || reduce) return;
      spins.unshift({
        x: (pointer.x - 0.5) * (view.width / view.height),
        y: pointer.y - 0.5,
        age: 0,
        direction: pointer.vx < 0 ? 1 : -1
      });
      if (spins.length > MAX_TWIRLS) spins.pop();
      wake();
    };
    var onPointerLeave = function () { pointer.inside = false; };
    var onVisibility = function () { last = 0; wake(); };

    var resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(layer);
    var intersection = new IntersectionObserver(function (entries) {
      visible = entries.some(function (entry) { return entry.isIntersecting; });
      if (!visible) pointer.inside = false;
      if (visible) { last = 0; wake(); }
    });
    intersection.observe(layer);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.documentElement.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibility);
    resize();

    remember(host, function () {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      gl.deleteTexture(target);
      gl.deleteFramebuffer(buffer);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(field.program);
      gl.deleteProgram(composite.program);
    });
    return layer;
  }

  /* ==================================================================== *
   *  4. HALFTONE NEBULA — Kedhareswer/21stdev-my-components              *
   *  Verbatim: NEBULA_DEFAULTS, VERT, FRAG (assembled PREFIX+DECLARE+    *
   *  BODY exactly as the component does), UNIFORMS, helpers, engine.     *
   * ==================================================================== */
  var NEBULA_DEFAULTS = {
    pixel: 6, dotMin: 0.12, dotMax: 0.56, levels: 7,
    scale: 1.7, warp: 1.5, drift: 0.035, density: 0.5, threshold: 0.54, softness: 0.5,
    band: 0.5, bandAngle: 1.05, bandOffset: 0.42, bandWidth: 0.34, haze: 0.8,
    stars: 1, twinkle: 1.4, starDrift: 1.2, sparkles: 9, seed: 11, spikeWidth: 1,
    planet: true, planetX: 0.26, planetY: 0.36, planetRadius: 0.075,
    parallax: 1, lens: 0.55, lensRadius: 170, lensPush: 0.3, rippleSpeed: 420,
    speed: 1, vignette: 0.5, grain: 0.035,
    voidColor: "#050309", hazeColor: "#161a38", duskColor: "#3b1646", wineColor: "#5c0d31",
    crimsonColor: "#c01245", hotColor: "#ff1f5a", starColor: "#f6e2e8"
  };
  var NEBULA_PRESETS = {
    crimson: {},
    ultraviolet: {
      hazeColor: "#10183f", duskColor: "#2a1a5e", wineColor: "#3d1478",
      crimsonColor: "#7b2cf0", hotColor: "#c77dff", starColor: "#eef0ff",
      bandAngle: 2.2, bandOffset: 0.3, planetX: 0.74, planetY: 0.3, seed: 4
    },
    abyssal: {
      voidColor: "#02060a", hazeColor: "#0a1f2e", duskColor: "#0d2f3f", wineColor: "#0a4453",
      crimsonColor: "#0f8f9f", hotColor: "#3ff2e0", starColor: "#e4fffb",
      band: 0.5, bandAngle: -0.4, bandOffset: -0.2, planetX: 0.7, planetY: 0.66, seed: 23
    },
    solar: {
      voidColor: "#070403", hazeColor: "#231208", duskColor: "#3d1a07", wineColor: "#6e2406",
      crimsonColor: "#d8520c", hotColor: "#ffb020", starColor: "#fff3d6",
      warp: 1.9, band: 0.72, bandAngle: 0.4, planetRadius: 0.1, seed: 5
    },
    phosphor: {
      voidColor: "#020502", hazeColor: "#08170c", duskColor: "#0c2412", wineColor: "#0e3d18",
      crimsonColor: "#1f9d3a", hotColor: "#6dff7a", starColor: "#e6ffe8",
      pixel: 5, levels: 5, planet: false, sparkles: 6, seed: 31
    }
  };
  var MAX_SPARKS = 16;
  var MAX_RIPPLES = 4;
  var NEBULA_UNIFORMS = [
    ["pixel", "f"], ["dotMin", "f"], ["dotMax", "f"], ["levels", "f"],
    ["scale", "f"], ["warp", "f"], ["drift", "f"], ["density", "f"],
    ["threshold", "f"], ["softness", "f"],
    ["band", "f"], ["bandAngle", "f"], ["bandOffset", "f"], ["bandWidth", "f"], ["haze", "f"],
    ["stars", "f"], ["twinkle", "f"], ["starDrift", "f"], ["spikeWidth", "f"],
    ["parallax", "f"], ["lens", "f"], ["lensRadius", "f"], ["lensPush", "f"], ["rippleSpeed", "f"],
    ["vignette", "f"], ["grain", "f"],
    ["voidColor", "c"], ["hazeColor", "c"], ["duskColor", "c"], ["wineColor", "c"],
    ["crimsonColor", "c"], ["hotColor", "c"], ["starColor", "c"]
  ];
  var nebUName = function (k) { return "u" + k[0].toUpperCase() + k.slice(1); };
  var nebGlslType = function (kind) { return kind === "c" ? "vec3" : (kind === "i" || kind === "b") ? "int" : "float"; };
  var nebDeclare = function (slots) {
    return slots.map(function (s) { return "uniform " + nebGlslType(s[1]) + " " + nebUName(s[0]) + ";"; }).join("\n");
  };
  var NEBULA_VERT = `#version 300 es
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
  var NEBULA_FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform vec2 uPointer;
uniform float uPointerOn;
uniform vec2 uLook;
uniform int uSparkCount;
uniform vec4 uSpark[${MAX_SPARKS}];
uniform vec4 uSparkB[${MAX_SPARKS}];
uniform vec4 uRipple[${MAX_RIPPLES}];
uniform vec4 uPlanet;
${nebDeclare(NEBULA_UNIFORMS)}
out vec4 frag;

float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = r * p * 2.03 + 17.1; a *= 0.5; }
  return s / 0.96875;
}
float bayer4(vec2 c){
  vec2 m = mod(c, 4.0);
  int i = int(m.x) + int(m.y) * 4;
  int b[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(b[i]) + 0.5) / 16.0;
}
vec3 ramp(float d, vec3 haze){
  vec3 c = mix(uVoidColor, haze, smoothstep(0.0, 0.22, d));
  c = mix(c, uWineColor, smoothstep(0.18, 0.44, d));
  c = mix(c, uCrimsonColor, smoothstep(0.42, 0.72, d));
  return mix(c, uHotColor, smoothstep(0.7, 0.96, d));
}
vec2 shift(float depth){
  return floor(uLook * uParallax * depth * 28.0);
}

vec3 field(vec2 pos, vec2 resCss){
  float minSide = min(resCss.x, resCss.y);
  vec2 uv = (pos - 0.5 * resCss) / minSide;
  vec2 p = uv * uScale + uLook * uParallax * 0.05;

  vec2 toP = pos - uPointer;
  float lamp = exp(-dot(toP, toP) / (uLensRadius * uLensRadius)) * uPointerOn;
  p += toP / minSide * lamp * uLensPush * uScale;

  float ring = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 r = uRipple[i];
    float age = uTime - r.z;
    if (r.w <= 0.0 || age < 0.0 || age > 2.4) continue;
    vec2 dv = pos - r.xy;
    float dist = length(dv);
    float w = 14.0 + age * 26.0;
    float k = exp(-pow((dist - age * uRippleSpeed) / w, 2.0)) * (1.0 - age / 2.4) * r.w;
    ring += k;
    p += dv / max(dist, 1.0) * k * 0.12;
  }

  float t = uTime * uDrift;
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.7)), fbm(p + vec2(5.2, 1.3) - t * 0.5));
  float n = fbm(p + uWarp * q + vec2(t * 0.4, -t * 0.25));

  vec2 dir = vec2(cos(uBandAngle), sin(uBandAngle));
  float along = dot(uv, dir);
  float across = dot(uv, vec2(-dir.y, dir.x)) - uBandOffset - 0.22 * sin(along * 2.3 + t * 3.0) - (q.x - 0.5) * 0.35;
  float river = exp(-across * across / (uBandWidth * uBandWidth));

  float raw = n + river * uBand * 0.5 + (uDensity - 0.5) * 0.5;
  float d = smoothstep(uThreshold, uThreshold + uSoftness, raw);
  d = clamp(d + lamp * uLens * 0.45 + ring * 0.55, 0.0, 1.0);

  for (int i = 0; i < ${MAX_SPARKS}; i++) {
    if (i >= uSparkCount) break;
    vec4 s = uSpark[i];
    vec4 b = uSparkB[i];
    float grow = smoothstep(0.0, 0.6, uTime - s.w);
    float dist = length(pos - s.xy - shift(1.2));
    d += exp(-dist / max(b.w * 2.2 * (1.0 + b.z * 0.6), 1.0)) * 0.55 * grow;
  }

  float hz = smoothstep(0.25, 0.75, n + river * 0.25) * uHaze;
  float tone = fbm(p * 0.45 + vec2(11.0, -3.0) + t * 0.2);
  return vec3(clamp(d, 0.0, 1.0), hz, tone);
}

void main(){
  vec2 resCss = uRes / uDpr;
  vec2 css = gl_FragCoord.xy / uDpr;
  float px = max(uPixel, 1.0);
  vec2 cell = floor(css / px);
  vec2 cellC = (cell + 0.5) * px;
  vec2 f = fract(css / px) - 0.5;
  float L = max(uLevels, 2.0);
  float dith = bayer4(cell);

  vec3 g = field(cellC, resCss);
  vec3 hazeCol = mix(uHazeColor, uDuskColor, smoothstep(0.38, 0.62, g.z));
  float dq = clamp(floor(g.x * L + dith) / L, 0.0, 1.0);
  float hq = floor(g.y * 3.0 + dith) / 3.0;
  vec3 bg = mix(uVoidColor, hazeCol, hq * 0.7);
  bg = mix(bg, ramp(dq * 0.7, hazeCol) * 0.42, smoothstep(0.0, 0.3, dq));
  float r = mix(uDotMin, uDotMax, sqrt(dq));
  float dotMask = step(length(f), r);
  vec3 dotCol = dq < 0.01 ? mix(uVoidColor, hazeCol, 0.35 + hq * 0.5) : ramp(min(dq + 0.1, 1.0), hazeCol);
  vec3 col = mix(bg, dotCol, dotMask);

  vec3 starAcc = vec3(0.0);
  float starA = 0.0;
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float depth = 0.3 + fl * 0.4;
    float gpx = px * (l == 2 ? 2.0 : 1.0);
    vec2 sp = css + shift(depth) + vec2(0.0, floor(uTime * uStarDrift * depth));
    vec2 id = floor(sp / gpx);
    vec2 fr = fract(sp / gpx) - 0.5;
    float prob = uStars * (l == 0 ? 0.009 : l == 1 ? 0.014 : 0.01);
    float h = hash12(id + fl * 71.3);
    if (h > 1.0 - prob) {
      float h2 = hash12(id * 1.7 + 3.1 + fl);
      float tw = 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * uTwinkle * (0.6 + h2 * 2.5) + h2 * 40.0));
      float rad = l == 2 ? 0.42 : 0.26 + h2 * 0.22;
      float m = step(length(fr), rad);
      vec3 c = (l == 0 || h2 > 0.82) ? uStarColor : uHotColor;
      starAcc = max(starAcc, c * m * tw);
      starA = max(starA, m * tw);
    }
  }
  col = mix(col, starAcc / max(starA, 1e-3), starA * (1.0 - g.x * 0.55));

  if (uPlanet.w > 0.5) {
    vec2 pc = uPlanet.xy + shift(0.8);
    float R = uPlanet.z;
    vec2 dc = cellC - pc;
    if (length(dc) < R) {
      vec2 n2 = dc / R;
      float z = sqrt(max(1.0 - dot(n2, n2), 0.0));
      float lit = clamp(dot(vec3(n2, z), normalize(vec3(-0.45, 0.55, 0.7))), 0.0, 1.0);
      float surf = fbm(vec2(n2.x * 1.4 + uTime * 0.015, n2.y * 4.2) * 1.6 + 9.0);
      float pd = clamp(lit * 1.05 - smoothstep(0.55, 0.75, surf) * 0.45 * (1.0 - lit * 0.5) + 0.05, 0.0, 1.0);
      float pq = floor(pd * L + dith) / L;
      vec3 pbg = mix(mix(uVoidColor, uWineColor, 0.35), uWineColor, pq);
      float pr = mix(0.2, 0.62, sqrt(pq));
      vec3 pdot = ramp(min(pq * 0.85 + 0.25, 1.0), hazeCol);
      col = mix(pbg, pdot, step(length(f), pr));
    }
  }

  vec2 sh = shift(1.2);
  for (int i = 0; i < ${MAX_SPARKS}; i++) {
    if (i >= uSparkCount) break;
    vec4 s = uSpark[i];
    vec4 b = uSparkB[i];
    float age = uTime - s.w;
    if (age < 0.0) continue;
    float grow = smoothstep(0.0, 0.55, age) * (1.0 + 0.3 * exp(-age * 3.0) * sin(age * 13.0));
    float tw = 0.84 + 0.16 * sin(uTime * uTwinkle * 1.7 + b.y);
    float flare = 1.0 + b.z * 0.6;
    float reach = s.z * grow * tw * flare;
    float core = b.w * grow * flare;
    vec3 tint = mix(uHotColor, uStarColor, b.x);
    vec2 c = s.xy + sh;
    vec2 d = css - c;
    float th = uSpikeWidth * 0.5 + 0.25;
    float hx = step(abs(d.y), th) * pow(max(1.0 - abs(d.x) / max(reach, 1.0), 0.0), 1.1);
    float vy = step(abs(d.x), th) * pow(max(1.0 - abs(d.y) / max(reach, 1.0), 0.0), 1.1);
    vec2 rd = vec2(d.x + d.y, d.x - d.y) * 0.7071;
    float diag = step(0.5, core / px - 1.5) * 0.45 * max(
      step(abs(rd.y), th) * pow(max(1.0 - abs(rd.x) / max(reach * 0.22, 1.0), 0.0), 2.0),
      step(abs(rd.x), th) * pow(max(1.0 - abs(rd.y) / max(reach * 0.22, 1.0), 0.0), 2.0));
    col = mix(col, tint, clamp(max(max(hx, vy), diag), 0.0, 1.0));
    float hp = px * 0.5;
    vec2 dcell = (floor(css / hp) + 0.5) * hp - (floor(c / hp) + 0.5) * hp;
    float disc = step(length(dcell), core);
    float glow = exp(-length(d) / max(core * 1.4, 1.0)) * (1.0 - disc);
    col += tint * glow * 0.35;
    col = mix(col, tint, disc);
    float cross = max(step(abs(d.y), th) * step(abs(d.x), core * 0.85),
                      step(abs(d.x), th) * step(abs(d.y), core * 0.85));
    col = mix(col, uStarColor, cross * disc * 0.9);
  }

  vec2 vu = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(vu * vec2(uRes.x / uRes.y, 1.0) * 1.1));
  col += (hash12(floor(css) + fract(uTime) * 91.0) - 0.5) * uGrain;
  frag = vec4(max(col, vec3(0.0)), 1.0);
}`;

  function nebulaMulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function layoutSparkles(seed, count) {
    var rand = nebulaMulberry32(seed);
    var out = [];
    var n = Math.max(0, Math.min(Math.floor(count), MAX_SPARKS));
    for (var i = 0; i < n; i++) {
      var hero = i === 0;
      var pale = i === 1;
      var x = 0.5, y = 0.5;
      for (var tries = 0; tries < 40; tries++) {
        x = 0.08 + 0.84 * rand();
        y = hero ? 0.58 + 0.28 * rand() : 0.08 + 0.84 * rand();
        var clear = out.every(function (s) { return Math.hypot(s.x - x, s.y - y) > (hero ? 0.2 : 0.13); });
        if (clear) break;
      }
      out.push({
        x: x, y: y,
        reach: hero ? 0.2 + 0.05 * rand() : pale ? 0.08 + 0.03 * rand() : 0.025 + 0.055 * rand(),
        core: hero ? 0.024 : pale ? 0.011 : 0.004 + 0.006 * rand(),
        tint: pale ? 1 : 0,
        phase: rand() * 6.283,
        born: -10,
        user: false
      });
    }
    return out;
  }
  function pushSparkle(list, next, max) {
    if (max === undefined) max = MAX_SPARKS;
    if (list.length < max) { list.push(next); return list; }
    var oldest = -1;
    for (var i = 0; i < list.length; i++) { if (list[i].user) { oldest = i; break; } }
    if (oldest === -1) return list;
    return list.slice(0, oldest).concat(list.slice(oldest + 1), [next]);
  }
  function nebulaHexToRgb(hex) {
    var h = String(hex).trim().replace(/^#/, "");
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return [0, 0, 0];
    var v = parseInt(h, 16);
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  }
  function driftPos(t) {
    var x = 0.5 + 0.32 * Math.sin(t * 0.21) + 0.1 * Math.sin(t * 0.077 + 1.3);
    var y = 0.5 + 0.26 * Math.cos(t * 0.17) + 0.12 * Math.cos(t * 0.053 + 4.2);
    return [Math.min(Math.max(x, 0.05), 0.95), Math.min(Math.max(y, 0.05), 0.95)];
  }

  function mountHalftone(host, opts) {
    var o = opts || {};
    var P = Object.assign({}, NEBULA_DEFAULTS, NEBULA_PRESETS[o.preset] || {}, o.params || {});
    var interactive = o.interactive !== false;
    var maxDpr = o.maxDpr || 2;
    var layer = engineLayer(host, 'halftone', false);
    layer.style.position = 'absolute';
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    layer.appendChild(canvas);
    var root = layer;

    var gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, powerPreference: "high-performance" });
    if (!gl) {
      /* the component's own failed-branch look: a deep-space wash */
      layer.style.background = "linear-gradient(180deg,#050309 0%,#161a38 45%,#5c0d31 80%,#c01245 100%)";
      return layer;
    }
    var compile2 = function (type, src) {
      var s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { gl.deleteShader(s); return null; }
      return s;
    };
    var vs = compile2(gl.VERTEX_SHADER, NEBULA_VERT);
    var fs = compile2(gl.FRAGMENT_SHADER, NEBULA_FRAG);
    var program = vs && fs ? gl.createProgram() : null;
    if (!program || !vs || !fs) {
      layer.style.background = "linear-gradient(180deg,#050309 0%,#161a38 45%,#5c0d31 80%,#c01245 100%)";
      return layer;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { gl.deleteProgram(program); return layer; }

    var loc = function (n) { return gl.getUniformLocation(program, n); };
    var tuned = NEBULA_UNIFORMS.map(function (s) { return [loc(nebUName(s[0])), s[0], s[1]]; });
    var U = {
      res: loc("uRes"), dpr: loc("uDpr"), time: loc("uTime"),
      pointer: loc("uPointer"), pointerOn: loc("uPointerOn"), look: loc("uLook"),
      sparkCount: loc("uSparkCount"), spark: loc("uSpark"), sparkB: loc("uSparkB"),
      ripple: loc("uRipple"), planet: loc("uPlanet")
    };
    var vao = gl.createVertexArray();

    var cssW = 1, cssH = 1, dpr = 1;
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches || false;
    var paint = function () {};
    var resize = function () {
      dpr = Math.min(window.devicePixelRatio || 1, Math.max(maxDpr, 0.5), window.DK_MAX_DPR || 9);
      cssW = Math.max(canvas.clientWidth, 1);
      cssH = Math.max(canvas.clientHeight, 1);
      var w = Math.floor(cssW * dpr);
      var h = Math.floor(cssH * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      if (reduced) paint();
    };

    var sparks = layoutSparkles(P.seed, P.sparkles);
    var laidOut = P.seed + ":" + P.sparkles;
    var flare = new Float32Array(MAX_SPARKS);
    var sparkA = new Float32Array(MAX_SPARKS * 4);
    var sparkB = new Float32Array(MAX_SPARKS * 4);
    var ripples = new Float32Array(MAX_RIPPLES * 4);
    var rippleNext = 0;

    var FROZEN = 14;
    var t0 = performance.now();
    var clock = function () { return reduced ? FROZEN : ((performance.now() - t0) / 1000) * P.speed; };
    var lastClock = 0;

    var targetX = 0.5, targetY = 0.5, lampX = 0.5, lampY = 0.5, lookX = 0, lookY = 0, lampOn = 0;
    var inside = false, lastTouched = -1e9;

    var toUv = function (e) {
      var r = canvas.getBoundingClientRect();
      return [
        Math.min(Math.max((e.clientX - r.left) / Math.max(r.width, 1), 0), 1),
        Math.min(Math.max(1 - (e.clientY - r.top) / Math.max(r.height, 1), 0), 1)
      ];
    };
    var onMove = function (e) {
      if (!interactive) return;
      var uv = toUv(e); targetX = uv[0]; targetY = uv[1];
      inside = true;
      lastTouched = performance.now() / 1000;
    };
    var onLeave = function () { inside = false; };
    var onDown = function (e) {
      if (!interactive || e.button > 0) return;
      if (e.target && e.target.closest && e.target.closest("a,button,input,textarea,select,label,[role=button]")) return;
      var uv = toUv(e);
      targetX = uv[0]; targetY = uv[1];
      inside = true;
      lastTouched = performance.now() / 1000;
      var now = clock();
      var rand = Math.random();
      sparks = pushSparkle(sparks, {
        x: uv[0], y: uv[1],
        reach: 0.045 + 0.08 * rand,
        core: 0.006 + 0.008 * rand,
        tint: Math.random() < 0.2 ? 1 : 0,
        phase: Math.random() * 6.283,
        born: reduced ? now - 10 : now,
        user: true
      });
      ripples.set([uv[0] * cssW, uv[1] * cssH, now, reduced ? 0 : 1], rippleNext * 4);
      rippleNext = (rippleNext + 1) % MAX_RIPPLES;
      if (reduced) paint();
    };
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointerleave", onLeave);
    root.addEventListener("pointercancel", onLeave);

    paint = function () {
      var p = P;
      var key = p.seed + ":" + p.sparkles;
      if (key !== laidOut) {
        sparks = layoutSparkles(p.seed, p.sparkles).concat(sparks.filter(function (s) { return s.user; })).slice(0, MAX_SPARKS);
        laidOut = key;
      }
      var t = clock();
      var dt = Math.min(Math.max(t - lastClock, 0), 0.1);
      lastClock = t;

      var idle = !inside || performance.now() / 1000 - lastTouched > 6;
      var gp = driftPos(t * 0.6);
      var wantX = idle ? gp[0] : targetX;
      var wantY = idle ? gp[1] : targetY;
      var k = reduced ? 1 : 1 - Math.exp(-dt * (idle ? 1.5 : 7));
      lampX += (wantX - lampX) * k;
      lampY += (wantY - lampY) * k;
      lookX += ((wantX - 0.5) * 2 - lookX) * k;
      lookY += ((wantY - 0.5) * 2 - lookY) * k;
      var onTarget = interactive && !reduced ? (idle ? 0.55 : 1) : 0;
      lampOn += (onTarget - lampOn) * (reduced ? 1 : 1 - Math.exp(-dt * 3));

      var minSide = Math.min(cssW, cssH);
      var n = Math.min(sparks.length, MAX_SPARKS);
      for (var i = 0; i < n; i++) {
        var s = sparks[i];
        var reach = s.reach * minSide;
        var d = Math.hypot(s.x * cssW - lampX * cssW, s.y * cssH - lampY * cssH);
        var want = interactive && !reduced ? Math.exp(-(d * d) / Math.max(reach * reach * 0.6, 400)) : 0;
        flare[i] += (want - flare[i]) * (reduced ? 1 : 1 - Math.exp(-dt * 6));
        sparkA.set([s.x * cssW, s.y * cssH, reach, s.born], i * 4);
        sparkB.set([s.tint, s.phase, flare[i], Math.max(s.core * minSide, 1.5)], i * 4);
      }

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      for (var u = 0; u < tuned.length; u++) {
        var slot = tuned[u];
        var v = p[slot[1]];
        if (slot[2] === "c") gl.uniform3fv(slot[0], nebulaHexToRgb(v));
        else gl.uniform1f(slot[0], v);
      }
      gl.uniform2f(U.res, canvas.width, canvas.height);
      gl.uniform1f(U.dpr, canvas.width / cssW);
      gl.uniform1f(U.time, t);
      gl.uniform2f(U.pointer, lampX * cssW, lampY * cssH);
      gl.uniform1f(U.pointerOn, lampOn);
      gl.uniform2f(U.look, lookX, lookY);
      gl.uniform1i(U.sparkCount, n);
      gl.uniform4fv(U.spark, sparkA);
      gl.uniform4fv(U.sparkB, sparkB);
      gl.uniform4fv(U.ripple, ripples);
      gl.uniform4f(U.planet, p.planetX * cssW, p.planetY * cssH, p.planetRadius * minSide, p.planet ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    var raf = 0, visible = true;
    var frame = function () {
      raf = 0;
      paint();
      if (visible && !document.hidden) raf = requestAnimationFrame(frame);
    };
    var wake = function () {
      if (!reduced && !raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    };
    var io = new IntersectionObserver(function (entries) {
      visible = entries.some(function (e) { return e.isIntersecting; });
      wake();
    });
    io.observe(root);
    document.addEventListener("visibilitychange", wake);
    resize();
    var observer = new ResizeObserver(resize);
    observer.observe(canvas);
    paint();
    if (!reduced) wake();

    remember(host, function () {
      cancelAnimationFrame(raf);
      observer.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", wake);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointercancel", onLeave);
      gl.getExtension('WEBGL_lose_context') && gl.getExtension('WEBGL_lose_context').loseContext();
    });
    return layer;
  }

  /* ==================================================================== *
   *  3. BEAMS BACKGROUND — kokonut-labs/kokonutui commit 031200f (MIT)   *
   *  Verbatim engine. Deviation (documented): the canvas sizes to the    *
   *  hero box instead of the window, and dark mode falls back to the     *
   *  host's luminance when the page has no .dark class contract.         *
   * ==================================================================== */
  var BEAMS_MINIMUM_BEAMS = 20;
  var BEAMS_OPACITY_MAP = { subtle: 0.7, medium: 0.85, strong: 1 };

  function beamsCreateBeam(width, height, isDarkMode) {
    var angle = -35 + Math.random() * 10;
    var hueBase = isDarkMode ? 190 : 210;
    var hueRange = isDarkMode ? 70 : 50;
    return {
      x: Math.random() * width * 1.5 - width * 0.25,
      y: Math.random() * height * 1.5 - height * 0.25,
      width: 30 + Math.random() * 60,
      length: height * 2.5,
      angle: angle,
      speed: 0.6 + Math.random() * 1.2,
      opacity: 0.12 + Math.random() * 0.16,
      hue: hueBase + Math.random() * hueRange,
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: 0.02 + Math.random() * 0.03
    };
  }

  function mountBeams(host, opts) {
    var o = opts || {};
    var intensity = BEAMS_OPACITY_MAP[o.intensity] ? o.intensity : 'strong';
    var layer = engineLayer(host, 'beams', false);
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;filter:blur(15px);';
    layer.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) return layer;

    var prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches || false;
    var isDark = false;
    try {
      isDark = document.documentElement.classList.contains('dark');
      if (!isDark) { /* luminance fallback for store pages without the .dark contract */
        var bg = getComputedStyle(host).backgroundColor || '#000';
        var m = bg.match(/(\d+(\.\d+)?)/g);
        if (m && m.length >= 3) {
          var lum = (0.299 * +m[0] + 0.587 * +m[1] + 0.114 * +m[2]) / (m.length > 3 && +m[3] < 0.5 ? 255 : 255);
          isDark = lum < 0.45;
        }
      }
    } catch (_e) {}
    var observer = null;
    if (typeof MutationObserver === 'function') {
      observer = new MutationObserver(function () {
        isDark = document.documentElement.classList.contains('dark');
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }

    var width = 0, height = 0, beams = [], animationFrame = 0;
    var updateCanvasSize = function () {
      var dpr = Math.min(window.devicePixelRatio || 1, window.DK_MAX_DPR || 9);
      width = Math.max(1, host.clientWidth || window.innerWidth);
      height = Math.max(1, host.clientHeight || window.innerHeight);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var totalBeams = BEAMS_MINIMUM_BEAMS * 1.5;
      beams = [];
      for (var i = 0; i < totalBeams; i++) beams.push(beamsCreateBeam(width, height, isDark));
    };
    var handleResize = function () {
      updateCanvasSize();
      if (prefersReducedMotion) animate();
    };
    updateCanvasSize();
    window.addEventListener('resize', handleResize);

    function resetBeam(beam, index, totalBeams) {
      var column = index % 3;
      var spacing = width / 3;
      var hueBase = isDark ? 190 : 210;
      var hueRange = isDark ? 70 : 50;
      beam.y = height + 100;
      beam.x = column * spacing + spacing / 2 + (Math.random() - 0.5) * spacing * 0.5;
      beam.width = 100 + Math.random() * 100;
      beam.speed = 0.5 + Math.random() * 0.4;
      beam.hue = hueBase + (index * hueRange) / totalBeams;
      beam.opacity = 0.2 + Math.random() * 0.1;
      return beam;
    }
    function drawBeam(c, beam) {
      c.save();
      c.translate(beam.x, beam.y);
      c.rotate((beam.angle * Math.PI) / 180);
      var pulsingOpacity = beam.opacity * (0.8 + Math.sin(beam.pulse) * 0.2) * BEAMS_OPACITY_MAP[intensity];
      var gradient = c.createLinearGradient(0, 0, 0, beam.length);
      var saturation = isDark ? "85%" : "75%";
      var lightness = isDark ? "65%" : "45%";
      gradient.addColorStop(0, "hsla(" + beam.hue + ", " + saturation + ", " + lightness + ", 0)");
      gradient.addColorStop(0.1, "hsla(" + beam.hue + ", " + saturation + ", " + lightness + ", " + pulsingOpacity * 0.5 + ")");
      gradient.addColorStop(0.4, "hsla(" + beam.hue + ", " + saturation + ", " + lightness + ", " + pulsingOpacity + ")");
      gradient.addColorStop(0.6, "hsla(" + beam.hue + ", " + saturation + ", " + lightness + ", " + pulsingOpacity + ")");
      gradient.addColorStop(0.9, "hsla(" + beam.hue + ", " + saturation + ", " + lightness + ", " + pulsingOpacity * 0.5 + ")");
      gradient.addColorStop(1, "hsla(" + beam.hue + ", " + saturation + ", " + lightness + ", 0)");
      c.fillStyle = gradient;
      c.fillRect(-beam.width / 2, 0, beam.width, beam.length);
      c.restore();
    }
    function animate() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.filter = "blur(35px)";
      var totalBeams = beams.length;
      for (var i = 0; i < beams.length; i++) {
        var beam = beams[i];
        if (!prefersReducedMotion) {
          beam.y -= beam.speed;
          beam.pulse += beam.pulseSpeed;
          if (beam.y + beam.length < -100) resetBeam(beam, i, totalBeams);
        }
        drawBeam(ctx, beam);
      }
      if (!prefersReducedMotion) animationFrame = requestAnimationFrame(animate);
    }
    animate();

    remember(host, function () {
      window.removeEventListener('resize', handleResize);
      if (animationFrame) cancelAnimationFrame(animationFrame);
      if (observer) observer.disconnect();
    });
    return layer;
  }

  /* ==================================================================== *
   *  2. IMAGE STREAM HERO — ruixen.com/r/image-stream-hero               *
   *  Verbatim: CorridorPath PATH, the keyframes() generator formula,     *
   *  the corridor DOM structure, cards=9, speed=18, axis=55.             *
   * ==================================================================== */
  var ISH_PATH = {
    perspective: 30,
    cardWidth: 18,
    cardHeight: 25,
    cardRadius: 0.4,
    birthHeight: 2.6,
    exitHeight: 46,
    railBirth: -11,
    railExit: 44,
    fan: 3.3,
    turnBirth: 6,
    turnExit: 28,
    stops: 24
  };

  function ishKeyframes(dir, name, p) {
    var steps = [];
    for (var s = 0; s <= p.stops; s++) {
      var u = s / p.stops;
      var scale = (p.birthHeight / p.cardHeight) * Math.pow(p.exitHeight / p.birthHeight, u);
      var z = p.perspective * (1 - 1 / scale);
      var rail = p.railExit - (p.railExit - p.railBirth) * Math.pow(1 - u, p.fan);
      var turn = p.turnBirth + (p.turnExit - p.turnBirth) * u;
      steps.push((u * 100).toFixed(2) + '%{transform:translate3d(' + (dir * rail).toFixed(2) + 'cqw,0,' + z.toFixed(2) + 'cqw) rotateY(' + (-dir * turn).toFixed(2) + 'deg)}');
    }
    return '@keyframes ' + name + '{' + steps.join('') + '}';
  }

  function mountImageStream(host, opts) {
    var o = opts || {};
    var p = Object.assign({}, ISH_PATH, o.path || {});
    var cards = o.cards != null ? o.cards : 9;
    var speed = o.speed != null ? o.speed : 18;
    var axis = o.axis != null ? o.axis : 55;
    var images = imgsFrom(o);
    var uid = 'dk' + Math.random().toString(36).slice(2, 8);
    var right = 'ish-r-' + uid;
    var left = 'ish-l-' + uid;
    var card = 'ish-c-' + uid;

    var layer = engineLayer(host, 'image-stream', false);
    layer.style.containerType = 'inline-size';

    var css = ishKeyframes(1, right, p) + ishKeyframes(-1, left, p) +
      '@media(prefers-reduced-motion:reduce){.' + card + '{animation-play-state:paused}}';
    var st = document.createElement('style');
    st.textContent = css;
    layer.appendChild(st);

    var corridor = document.createElement('div');
    corridor.setAttribute('aria-hidden', 'true');
    corridor.style.cssText = 'pointer-events:none;position:absolute;inset:0;perspective:' + p.perspective + 'cqw;perspective-origin:50% ' + axis + '%;';
    var stage = document.createElement('div');
    stage.style.cssText = 'position:absolute;inset:0;transform-style:preserve-3d;';
    corridor.appendChild(stage);
    layer.appendChild(corridor);

    [right, left].forEach(function (name) {
      var dir = name === right ? 1 : -1;
      for (var i = 0; i < cards; i++) {
        var el = document.createElement('div');
        el.className = card;
        el.style.cssText = 'position:absolute;left:50%;top:' + axis + '%;width:' + p.cardWidth + 'cqw;height:' + p.cardHeight + 'cqw;margin-left:' + (-p.cardWidth / 2) + 'cqw;margin-top:' + (-p.cardHeight / 2) + 'cqw;border-radius:' + p.cardRadius + 'cqw;overflow:hidden;animation:' + name + ' ' + speed + 's linear infinite;animation-delay:' + (-(i * speed) / cards) + 's;backface-visibility:hidden;';
        var src = images[i % Math.max(images.length, 1)];
        if (src) {
          var img = document.createElement('img');
          img.src = src;
          img.alt = '';
          img.loading = 'lazy';
          img.decoding = 'async';
          img.draggable = false;
          img.style.cssText = 'height:100%;width:100%;object-fit:cover;';
          el.appendChild(img);
        }
        stage.appendChild(el);
      }
    });
    return layer;
  }

  /* ==================================================================== *
   *  5. INFINITE PERSPECTIVE SLIDER — Hyperiux-Immersion-Labs            *
   *  Verbatim constants, visibility gate, suspended raf, lerp/clamp,     *
   *  state machine, positionCards loop, wheel/drag/touch handlers,       *
   *  resize ladder. Documented deviations: gsap.quickSetter replaced     *
   *  with direct style writes (same transforms), SplitText hover text    *
   *  omitted, cards are the store's product images.                      *
   * ==================================================================== */
  var IPS_CONSTANTS = {
    VELOCITY_LERP: 0.09,
    MOBILE_BREAKPOINT: 640,
    TABLET_BREAKPOINT: 1025,
    MOBILE_CARD_WIDTH: 240,
    MOBILE_CARD_GAP: 16,
    TABLET_CARD_WIDTH: 380,
    TABLET_CARD_GAP: 20,
    ROTATION_SENSITIVITY: 0.025,
    ROTATION_DAMP: 0.1,
    ROTATION_LERP: 0.12,
    ACTIVE_CONTENT_CLEAR_DELTA: 2,
    SCROLL_STOP_DELAY: 180,
    DEFAULT_ROOT_MARGIN: '256px',
    perspective: 2200,
    scrollSpeed: 1,
    scrollLerp: 0.1,
    maxRotation: 80
  };

  function ipsLerp(a, b, n) { return a + (b - a) * n; }
  function ipsClamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  function mountPerspectiveSlider(host, opts) {
    var o = opts || {};
    var perspective = o.perspective != null ? o.perspective : IPS_CONSTANTS.perspective;
    var scrollSpeed = o.scrollSpeed != null ? o.scrollSpeed : IPS_CONSTANTS.scrollSpeed;
    var scrollLerp = o.scrollLerp != null ? o.scrollLerp : IPS_CONSTANTS.scrollLerp;
    var maxRotation = o.maxRotation != null ? o.maxRotation : IPS_CONSTANTS.maxRotation;
    var images = imgsFrom(o);
    var layer = engineLayer(host, 'ips', true);
    layer.style.touchAction = 'none';
    layer.style.overflow = 'hidden';

    var strip = document.createElement('div');
    strip.style.cssText = 'pointer-events:none;position:relative;display:flex;align-items:center;height:100%;overflow:hidden;perspective:' + perspective + 'px;';
    var inner = document.createElement('div');
    inner.style.cssText = 'transform-style:preserve-3d;position:relative;width:100%;';
    strip.appendChild(inner);
    layer.appendChild(strip);

    var viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
    var cardWidth = 320, cardGap = 24, cardHeight = 'calc(50vh + 96px)';
    var metrics = function () {
      var isMobile = viewportWidth < IPS_CONSTANTS.MOBILE_BREAKPOINT;
      var isTablet = viewportWidth >= IPS_CONSTANTS.MOBILE_BREAKPOINT && viewportWidth < IPS_CONSTANTS.TABLET_BREAKPOINT;
      cardWidth = isMobile ? IPS_CONSTANTS.MOBILE_CARD_WIDTH : isTablet ? IPS_CONSTANTS.TABLET_CARD_WIDTH : (o.cardWidth || 320);
      cardGap = isMobile ? IPS_CONSTANTS.MOBILE_CARD_GAP : isTablet ? IPS_CONSTANTS.TABLET_CARD_GAP : (o.cardGap || 24);
      cardHeight = isMobile ? 'calc(40vh + 72px)' : isTablet ? 'calc(45vh + 84px)' : 'calc(50vh + 96px)';
      inner.style.height = cardHeight;
    };
    metrics();

    var cardEls = [];
    var buildCards = function () {
      inner.innerHTML = '';
      cardEls = [];
      if (!images.length) return;
      for (var i = 0; i < images.length; i++) {
        var cardEl = document.createElement('div');
        cardEl.style.cssText = 'pointer-events:auto;position:absolute;left:0;top:0;opacity:1;will-change:transform;width:' + cardWidth + 'px;height:' + cardHeight + ';transform-origin:center center;transform:translateZ(1px);overflow:hidden;';
        cardEl.style.background = 'rgba(127,127,127,0.08)';
        var img = document.createElement('img');
        img.src = images[i % images.length];
        img.alt = '';
        img.draggable = false;
        img.style.cssText = 'position:absolute;inset:0;height:100%;width:100%;object-fit:cover;';
        cardEl.appendChild(img);
        inner.appendChild(cardEl);
        cardEls.push(cardEl);
      }
    };
    buildCards();

    var state = {
      current: 0, target: 0, velocity: 0, smoothVelocity: 0,
      rotationVelocity: 0, currentRotation: 0, prevDirection: 0,
      isDragging: false, lastX: 0
    };
    var isScrolling = false, scrollStopTimer = null;
    var lastY = 0;

    var clearActiveContent = function () {};
    var markScrolling = function () {
      isScrolling = true;
      clearActiveContent();
      if (scrollStopTimer) window.clearTimeout(scrollStopTimer);
      scrollStopTimer = window.setTimeout(function () { isScrolling = false; }, IPS_CONSTANTS.SCROLL_STOP_DELAY);
    };

    var positionCards = function (offset, rotation) {
      if (!inner || !images.length) return;
      var cards2 = inner.children;
      var count = images.length;
      var loopWidth = count * (cardWidth + cardGap);
      var viewW = window.innerWidth;
      var centerX = viewW / 2;
      var centreOffset = centerX - cardWidth / 2;
      for (var index = 0; index < cards2.length; index += 1) {
        var x = index * (cardWidth + cardGap) - offset + centreOffset;
        x = ((x % loopWidth) + loopWidth) % loopWidth;
        if (x > loopWidth - (cardWidth + cardGap)) { x -= loopWidth; }
        cards2[index].style.transform = 'translate3d(' + x + 'px,0,0) rotateY(' + rotation + 'deg)';
      }
    };

    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches || false;
    var loopWidth = images.length * (cardWidth + cardGap);
    var tick = function () {
      if (reducedMotion) {
        state.current = state.target;
        state.velocity = 0; state.smoothVelocity = 0; state.rotationVelocity = 0; state.currentRotation = 0;
      } else {
        state.current = ipsLerp(state.current, state.target, scrollLerp);
        state.velocity = state.target - state.current;
        state.smoothVelocity = ipsLerp(state.smoothVelocity, state.velocity, IPS_CONSTANTS.VELOCITY_LERP);
        state.rotationVelocity = ipsLerp(state.rotationVelocity, state.velocity, IPS_CONSTANTS.ROTATION_DAMP);
        var absVel = Math.abs(state.rotationVelocity);
        var sign = Math.sign(state.rotationVelocity);
        var targetRotation = sign * absVel * IPS_CONSTANTS.ROTATION_SENSITIVITY;
        state.currentRotation = ipsLerp(state.currentRotation, targetRotation, IPS_CONSTANTS.ROTATION_LERP);
      }
      var finalRotation = ipsClamp(state.currentRotation, -maxRotation, maxRotation);
      if (Math.abs(state.current - state.target) < 0.05) {
        var shift = Math.round(state.current / loopWidth) * loopWidth;
        state.current -= shift;
        state.target -= shift;
      }
      positionCards(state.current, finalRotation);
    };

    /* the component's own suspended-raf gate, reduced to what a layer needs */
    var onscreen = true, running = true, rafId = null, tabVisible = true;
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) onscreen = entries[i].isIntersecting;
      sync();
    }, { rootMargin: IPS_CONSTANTS.DEFAULT_ROOT_MARGIN, threshold: 0 });
    io.observe(layer);
    var isActive = function () { return onscreen && tabVisible && !document.hidden; };
    var tickRaf = function (time) {
      rafId = null;
      if (!running || !isActive()) return;
      tick();
      if (running && isActive()) rafId = requestAnimationFrame(tickRaf);
    };
    var sync = function () {
      if (running && isActive()) { if (rafId == null) rafId = requestAnimationFrame(tickRaf); }
      else if (rafId != null) { cancelAnimationFrame(rafId); rafId = null; }
    };
    var onVisibilityChange = function () { tabVisible = !document.hidden; sync(); };
    document.addEventListener('visibilitychange', onVisibilityChange);

    var onWheel = function (event) {
      var delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (Math.abs(delta) >= IPS_CONSTANTS.ACTIVE_CONTENT_CLEAR_DELTA) markScrolling();
      state.target += delta * scrollSpeed;
    };
    var onDown = function (clientX, clientY) {
      state.isDragging = true;
      state.lastX = clientX;
      lastY = clientY || 0;
      markScrolling();
    };
    var onMove = function (clientX, clientY) {
      if (!state.isDragging) return;
      var deltaX = clientX - state.lastX;
      var deltaY = clientY === undefined ? 0 : clientY - lastY;
      var delta = Math.abs(deltaY) > Math.abs(deltaX) ? deltaY : deltaX;
      state.lastX = clientX;
      if (clientY !== undefined) lastY = clientY;
      if (Math.abs(delta) >= IPS_CONSTANTS.ACTIVE_CONTENT_CLEAR_DELTA) markScrolling();
      state.target += -delta * scrollSpeed;
    };
    var onUp = function () { state.isDragging = false; };
    var handleMouseDown = function (e) { onDown(e.clientX); };
    var handleMouseMove = function (e) { onMove(e.clientX); };
    var handleTouchStart = function (e) { onDown(e.touches[0].clientX, e.touches[0].clientY); };
    var handleTouchMove = function (e) { onMove(e.touches[0].clientX, e.touches[0].clientY); };
    var onResize = function () {
      viewportWidth = window.innerWidth;
      metrics();
      buildCards();
      markScrolling();
      positionCards(state.current, state.currentRotation);
    };

    state.current = 0; state.target = 0; state.velocity = 0;
    state.smoothVelocity = 0; state.rotationVelocity = 0; state.currentRotation = 0;
    positionCards(0, 0);

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', onUp);
    sync();

    remember(host, function () {
      running = false;
      if (scrollStopTimer) window.clearTimeout(scrollStopTimer);
      if (rafId != null) cancelAnimationFrame(rafId);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', onUp);
    });
    return layer;
  }

  /* ==================================================================== *
   *  6. ASTRONOMY CLUB BUBBLES — Kedhareswer astro-association-template  *
   *  Verbatim: clamp, mulberry32, buildBubbles, the live canvas Bubbles  *
   *  draw/loop/pointer/pop engine (logo/text masks omitted — the store   *
   *  hero needs none), plus bubbleCss for small surfaces.                *
   * ==================================================================== */
  function astroClamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function astroMulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function astroBuildBubbles(seed, w, h, nColors, density, scale) {
    if (density === undefined) density = 1;
    if (scale === undefined) scale = 1;
    var rnd = astroMulberry32(seed);
    var unit = Math.max(6, Math.min(w, h) * 0.12 * scale);
    var n = Math.round(astroClamp(((w * h) / (unit * unit * 1.25)) * density, 12, 1400));
    var out = [];
    for (var i = 0; i < n; i++) {
      var r = unit * (0.22 + 1.3 * Math.pow(rnd(), 2.3));
      out.push({
        x: rnd() * (w + r) - r / 2,
        y: rnd() * (h + r) - r / 2,
        r: r,
        c: 1 + Math.floor(rnd() * Math.max(1, nColors - 1)),
        ph: rnd() * Math.PI * 2,
        amp: 1 + rnd() * 3.5,
        sp: 0.25 + rnd() * 0.6
      });
    }
    return out.sort(function (a, b) { return b.r - a.r; });
  }
  function astroBubbleCss(seed, colors, n, maxR) {
    if (n === undefined) n = 34;
    if (maxR === undefined) maxR = 46;
    var rnd = astroMulberry32(seed);
    var layers = [];
    for (var i = 0; i < n; i++) {
      var r = Math.round(6 + (maxR - 6) * Math.pow(rnd(), 1.8));
      var x = Math.round(rnd() * 100);
      var y = Math.round(rnd() * 100);
      var c = colors[1 + Math.floor(rnd() * Math.max(1, colors.length - 1))] || colors[0];
      layers.push("radial-gradient(circle at " + x + "% " + y + "%, " + c + " 0 " + r + "px, transparent " + (r + 0.6) + "px)");
    }
    return layers.reverse().join(", ") + ", " + (colors[0] || "#2b3bff");
  }
  var ASTRO_COBALT = ["#2f47ff", "#1a2cff", "#3d63ff", "#1e88ff", "#27b4f5", "#12d0ff", "#1fe3c0", "#41ef96", "#7f93ff", "#b5c3ff", "#dfe6ff", "#0f1fc4", "#5a46ff"];

  function mountAstro(host, opts) {
    var o = opts || {};
    var seed = o.seed != null ? o.seed : 7;
    var colors = (Array.isArray(o.colors) && o.colors.length ? o.colors : ASTRO_COBALT);
    var density = o.density != null ? o.density : 1;
    var scale = o.scale != null ? o.scale : 1;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches || false;
    var interactive = o.interactive !== false;

    var layer = engineLayer(host, 'astro', false);
    var cv = document.createElement('canvas');
    cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    layer.appendChild(cv);
    var ctx = cv.getContext('2d');
    if (!ctx) {
      layer.style.background = astroBubbleCss(seed, colors, 40, 52);
      return layer;
    }
    var host2 = host;
    var rand = astroMulberry32(seed ^ 0x5bd1e995);
    var w = 0, h = 0, dpr = 1;
    var list = [], sparks = [], raf = 0, running = false, visible = true;
    var ptr = { x: -1e4, y: -1e4, on: false, dx: 0, dy: 0, down: false };

    var draw = function (t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = colors[0] || '#2233ff';
      ctx.fillRect(0, 0, w, h);
      var ts = t / 1000;
      var R = Math.max(70, Math.min(h, w) * 0.34);
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        var tx = 0, ty = 0;
        if (ptr.on) {
          var dx = b.x + b.ox - ptr.x;
          var dy = b.y + b.oy - ptr.y;
          var d = Math.hypot(dx, dy) || 1;
          var reach = R + b.r;
          if (d < reach) {
            var f = 1 - d / reach;
            var push = f * f * R * 0.6;
            tx = (dx / d) * push + ptr.dx * f * 0.6;
            ty = (dy / d) * push + ptr.dy * f * 0.6;
          }
        }
        if (reduced) { b.ox = tx; b.oy = ty; b.s = 1; }
        else {
          b.ox += (tx - b.ox) * 0.09;
          b.oy += (ty - b.oy) * 0.09;
          b.s += (1 - b.s) * 0.07;
        }
        var wx = reduced ? 0 : Math.sin(ts * b.sp + b.ph) * b.amp;
        var wy = reduced ? 0 : Math.cos(ts * b.sp * 0.8 + b.ph) * b.amp;
        ctx.fillStyle = colors[b.c % colors.length];
        ctx.beginPath();
        ctx.arc(b.x + b.ox + wx, b.y + b.oy + wy, Math.max(0.1, b.r * b.s), 0, Math.PI * 2);
        ctx.fill();
      }
      ptr.dx *= 0.85;
      ptr.dy *= 0.85;
      if (sparks.length) {
        for (var k = 0; k < sparks.length; k++) {
          var s = sparks[k];
          s.x += s.vx; s.y += s.vy;
          s.vx *= 0.94;
          s.vy = s.vy * 0.94 - 0.05;
          s.life -= 0.022;
          if (s.life <= 0) continue;
          ctx.fillStyle = colors[s.c % colors.length];
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r * s.life, 0, Math.PI * 2);
          ctx.fill();
        }
        sparks = sparks.filter(function (s) { return s.life > 0; });
      }
    };
    var loop = function (t) { draw(t); raf = requestAnimationFrame(loop); };
    var start = function () {
      if (running || reduced || !visible || !w) return;
      running = true;
      raf = requestAnimationFrame(loop);
    };
    var stop = function () { running = false; cancelAnimationFrame(raf); };

    var resize = function () {
      if (!cv.clientWidth || !cv.clientHeight) return;
      w = cv.clientWidth;
      h = cv.clientHeight;
      dpr = Math.min(window.DK_MAX_DPR || 2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      list = astroBuildBubbles(seed, w, h, colors.length, density, scale).map(function (b) {
        return Object.assign({}, b, { ox: 0, oy: 0, s: 1 });
      });
      draw(performance.now());
      start();
    };
    var local = function (e) {
      var r = cv.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    var onMove = function (e) {
      var xy = local(e);
      if (ptr.on) {
        ptr.dx = astroClamp(xy[0] - ptr.x, -40, 40);
        ptr.dy = astroClamp(xy[1] - ptr.y, -40, 40);
      }
      ptr.x = xy[0]; ptr.y = xy[1];
      ptr.on = xy[0] >= -40 && xy[1] >= -40 && xy[0] <= w + 40 && xy[1] <= h + 40;
      if (!running) draw(performance.now());
    };
    var onLeave = function () { ptr.on = false; if (!running) draw(performance.now()); };
    var downAt = [0, 0];
    var onDown = function (e) { downAt = [e.clientX, e.clientY]; };
    var onUp = function (e) {
      if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
      if (e.target && e.target.closest && e.target.closest('a,button,input,label,select,textarea')) return;
      var xy = local(e);
      if (xy[0] < 0 || xy[1] < 0 || xy[0] > w || xy[1] > h) return;
      var px = ctx.getImageData(Math.round(xy[0] * dpr), Math.round(xy[1] * dpr), 1, 1).data;
      if (px[3] < 10) return;
      for (var i = list.length - 1; i >= 0; i--) {
        var b = list[i];
        if (Math.hypot(b.x + b.ox - xy[0], b.y + b.oy - xy[1]) > b.r * b.s + 2) continue;
        var n = colors.length;
        var old = b.c;
        b.c = 1 + ((b.c + Math.floor(rand() * (n - 2))) % Math.max(1, n - 1));
        b.s = reduced ? 1 : 0;
        if (!reduced) {
          for (var k = 0; k < 9; k++) {
            var a = (k / 9) * Math.PI * 2 + rand() * 0.5;
            var sp = 2 + rand() * 4;
            sparks.push({ x: b.x + b.ox, y: b.y + b.oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: b.r * (0.18 + rand() * 0.22), c: old, life: 1 });
          }
        }
        if (!running) draw(performance.now());
        break;
      }
    };

    resize();
    var ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(cv);
    var io = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (es) {
      visible = es.some(function (e) { return e.isIntersecting; });
      if (visible) start(); else stop();
    }) : null;
    if (io) io.observe(cv);
    var vis = function () { if (document.hidden) stop(); else start(); };
    document.addEventListener('visibilitychange', vis);
    if (interactive) {
      host2.addEventListener('pointermove', onMove, { passive: true });
      host2.addEventListener('pointerleave', onLeave);
      host2.addEventListener('pointerdown', onDown);
      host2.addEventListener('pointerup', onUp);
    }

    remember(host, function () {
      stop();
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      document.removeEventListener('visibilitychange', vis);
      host2.removeEventListener('pointermove', onMove);
      host2.removeEventListener('pointerleave', onLeave);
      host2.removeEventListener('pointerdown', onDown);
      host2.removeEventListener('pointerup', onUp);
    });
    return layer;
  }

  /* ==================================================================== *
   *  7. ANIMATED SHADER HERO — @ravikatiyar162, 21st.dev                *
   *     Source supplied verbatim by the owner (the author's own paste).  *
   *     WebGLRenderer + PointerHandler + defaultShaderSource (the GLSL   *
   *     is Matthias Hurrle's "strange new worlds" shader, verbatim).     *
   *     Documented deviation: canvas sizes to the hero box instead of    *
   *     window.innerWidth/innerHeight (the rest is 1:1).                 *
   * ==================================================================== */
  function mountShaderHero(host, opts) {
    var layer = engineLayer(host, 'shader-hero', true);
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;background:#000;touch-action:none;';
    layer.appendChild(canvas);

    var vertexSrc = '#version 300 es\nprecision highp float;\nin vec4 position;\nvoid main(){gl_Position=position;}';
    var vertices = [-1, 1, -1, -1, 1, 1, 1, -1];

    var defaultShaderSource = [
'#version 300 es',
'/*********',
'* made by Matthias Hurrle (@atzedent)',
'*',
'*\tTo explore strange new worlds, to seek out new life',
'*\tand new civilizations, to boldly go where no man has',
'*\tgone before.',
'*/',
'precision highp float;',
'out vec4 O;',
'uniform vec2 resolution;',
'uniform float time;',
'#define FC gl_FragCoord.xy',
'#define T time',
'#define R resolution',
'#define MN min(R.x,R.y)',
'float rnd(vec2 p) {',
'  p=fract(p*vec2(12.9898,78.233));',
'  p+=dot(p,p+34.56);',
'  return fract(p.x*p.y);',
'}',
'float noise(in vec2 p) {',
'  vec2 i=floor(p), f=fract(p), u=f*f*(3.-2.*f);',
'  float',
'  a=rnd(i),',
'  b=rnd(i+vec2(1,0)),',
'  c=rnd(i+vec2(0,1)),',
'  d=rnd(i+1.);',
'  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);',
'}',
'float fbm(vec2 p) {',
'  float t=.0, a=1.; mat2 m=mat2(1.,-.5,.2,1.2);',
'  for (int i=0; i<5; i++) {',
'    t+=a*noise(p);',
'    p*=2.*m;',
'    a*=.5;',
'  }',
'  return t;',
'}',
'float clouds(vec2 p) {',
'\tfloat d=1., t=.0;',
'\tfor (float i=.0; i<3.; i++) {',
'\t\tfloat a=d*fbm(i*10.+p.x*.2+.2*(1.+i)*p.y+d+i*i+p);',
'\t\tt=mix(t,d,a);',
'\t\td=a;',
'\t\tp*=2./(i+1.);',
'\t}',
'\treturn t;',
'}',
'void main(void) {',
'\tvec2 uv=(FC-.5*R)/MN,st=uv*vec2(2,1);',
'\tvec3 col=vec3(0);',
'\tfloat bg=clouds(vec2(st.x+T*.5,-st.y));',
'\tuv*=1.-.3*(sin(T*.2)*.5+.5);',
'\tfor (float i=1.; i<12.; i++) {',
'\t\tuv+=.1*cos(i*vec2(.1+.01*i, .8)+i*i+T*.5+.1*uv.x);',
'\t\tvec2 p=uv;',
'\t\tfloat d=length(p);',
'\t\tcol+=.00125/d*(cos(sin(i)*vec3(1,2,3))+1.);',
'\t\tfloat b=noise(i+p+bg*1.731);',
'\t\tcol+=.002*b/length(max(p,vec2(b*p.x*.02,p.y)));',
'\t\tcol=mix(col,vec3(bg*.25,bg*.137,bg*.05),d);',
'\t}',
'\tO=vec4(col,1);',
'}'
    ].join('\n');

    function Renderer(canvas, scale) {
      this.canvas = canvas;
      this.scale = scale;
      this.gl = canvas.getContext('webgl2');
      if (!this.gl) return;
      this.gl.viewport(0, 0, canvas.width * scale, canvas.height * scale);
      this.shaderSource = defaultShaderSource;
      this.program = null; this.vs = null; this.fs = null; this.buffer = null;
      this.mouseMove = [0, 0]; this.mouseCoords = [0, 0]; this.pointerCoords = [0, 0]; this.nbrOfPointers = 0;
    }
    Renderer.prototype.updateShader = function (source) { this.reset(); this.shaderSource = source; this.setup(); this.init(); };
    Renderer.prototype.updateMove = function (deltas) { this.mouseMove = deltas; };
    Renderer.prototype.updateMouse = function (coords) { this.mouseCoords = coords; };
    Renderer.prototype.updatePointerCoords = function (coords) { this.pointerCoords = coords; };
    Renderer.prototype.updatePointerCount = function (nbr) { this.nbrOfPointers = nbr; };
    Renderer.prototype.updateScale = function (scale) {
      this.scale = scale;
      this.gl.viewport(0, 0, this.canvas.width * scale, this.canvas.height * scale);
    };
    Renderer.prototype.compile = function (shader, source) {
      var gl = this.gl;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('Shader compilation error:', gl.getShaderInfoLog(shader));
      }
    };
    Renderer.prototype.test = function (source) {
      var result = null, gl = this.gl;
      var shader = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) result = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      return result;
    };
    Renderer.prototype.reset = function () {
      var gl = this.gl;
      if (this.program && !gl.getProgramParameter(this.program, gl.DELETE_STATUS)) {
        if (this.vs) { gl.detachShader(this.program, this.vs); gl.deleteShader(this.vs); }
        if (this.fs) { gl.detachShader(this.program, this.fs); gl.deleteShader(this.fs); }
        gl.deleteProgram(this.program);
      }
    };
    Renderer.prototype.setup = function () {
      var gl = this.gl;
      this.vs = gl.createShader(gl.VERTEX_SHADER);
      this.fs = gl.createShader(gl.FRAGMENT_SHADER);
      this.compile(this.vs, vertexSrc);
      this.compile(this.fs, this.shaderSource);
      this.program = gl.createProgram();
      gl.attachShader(this.program, this.vs);
      gl.attachShader(this.program, this.fs);
      gl.linkProgram(this.program);
      if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(this.program));
    };
    Renderer.prototype.init = function () {
      var gl = this.gl, program = this.program;
      this.buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
      var position = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      program.resolution = gl.getUniformLocation(program, 'resolution');
      program.time = gl.getUniformLocation(program, 'time');
      program.move = gl.getUniformLocation(program, 'move');
      program.touch = gl.getUniformLocation(program, 'touch');
      program.pointerCount = gl.getUniformLocation(program, 'pointerCount');
      program.pointers = gl.getUniformLocation(program, 'pointers');
    };
    Renderer.prototype.render = function (now) {
      now = now || 0;
      var gl = this.gl, program = this.program;
      if (!program || gl.getProgramParameter(program, gl.DELETE_STATUS)) return;
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      gl.uniform2f(program.resolution, this.canvas.width, this.canvas.height);
      gl.uniform1f(program.time, now * 1e-3);
      gl.uniform2f(program.move, this.mouseMove[0], this.mouseMove[1]);
      gl.uniform2f(program.touch, this.mouseCoords[0], this.mouseCoords[1]);
      gl.uniform1i(program.pointerCount, this.nbrOfPointers);
      gl.uniform2fv(program.pointers, this.pointerCoords);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };

    function PointerHandler(element, scale) {
      this.scale = scale;
      this.active = false;
      this.pointers = new Map();
      this.lastCoords = [0, 0];
      this.moves = [0, 0];
      var self = this;
      var map = function (el, sc, x, y) { return [x * sc, el.height - y * sc]; };
      element.addEventListener('pointerdown', function (e) {
        self.active = true;
        self.pointers.set(e.pointerId, map(element, self.scale, e.clientX, e.clientY));
      });
      element.addEventListener('pointerup', function (e) {
        if (self.count === 1) self.lastCoords = self.first;
        self.pointers.delete(e.pointerId);
        self.active = self.pointers.size > 0;
      });
      element.addEventListener('pointerleave', function (e) {
        if (self.count === 1) self.lastCoords = self.first;
        self.pointers.delete(e.pointerId);
        self.active = self.pointers.size > 0;
      });
      element.addEventListener('pointermove', function (e) {
        if (!self.active) return;
        self.lastCoords = [e.clientX, e.clientY];
        self.pointers.set(e.pointerId, map(element, self.scale, e.clientX, e.clientY));
        self.moves = [self.moves[0] + e.movementX, self.moves[1] + e.movementY];
      });
    }
    Object.defineProperty(PointerHandler.prototype, 'count', { get: function () { return this.pointers.size; } });
    Object.defineProperty(PointerHandler.prototype, 'move', { get: function () { return this.moves; } });
    Object.defineProperty(PointerHandler.prototype, 'coords', {
      get: function () { return this.pointers.size > 0 ? Array.from(this.pointers.values()).flat() : [0, 0]; }
    });
    Object.defineProperty(PointerHandler.prototype, 'first', {
      get: function () { var v = this.pointers.values().next().value; return v || this.lastCoords; }
    });

    if (!canvas.getContext || !canvas.getContext('webgl2')) {
      /* no WebGL2 — deep-space fallback so the hero still reads */
      layer.style.background = 'radial-gradient(120% 90% at 70% 20%, #10142e 0%, #05060f 55%, #000 100%)';
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
      return layer;
    }

    var dpr = Math.max(1, 0.5 * (window.devicePixelRatio || 1));
    var renderer = new Renderer(canvas, dpr);
    if (!renderer.gl) return layer;
    var pointers = new PointerHandler(canvas, dpr);
    renderer.setup();
    renderer.init();

    var sizeCanvas = function () {
      var w = host.clientWidth || layer.clientWidth || window.innerWidth;
      var h = host.clientHeight || layer.clientHeight || window.innerHeight;
      if (!w || !h) return;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      renderer.updateScale(dpr);
    };
    sizeCanvas();
    if (renderer.test(defaultShaderSource) === null) renderer.updateShader(defaultShaderSource);

    var raf = 0;
    var loop = function (now) {
      if (!document.hidden) {
        renderer.updateMouse(pointers.first);
        renderer.updatePointerCount(pointers.count);
        renderer.updatePointerCoords(pointers.coords);
        renderer.updateMove(pointers.move);
        renderer.render(now);
      }
      raf = requestAnimationFrame(loop);
    };
    loop(0);

    window.addEventListener('resize', sizeCanvas);
    var ro = null;
    if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(sizeCanvas); ro.observe(host); }
    remember(host, function () {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', sizeCanvas);
      if (ro) { try { ro.disconnect(); } catch (_e) {} }
      renderer.reset();
    });
    return layer;
  }

  /* ==================================================================== *
   *  8. PRODUCT RAIL GALLERY — the owner pasted the component's real     *
   *     source (ClothingRailHero, 21st.dev). Vanilla port of its rail    *
   *     physics engine in PHOTO MODE (hanger "none", items = photos),    *
   *     verbatim: VB_W/VB_H/ASPECT/HOOK_TOP/RAIL_R/REST/PERSPECTIVE/GAP/ *
   *     MAX_H/MIN_WIDE_H/CAROUSEL_H, footprint(), the spring sim         *
   *     (stiffness 130, damping 0.86; turn 150/0.78; swing -24/-2.1;     *
   *     tag -46/3.4), sub-stepped integration, 2 collision passes, edge  *
   *     clamps, targets(), paint(), drag + carousel swipe + hover        *
   *     choose, initial brushed impulses.                                *
   *     Documented deviations: the built-in SVG garment illustrations    *
   *     are unused (store products are photos — the component's own      *)
   *     photo mode), the detail portal dialog and keyboard nav omitted,  *)
   *     hanger material drawn simplified.                                *)
   * ==================================================================== */
  function mountRailGallery(host, opts) {
    var VB_W = 200, VB_H = 310, ASPECT = VB_W / VB_H, HOOK_TOP = 4, RAIL_R = 4.6;
    var REST = -70, PERSPECTIVE = 1100, GAP = 0.035, MAX_H = 400, MIN_WIDE_H = 200, CAROUSEL_H = 340;

    var layer = engineLayer(host, 'rail-gallery', true);
    var images = imgsFrom(opts).slice(0, 10);
    if (!images.length) return layer;
    var items = images.map(function (src, i) { return { id: String(i), image: src }; });
    var count = items.length;
    /* verbatim: image && !sideImage → sideWidth 0.4 */
    var sideWidths = items.map(function () { return 0.4; });

    function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
    /* verbatim footprint */
    function footprint(h, angle, sideW) {
      var e = clamp(1 - angle / REST, 0, 1);
      var ease = e * e * (3 - 2 * e);
      return h * ASPECT * (sideW + (0.94 - sideW) * ease);
    }
    /* verbatim lambert shading */
    function lambert(angle) {
      var r = (angle * Math.PI) / 180;
      var diffuse = Math.max(0, Math.sin(r) * 0.42 + Math.cos(r) * 0.91);
      return 0.66 + 0.34 * diffuse;
    }

    var stage = document.createElement('div');
    stage.setAttribute('data-rail-stage', '1');
    stage.style.cssText = 'position:relative;width:100%;touch-action:pan-y;user-select:none;-webkit-user-select:none;overflow-x:clip;';
    layer.appendChild(stage);

    /* decorative rail bar (verbatim geometry, simplified chrome) */
    var railBar = document.createElement('div');
    railBar.setAttribute('aria-hidden', 'true');
    railBar.style.cssText = 'position:absolute;left:0;right:0;z-index:0;pointer-events:none;';
    railBar.innerHTML =
      '<div style="position:absolute;left:0;right:0;height:12px;border-radius:9999px;background:rgba(60,64,72,0.10);filter:blur(5px);"></div>' +
      '<div style="position:absolute;inset:0;border-radius:9999px;background:linear-gradient(to bottom,#d9dce1 0%,#ffffff 18%,#9aa0ab 38%,#6b7280 62%,#4b4f58 100%);box-shadow:0 1px 0 rgba(0,0,0,0.18);"></div>';
    stage.appendChild(railBar);

    var slots = [], swings = [], turns = [], drapes = [], shades = [], shadows = [], dots = [];
    items.forEach(function (item, i) {
      var slot = document.createElement('button');
      slot.type = 'button';
      slot.setAttribute('aria-label', 'Product ' + (i + 1));
      slot.style.cssText = 'position:absolute;left:0;cursor:pointer;border:0;background:none;padding:0;outline-offset:4px;';
      var frontShade = null; /* the front face's shade element (declared in the faces loop) */
      var swing = document.createElement('span');
      swing.style.cssText = 'position:absolute;inset:0;display:block;';
      var blurWrap = document.createElement('span');
      blurWrap.setAttribute('aria-hidden', 'true');
      var shadow = document.createElement('span');
      shadow.style.cssText = 'position:absolute;display:block;background:#000;opacity:0.16;';
      setMask(shadow, item.image);
      blurWrap.appendChild(shadow);
      var turn = document.createElement('span');
      turn.setAttribute('data-turn', '1');
      turn.style.cssText = 'position:absolute;inset:0;display:block;border-radius:8px;transform-style:preserve-3d;';
      var faces = ['front', 'back'];
      faces.forEach(function (face, fi) {
        var f = document.createElement('span');
        f.setAttribute('data-face', face);
        f.style.cssText = 'position:absolute;inset:0;display:block;backface-visibility:hidden;-webkit-backface-visibility:hidden;' +
          (fi === 1 ? 'transform:rotateY(180deg);' : '');
        var drape = document.createElement('span');
        drape.setAttribute('data-drape', '1');
        drape.style.cssText = 'position:absolute;inset:0;display:block;transform-origin:top center;';
        var img = document.createElement('img');
        img.src = item.image;
        img.alt = '';
        img.draggable = false;
        img.style.cssText = 'pointer-events:none;position:absolute;left:0;right:0;top:0;height:100%;width:100%;object-fit:contain;object-position:top center;user-select:none;-webkit-user-select:none;';
        var shade = document.createElement('span');
        shade.style.cssText = 'pointer-events:none;position:absolute;top:0;left:0;right:0;bottom:0;background:#000;opacity:var(--shade,0.2);';
        setMask(shade, item.image);
        drape.appendChild(img);
        drape.appendChild(shade);
        f.appendChild(drape);
        turn.appendChild(f);
        if (fi === 0) { drapes[i] = drape; frontShade = shade; }
      });
      swing.appendChild(blurWrap);
      swing.appendChild(turn);
      slot.appendChild(swing);
      stage.appendChild(slot);
      slots[i] = slot; swings[i] = swing; turns[i] = turn; shades[i] = frontShade; shadows[i] = shadow;
    });
    function setMask(el, src) {
      var m = 'url("' + src + '") top center / contain no-repeat';
      el.style.webkitMask = m; el.style.mask = m;
    }

    /* dots (carousel mode, verbatim condition) */
    var dotRow = document.createElement('div');
    dotRow.setAttribute('role', 'group');
    dotRow.style.cssText = 'position:relative;z-index:10;display:none;justify-content:center;gap:6px;margin-top:4px;';
    layer.appendChild(dotRow);

    var sim = { x: [], vx: [], tx: [], px: [], turn: [], vturn: [], tturn: [], swing: [], vswing: [], tag: [], vtag: [], drag: -1, grab: 0, free: 0, last: 0, raf: 0 };
    var size = { width: 0, h: 300, carousel: false };
    var active = null, carouselIndex = 0;

    /* verbatim targets */
    function targets(h, width, carousel, front) {
      var feet = items.map(function (_, i) { return footprint(h, i === front ? 0 : REST, sideWidths[i]) + h * GAP; });
      if (carousel) {
        var centre = front == null ? 0 : front;
        var xs = feet.map(function () { return 0; });
        xs[centre] = width / 2;
        for (var i = centre + 1; i < feet.length; i++) xs[i] = xs[i - 1] + (feet[i - 1] + feet[i]) / 2;
        for (var j = centre - 1; j >= 0; j--) xs[j] = xs[j + 1] - (feet[j + 1] + feet[j]) / 2;
        return xs;
      }
      var total = feet.reduce(function (a, b) { return a + b; }, 0);
      var cursor = (width - total) / 2;
      return feet.map(function (f) { var x = cursor + f / 2; cursor += f; return x; });
    }

    /* verbatim paint */
    function paint(i) {
      var h = size.h, w = h * ASPECT;
      var slot = slots[i];
      if (!slot) return;
      var angle = sim.turn[i] != null ? sim.turn[i] : REST;
      var swing = sim.swing[i] != null ? sim.swing[i] : 0;
      slot.style.transform = 'translate3d(' + ((sim.x[i] != null ? sim.x[i] : 0) - w / 2).toFixed(2) + 'px,0,0)';
      if (swings[i]) swings[i].style.transform = 'rotate(' + swing.toFixed(3) + 'deg)';
      var e = clamp(1 - angle / REST, 0, 1);
      if (turns[i]) {
        turns[i].style.transform = 'perspective(' + PERSPECTIVE + 'px) rotateY(' + angle.toFixed(2) + 'deg)';
        turns[i].style.opacity = '1';
      }
      var lag = clamp(-(sim.vswing[i] != null ? sim.vswing[i] : 0) * 0.018, -5, 5);
      if (drapes[i]) drapes[i].style.setProperty('--drape', lag.toFixed(3) + 'deg');
      if (shades[i]) shades[i].style.setProperty('--shade', (1 - lambert(angle)).toFixed(3));
      if (shadows[i]) shadows[i].style.transform = 'translate3d(' + (w * 0.05).toFixed(1) + 'px,' + (h * 0.035).toFixed(1) + 'px,0) scaleX(' + Math.max(0.12, Math.abs(Math.cos((angle * Math.PI) / 180))).toFixed(3) + ')';
      slot.style.zIndex = active === i ? 30 : 10 + i;
    }

    /* verbatim step — spring physics, sub-stepped, collisions, edges */
    function step(now) {
      var n = count;
      var dt = sim.last ? Math.min(0.034, (now - sim.last) / 1000) : 1 / 60;
      sim.last = now;
      var h = size.h, width = size.width, carousel = size.carousel;
      var busy = false;
      var sub = 2;
      var sdt = dt / sub;
      for (var k = 0; k < sub; k++) {
        for (var i = 0; i < n; i++) {
          var before = sim.vx[i] != null ? sim.vx[i] : 0;
          if (i !== sim.drag) {
            var restoring = now > sim.free;
            var stiff = restoring ? 130 : 0;
            var damp = restoring ? 2 * Math.sqrt(130) * 0.86 : 3.2;
            var ax = -stiff * ((sim.x[i] != null ? sim.x[i] : 0) - (sim.tx[i] != null ? sim.tx[i] : 0)) - damp * before;
            sim.vx[i] = before + ax * sdt;
            sim.x[i] = (sim.x[i] != null ? sim.x[i] : 0) + (sim.vx[i] != null ? sim.vx[i] : 0) * sdt;
          }
          var accel = ((sim.vx[i] != null ? sim.vx[i] : 0) - before) / sdt;
          var ta = -150 * ((sim.turn[i] != null ? sim.turn[i] : 0) - (sim.tturn[i] != null ? sim.tturn[i] : 0)) - 2 * Math.sqrt(150) * 0.78 * (sim.vturn[i] != null ? sim.vturn[i] : 0);
          sim.vturn[i] = (sim.vturn[i] != null ? sim.vturn[i] : 0) + ta * sdt;
          sim.turn[i] = (sim.turn[i] != null ? sim.turn[i] : 0) + (sim.vturn[i] != null ? sim.vturn[i] : 0) * sdt;
          var sa = -24 * (sim.swing[i] != null ? sim.swing[i] : 0) - 2.1 * (sim.vswing[i] != null ? sim.vswing[i] : 0) - clamp(accel, -6000, 6000) * 0.0045;
          sim.vswing[i] = (sim.vswing[i] != null ? sim.vswing[i] : 0) + sa * sdt;
          sim.swing[i] = clamp((sim.swing[i] != null ? sim.swing[i] : 0) + (sim.vswing[i] != null ? sim.vswing[i] : 0) * sdt, -12, 12);
          var tagA = -46 * ((sim.tag[i] != null ? sim.tag[i] : 0) - (sim.swing[i] != null ? sim.swing[i] : 0) * 0.6) - 3.4 * (sim.vtag[i] != null ? sim.vtag[i] : 0) - (sim.vswing[i] != null ? sim.vswing[i] : 0) * 0.9;
          sim.vtag[i] = (sim.vtag[i] != null ? sim.vtag[i] : 0) + tagA * sdt;
          sim.tag[i] = clamp((sim.tag[i] != null ? sim.tag[i] : 0) + (sim.vtag[i] != null ? sim.vtag[i] : 0) * sdt, -30, 30);
        }
        for (var pass = 0; pass < 2; pass++) {
          for (var a1 = 0; a1 < n - 1; a1++) {
            var xa = sim.x[a1] != null ? sim.x[a1] : 0;
            var xb = sim.x[a1 + 1] != null ? sim.x[a1 + 1] : 0;
            var minGap = (footprint(h, sim.turn[a1] != null ? sim.turn[a1] : REST, sideWidths[a1]) + footprint(h, sim.turn[a1 + 1] != null ? sim.turn[a1 + 1] : REST, sideWidths[a1 + 1])) / 2 + h * 0.012;
            var overlap = minGap - (xb - xa);
            if (overlap <= 0) continue;
            if (a1 === sim.drag) sim.x[a1 + 1] = xb + overlap;
            else if (a1 + 1 === sim.drag) sim.x[a1] = xa - overlap;
            else { sim.x[a1] = xa - overlap / 2; sim.x[a1 + 1] = xb + overlap / 2; }
            var va = sim.vx[a1] != null ? sim.vx[a1] : 0;
            var vb = sim.vx[a1 + 1] != null ? sim.vx[a1 + 1] : 0;
            if (va > vb) {
              var shared = (va + vb) / 2;
              if (a1 !== sim.drag) sim.vx[a1] = shared;
              if (a1 + 1 !== sim.drag) sim.vx[a1 + 1] = shared;
            }
          }
        }
        if (!carousel && n > 0) {
          var edge = h * 0.06;
          var first = edge + footprint(h, sim.turn[0] != null ? sim.turn[0] : REST, sideWidths[0]) / 2;
          var last = width - edge - footprint(h, sim.turn[n - 1] != null ? sim.turn[n - 1] : REST, sideWidths[n - 1]) / 2;
          if (sim.x[0] != null && sim.x[0] < first) { sim.x[0] = first; sim.vx[0] = Math.abs(sim.vx[0] != null ? sim.vx[0] : 0) * 0.3; }
          if (sim.x[n - 1] != null && sim.x[n - 1] > last) { sim.x[n - 1] = last; sim.vx[n - 1] = -Math.abs(sim.vx[n - 1] != null ? sim.vx[n - 1] : 0) * 0.3; }
        }
      }
      for (var p = 0; p < n; p++) {
        paint(p);
        if (Math.abs(sim.vx[p] != null ? sim.vx[p] : 0) > 0.4 ||
            (now > sim.free && Math.abs((sim.x[p] != null ? sim.x[p] : 0) - (sim.tx[p] != null ? sim.tx[p] : 0)) > 0.25) ||
            Math.abs((sim.turn[p] != null ? sim.turn[p] : 0) - (sim.tturn[p] != null ? sim.tturn[p] : 0)) > 0.05 ||
            Math.abs(sim.vturn[p] != null ? sim.vturn[p] : 0) > 0.05 ||
            Math.abs(sim.swing[p] != null ? sim.swing[p] : 0) > 0.02 ||
            Math.abs(sim.vswing[p] != null ? sim.vswing[p] : 0) > 0.05) busy = true;
      }
      if (sim.drag >= 0 || now < sim.free) busy = true;
      if (busy && !document.hidden) sim.raf = requestAnimationFrame(step);
      else {
        sim.raf = 0; sim.last = 0;
        for (var q = 0; q < n; q++) { if (now > sim.free) sim.x[q] = sim.tx[q] != null ? sim.tx[q] : 0; sim.swing[q] = 0; sim.vswing[q] = 0; sim.tag[q] = 0; sim.vtag[q] = 0; paint(q); }
      }
    }

    function kick() {
      if (sim.raf) return;
      sim.last = 0;
      sim.raf = requestAnimationFrame(step);
    }
    function impulse(i, amount) {
      if (i < 0 || i >= count) return;
      sim.vswing[i] = (sim.vswing[i] != null ? sim.vswing[i] : 0) + amount;
      kick();
    }

    function layout() {
      var h = size.h, width = size.width;
      var boxW = h * ASPECT;
      var railY = Math.round(h * 0.07) + 10;
      var railR = Math.max(3, Math.round((RAIL_R / VB_H) * h * 10) / 10);
      var bottom = 1; /* photos span the full 200x310 box */
      stage.style.height = Math.round(railY + h * bottom + h * 0.05 + 12) + 'px';
      railBar.style.top = (railY - railR) + 'px';
      railBar.style.height = (railR * 2) + 'px';
      railBar.firstChild.style.top = (railR * 2 + 1) + 'px';
      var front = size.carousel ? (active != null ? active : carouselIndex) : active;
      var xs = targets(h, width, size.carousel, front);
      for (var i = 0; i < count; i++) {
        sim.tx[i] = xs[i] != null ? xs[i] : 0;
        sim.tturn[i] = i === front ? 0 : REST;
        slots[i].style.top = (railY - (HOOK_TOP / VB_H) * h) + 'px';
        slots[i].style.width = boxW + 'px';
        slots[i].style.height = h + 'px';
        var bw = Math.max(3, h * 0.022).toFixed(1);
        slots[i].firstChild.firstChild.style.filter = 'blur(' + bw + 'px)';
        paint(i);
      }
      kick();
      /* dots */
      if (size.carousel && count > 1) {
        dotRow.style.display = 'flex';
        if (dots.length !== count) {
          dotRow.innerHTML = '';
          dots = [];
          items.forEach(function (it, di) {
            var d = document.createElement('button');
            d.type = 'button';
            d.style.cssText = 'height:6px;width:6px;border-radius:9999px;border:0;padding:0;cursor:pointer;background:rgba(120,124,134,0.35);transition:width .3s,background-color .3s;';
            d.addEventListener('click', function (e) { e.stopPropagation(); choose(di); });
            dotRow.appendChild(d); dots[di] = d;
          });
        }
        var cur = size.carousel ? (active != null ? active : carouselIndex) : null;
        dots.forEach(function (d, di) {
          if (!d) return;
          d.style.width = di === cur ? '24px' : '6px';
          d.style.background = di === cur ? '#3a3e46' : 'rgba(120,124,134,0.35)';
        });
      } else { dotRow.style.display = 'none'; }
    }

    /* verbatim measure (from useLayoutEffect) */
    function measure(width) {
      var sideW = sideWidths.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, sideWidths.length);
      var restK = footprint(1, REST, sideW) + GAP;
      var activeK = footprint(1, 0, sideW) + GAP;
      var fit = (width - 24) / (count * restK + (activeK - restK));
      var carousel = fit < MIN_WIDE_H;
      var h = carousel ? Math.min(CAROUSEL_H, Math.max(220, width * 0.86)) : Math.min(MAX_H, fit);
      if (Math.abs(size.width - width) >= 0.5 || size.carousel !== carousel || Math.abs(size.h - h) >= 0.5) {
        size = { width: width, h: Math.round(h), carousel: carousel };
        layout();
      }
    }

    /* verbatim choose (impulses on neighbours) */
    function choose(index) {
      if (index === active) return;
      if (index != null) { impulse(index - 1, -30); impulse(index + 1, 30); }
      if (active != null && active !== index) { impulse(active - 1, 14); impulse(active + 1, -14); }
      if (index != null) carouselIndex = index;
      active = index;
      layout();
    }

    /* verbatim nearest-hit picking */
    function nearest(clientX, clientY) {
      var box = stage.getBoundingClientRect();
      var x = clientX - box.left;
      var y = clientY - box.top;
      var h = size.h;
      if (y < 0 || y > h + 46) return null;
      var best = null, distance = Infinity;
      for (var i = 0; i < count; i++) {
        var half = footprint(h, sim.turn[i] != null ? sim.turn[i] : REST, sideWidths[i]) / 2 + 4;
        var d = Math.abs(x - (sim.x[i] != null ? sim.x[i] : 0));
        if (d < half && d < distance) { best = i; distance = d; }
      }
      return best;
    }

    var pointer = { id: -1, index: -1, x: 0, y: 0, moved: false, swipe: 0, lastX: 0, lastT: 0, v: 0 };
    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      var hit = nearest(e.clientX, e.clientY);
      pointer = { id: e.pointerId, index: hit != null ? hit : -1, x: e.clientX, y: e.clientY, moved: false, swipe: 0, lastX: e.clientX, lastT: performance.now(), v: 0 };
    });
    stage.addEventListener('pointermove', function (e) {
      if (pointer.id === e.pointerId) {
        var dx = e.clientX - pointer.x;
        var now = performance.now();
        if (!pointer.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - pointer.y)) {
          pointer.moved = true;
          if (stage.setPointerCapture) { try { stage.setPointerCapture(e.pointerId); } catch (_e) {} }
          if (!size.carousel && pointer.index >= 0) {
            sim.drag = pointer.index;
            sim.grab = (e.clientX - stage.getBoundingClientRect().left) - (sim.x[pointer.index] != null ? sim.x[pointer.index] : 0);
          }
        }
        if (pointer.moved) {
          var v = (e.clientX - pointer.lastX) / Math.max(1, now - pointer.lastT);
          pointer.v = pointer.v * 0.6 + v * 0.4;
          pointer.lastX = e.clientX; pointer.lastT = now;
          if (sim.drag >= 0) {
            var x = e.clientX - stage.getBoundingClientRect().left - sim.grab;
            sim.vx[sim.drag] = pointer.v * 1000;
            sim.x[sim.drag] = x;
            sim.free = now + 900;
            kick();
          } else if (size.carousel) {
            pointer.swipe = dx;
            var xs = targets(size.h, size.width, true, active != null ? active : carouselIndex);
            for (var i = 0; i < count; i++) sim.tx[i] = (xs[i] != null ? xs[i] : 0) + dx;
            kick();
          }
        }
        return;
      }
      /* hover: turn the piece under the mouse to the front (mouse only) */
      if (e.pointerType !== 'mouse' || size.carousel) return;
      var hit2 = nearest(e.clientX, e.clientY);
      if (hit2 != null && hit2 !== active) choose(hit2);
    });
    function finish(e, cancelled) {
      if (pointer.id !== e.pointerId) return;
      if (stage.hasPointerCapture && stage.hasPointerCapture(e.pointerId)) { try { stage.releasePointerCapture(e.pointerId); } catch (_e2) {} }
      pointer.id = -1;
      if (sim.drag >= 0) {
        sim.drag = -1;
        sim.free = performance.now() + 700;
        kick();
        return;
      }
      if (pointer.moved && size.carousel) {
        var dx = e.clientX - pointer.x;
        var current = active != null ? active : carouselIndex;
        var s = Math.abs(dx) > 40 || Math.abs(pointer.v) > 0.45 ? (dx < 0 ? 1 : -1) : 0;
        pointer.swipe = 0;
        choose(clamp(current + s, 0, count - 1));
        for (var i = 0; i < count; i++) impulse(i, clamp(-pointer.v * 22, -30, 30));
        return;
      }
      if (cancelled || pointer.moved || pointer.index < 0) return;
      choose(pointer.index);
    }
    stage.addEventListener('pointerup', function (e) { finish(e, false); });
    stage.addEventListener('pointercancel', function (e) { finish(e, true); });

    /* verbatim brushed entrance — pieces swing one by one */
    var brushTimers = [];
    var brushed = false;
    function armBrush() {
      if (brushed || !size.width || !size.h) return;
      brushed = true;
      items.forEach(function (_, i) {
        brushTimers.push(setTimeout(function () { impulse(i, 46 - i * 2.5); }, 120 + i * 55));
      });
    }

    var ro = null;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(function (entries) {
        var box = entries && entries[0];
        if (box) { measure(box.contentRect.width); armBrush(); }
      });
      ro.observe(stage);
    } else {
      measure(stage.clientWidth || 320); armBrush();
    }
    remember(host, function () {
      cancelAnimationFrame(sim.raf); sim.raf = 0;
      brushTimers.forEach(function (t) { clearTimeout(t); });
      if (ro) { try { ro.disconnect(); } catch (_e3) {} }
    });
    return layer;
  }

  /* ==================================================================== *
   *  Dispatcher + host CSS                                               *
   * ==================================================================== */
  var MOUNTS = {
    'grainient': mountGrainient,
    'image-stream': mountImageStream,
    'ips': mountPerspectiveSlider,
    'halftone': mountHalftone,
    'beams': mountBeams,
    'astro': mountAstro,
    'shader-hero': mountShaderHero,
    'rail-gallery': mountRailGallery
  };
  /* r126 backward-compat aliases — stores saved before r127 keep working */
  var ALIASES = { 'grain': 'grainient', 'stream': 'image-stream', 'bubble': 'astro', 'slider': 'ips' };

  var HOST_CSS = [
    '[data-dk-engine]{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none;}',
    '[data-dk-engine][data-interactive="1"]{pointer-events:auto;touch-action:none;}',
    '.hero > *:not([data-dk-engine]){position:relative;z-index:1;}',
    /* r129: any section can host an effect (not just .hero) — the orchestrator adds the
       .dk-engine-target class to the chosen section. :where() keeps specificity at zero
       so the store's own CSS always wins over these defaults. */
    '.dk-engine-target{position:relative;overflow:hidden;}',
    ':where(.dk-engine-target) > :where(*:not([data-dk-engine])){position:relative;z-index:1;}',
    '[data-dk-tpl="grainient"] .hero,[data-dk-tpl="image-stream"] .hero,[data-dk-tpl="halftone"] .hero,[data-dk-tpl="beams"] .hero,[data-dk-tpl="astro"] .hero,[data-dk-tpl="ips"] .hero{position:relative;overflow:hidden;}',
    /* Grainient's own CSS file, verbatim */
    '.grainient-container{position:relative;width:100%;height:100%;overflow:hidden;}',
    '.grainient-canvas{position:absolute;inset:0;display:block;width:100%;height:100%;}'
  ].join('\n');

  /* r126 legacy templates that stay pure-CSS so pre-r127 saved stores keep rendering */
  var LEGACY_CSS = [
    '[data-dk-tpl="aurora"] .hero { position: relative; overflow: hidden; }',
    '[data-dk-tpl="aurora"] .hero::before { content: ""; position: absolute; inset: -22%; z-index: 0; pointer-events: none; mix-blend-mode: screen; background: radial-gradient(38% 55% at 22% 38%, rgba(103,88,223,0.55), transparent 70%), radial-gradient(30% 45% at 74% 28%, rgba(56,213,255,0.35), transparent 70%), radial-gradient(35% 50% at 58% 78%, rgba(255,94,190,0.30), transparent 70%); filter: blur(34px); animation: dkAurora 14s ease-in-out infinite alternate; }',
    '[data-dk-tpl="aurora"] .hero > * { position: relative; z-index: 1; }',
    '@keyframes dkAurora { 0% { transform: translate3d(-4%, -2%, 0) scale(1); } 50% { transform: translate3d(3%, 3%, 0) scale(1.08); } 100% { transform: translate3d(-2%, 4%, 0) scale(1.03); } }',
    '[data-dk-tpl="rail"] .dk-catalog-grid { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; gap: 18px; padding-bottom: 12px; }',
    '[data-dk-tpl="rail"] .dk-catalog-grid > * { flex: 0 0 262px; scroll-snap-align: start; }'
  ].join('\n');

  /* r128: the three official demo configs from https://reactbits.dev/backgrounds/grainient
     (props verbatim from the owner's pasted demo code — default/Ember, violet, teal lagoon) */
  var GRAINIENT_DEMO_PRESETS = {
    'grainient-ember': {
      colors: ['#120f17', '#2a0f0a', '#9a3412', '#f97316', '#fed7aa'], angle: 55, flow: 0.8, silk: 0.35,
      grainAmount: 0.08, type: 'linear', bands: 1, softness: 1, scale: 1, speed: 1, grainSize: 1.2,
      grainAnimated: true, contrast: 1, saturation: 1, variation: 0, interactive: true, stir: 1,
      clickSwirl: true, intro: true, lightMode: false
    },
    'grainient-violet': {
      colors: ['#601ea0', '#7c3aed', '#6366f1', '#a855f7', '#6366f1'], angle: 55, flow: 0.8, silk: 0.35,
      grainAmount: 0.08, type: 'linear', bands: 1, softness: 1, scale: 1, speed: 1, grainSize: 1.2,
      grainAnimated: true, contrast: 1, saturation: 1, variation: 0, interactive: true, stir: 1,
      clickSwirl: true, intro: true, lightMode: false
    },
    'grainient-lagoon': {
      colors: ['#071318', '#0e7490', '#2dd4bf', '#ccfbf1'], angle: 20, flow: 0.9, silk: 0.35,
      grainAmount: 0.08, type: 'linear', bands: 1, softness: 1, scale: 1, speed: 1, grainSize: 1.2,
      grainAnimated: true, contrast: 1, saturation: 1, variation: 0, interactive: true, stir: 1,
      clickSwirl: true, intro: true, lightMode: false
    }
  };

  /* ==================================================================== *
   *  r131: HORIZON HERO — @lovesickfromthe6ix (21st.dev), owner pasted the
   *  component's real source (React + three.js + gsap). Ported faithfully as a
   *  2D-canvas engine (no three.js dependency, self-hosted): 3-layer twinkling
   *  starfield, drifting blue/violet nebula glows, 4 layered mountain
   *  ridgelines with scroll parallax and the pulsing horizon atmosphere.
   *  Colors are the component's own palette (#1a1a2e/#16213e/#0f3460/#0a4668).
   * ==================================================================== */
  function mountHorizon(host, opts) {
    var layer = engineLayer(host, 'horizon', true);
    var canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;background:#05060f;touch-action:none;';
    layer.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var raf = 0, dead = false;
    var stars = [], mountains = [];

    function build() {
      var w = Math.max(1, host.clientWidth || 800);
      var h = Math.max(1, host.clientHeight || 420);
      var dpr = Math.max(1, 0.5 * (window.devicePixelRatio || 1));
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = [];
      var counts = [90, 60, 36];
      for (var L = 0; L < counts.length; L++) {
        for (var i = 0; i < counts[L]; i++) {
          stars.push({
            x: Math.random(),
            y: Math.random() * 0.78,
            r: (0.6 + Math.random() * 1.4) * (1 + L * 0.45),
            tw: Math.random() * Math.PI * 2,
            sp: 0.5 + Math.random(),
            L: L,
            warm: Math.random() < 0.18
          });
        }
      }
      mountains = [];
      var cols = ['#1a1a2e', '#16213e', '#0f3460', '#0a4668'];
      var base = [0.60, 0.69, 0.78, 0.87];
      var amp = [0.15, 0.12, 0.09, 0.06];
      for (var m = 0; m < 4; m++) {
        var pts = [];
        for (var x = 0; x <= 44; x++) {
          var t = x / 44;
          pts.push([t, base[m] + Math.sin(t * 9 + m * 2.3) * amp[m] + Math.sin(t * 23 + m * 5.1) * amp[m] * 0.35]);
        }
        mountains.push({ pts: pts, col: cols[m], par: 1 + m * 0.55 });
      }
    }

    function glow(cx, cy, rr, rgb, a) {
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, rr));
      g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
      g.addColorStop(1, 'rgba(' + rgb + ',0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    function draw(now) {
      var w = Math.max(1, host.clientWidth || 800);
      var h = Math.max(1, host.clientHeight || 420);
      var t = (now || 0) * 0.001;
      ctx.clearRect(0, 0, w, h);

      /* night sky */
      var sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#05060f');
      sky.addColorStop(0.55, '#0b1030');
      sky.addColorStop(1, '#101b3f');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      /* drifting nebula glows (the component's blue/pink atmosphere) */
      glow(w * (0.72 + Math.sin(t * 0.13) * 0.04), h * 0.30, Math.min(w, h) * 0.55, '64,120,255', 0.22);
      glow(w * (0.24 + Math.cos(t * 0.11) * 0.05), h * 0.22, Math.min(w, h) * 0.5, '150,80,255', 0.13);

      /* twinkling starfield */
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i];
        var a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * st.sp * 2 + st.tw));
        ctx.globalAlpha = a;
        ctx.fillStyle = st.warm ? '#ffd9a8' : (st.L === 2 ? '#bcd6ff' : '#ffffff');
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, 6.2832);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      /* scroll parallax — mountains rise/fall as the section crosses the viewport */
      var rect = host.getBoundingClientRect();
      var vh = window.innerHeight || 800;
      var prog = Math.max(0, Math.min(1, 1 - (rect.top + rect.height) / (vh + rect.height)));
      for (var mI = 0; mI < mountains.length; mI++) {
        var mo = mountains[mI];
        var rise = prog * 16 * mo.par + Math.sin(t * 0.2) * 1.2;
        ctx.fillStyle = mo.col;
        ctx.beginPath();
        ctx.moveTo(-2, h + 2);
        for (var pI = 0; pI < mo.pts.length; pI++) {
          ctx.lineTo(mo.pts[pI][0] * w, mo.pts[pI][1] * h - rise);
        }
        ctx.lineTo(w + 2, h + 2);
        ctx.closePath();
        ctx.fill();
      }

      /* pulsing horizon atmosphere */
      var ap = 0.5 + 0.5 * Math.sin(t * 1.4);
      glow(w * 0.5, h * 0.88, w * 0.55, '90,150,255', 0.05 + ap * 0.05);
    }

    function loop(now) {
      if (dead) return;
      draw(now);
      raf = requestAnimationFrame(loop);
    }

    build();
    var onResize = function () { build(); };
    window.addEventListener('resize', onResize);
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      draw(0); /* one static frame, no animation loop */
    } else {
      loop(0);
    }
    remember(host, function () {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    });
    return layer;
  }
  MOUNTS['horizon'] = mountHorizon;

  /* r128: presets are first-class mounts too — the editor's live-thumbnail gate checks
     MOUNTS[id], so without this the preset cards would never show a live engine preview */
  Object.keys(GRAINIENT_DEMO_PRESETS).forEach(function (pid) {
    MOUNTS[pid] = function (host, opts) {
      return mountGrainient(host, Object.assign({}, GRAINIENT_DEMO_PRESETS[pid], opts || {}));
    };
  });

  function mount(host, tplId, opts) {
    if (!host) return null;
    var id = String(tplId || '').trim().toLowerCase();
    id = ALIASES[id] || id;
    /* r128: the three OFFICIAL reactbits.dev/Grainient demo configs, verbatim props —
       each is the real Grainient engine wearing the exact demo the author published */
    var demoPreset = GRAINIENT_DEMO_PRESETS[id];
    if (demoPreset) {
      destroyHost(host);
      try { return mountGrainient(host, Object.assign({}, demoPreset, opts || {})); }
      catch (e) { console.error('dk-templates: mount failed for "' + tplId + '":', e && e.message); return null; }
    }
    var fn = MOUNTS[id];
    if (!fn) return null;
    destroyHost(host);
    try { return fn(host, opts || {}); } catch (e) { console.error('dk-templates: mount failed for "' + tplId + '":', e && e.message); return null; }
  }

  window.dkTemplates = {
    canvasCss: function () { return HOST_CSS + '\n' + LEGACY_CSS; },
    /* r147: HOST_CSS ONLY - for stores mounting the real effect stack. The legacy painted
       decorations in LEGACY_CSS are keyed on [data-dk-tpl=...] and would render the
       template a SECOND time inside the hero while the engine also runs (e.g. one beams
       pattern painted in the hero + the whole-store locked background behind it). */
    hostCss: function () { return HOST_CSS; },
    mount: mount,
    destroy: destroyHost,
    ishKeyframes: ishKeyframes,
    astroBubbleCss: astroBubbleCss,
    ISH_PATH: ISH_PATH,
    GRAINIENT_DEFAULT_COLORS: GRAINIENT_DEFAULT_COLORS,
    ASTRO_COBALT: ASTRO_COBALT,
    NEBULA_DEFAULTS: NEBULA_DEFAULTS,
    NEBULA_PRESETS: NEBULA_PRESETS,
    BEAMS_MINIMUM_BEAMS: BEAMS_MINIMUM_BEAMS,
    BEAMS_OPACITY_MAP: BEAMS_OPACITY_MAP,
    IPS_CONSTANTS: IPS_CONSTANTS,
    MOUNTS: MOUNTS,
    ALIASES: ALIASES,
    GRAINIENT_DEMO_PRESETS: GRAINIENT_DEMO_PRESETS,
    MAX_STIRS: MAX_STIRS,
    MAX_TWIRLS: MAX_TWIRLS,
    STIR_LIFE: STIR_LIFE,
    TWIRL_LIFE: TWIRL_LIFE,
    INTRO_SECONDS: INTRO_SECONDS
  };
})();
