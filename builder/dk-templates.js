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

   NOT included (their authors hide the source behind a free 21st.dev login):
   - Product Rail Gallery (dhxwhy)      — locked card in the picker
   - Animated Shader Hero (ravikatiyar162) — locked card in the picker
   ============================================================================ */
(function () {
  'use strict';
  if (window.dkTemplates) return;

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
      view.ratio = Math.min(settings.dpr || window.devicePixelRatio || 1, 2);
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
      dpr = Math.min(window.devicePixelRatio || 1, Math.max(maxDpr, 0.5));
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
      var dpr = window.devicePixelRatio || 1;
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
      dpr = Math.min(2, window.devicePixelRatio || 1);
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
   *  Dispatcher + host CSS                                               *
   * ==================================================================== */
  var MOUNTS = {
    'grainient': mountGrainient,
    'image-stream': mountImageStream,
    'ips': mountPerspectiveSlider,
    'halftone': mountHalftone,
    'beams': mountBeams,
    'astro': mountAstro
  };
  /* r126 backward-compat aliases — stores saved before r127 keep working */
  var ALIASES = { 'grain': 'grainient', 'stream': 'image-stream', 'bubble': 'astro', 'slider': 'ips' };

  var HOST_CSS = [
    '[data-dk-engine]{position:absolute;inset:0;z-index:0;overflow:hidden;pointer-events:none;}',
    '[data-dk-engine][data-interactive="1"]{pointer-events:auto;touch-action:none;}',
    '.hero > *:not([data-dk-engine]){position:relative;z-index:1;}',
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

  function mount(host, tplId, opts) {
    if (!host) return null;
    var id = String(tplId || '').trim().toLowerCase();
    id = ALIASES[id] || id;
    var fn = MOUNTS[id];
    if (!fn) return null;
    destroyHost(host);
    try { return fn(host, opts || {}); } catch (_e) { return null; }
  }

  window.dkTemplates = {
    canvasCss: function () { return HOST_CSS + '\n' + LEGACY_CSS; },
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
    MAX_STIRS: MAX_STIRS,
    MAX_TWIRLS: MAX_TWIRLS,
    STIR_LIFE: STIR_LIFE,
    TWIRL_LIFE: TWIRL_LIFE,
    INTRO_SECONDS: INTRO_SECONDS
  };
})();
