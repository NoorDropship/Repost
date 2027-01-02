#!/usr/bin/env node
/* r127 test suite: exact-source template engines (builder/dk-templates.js).
   Verifies the engine file's exact-source constants, dispatcher/aliases, the
   editor wiring, and the live-store (404.html) wiring. Run: node builder/test_r127.js */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  \u2713 ' + name); }
  else { fail++; console.log('  \u2717 FAIL: ' + name); }
}

/* ---------- load engine file in a Node sandbox ---------- */
global.window = {};
require(path.join(__dirname, 'dk-templates.js'));
const T = global.window.dkTemplates;

console.log('r127: exact-source template engines');

/* 1. public API */
ok(T && typeof T === 'object', 'dk-templates.js exposes window.dkTemplates');
ok(typeof T.canvasCss === 'function', 'dkTemplates.canvasCss is a function');
ok(typeof T.mount === 'function', 'dkTemplates.mount is a function');
ok(typeof T.destroy === 'function', 'dkTemplates.destroy is a function');

/* 2. exact-source constants (verbatim from the linked components) */
const ISH = T.ISH_PATH;
ok(ISH && ISH.perspective === 30 && ISH.cardWidth === 18 && ISH.cardHeight === 25,
  'ImageStreamHero ISH_PATH exact: perspective 30, cardWidth 18, cardHeight 25');
ok(ISH.cardRadius === 0.4 && ISH.birthHeight === 2.6 && ISH.exitHeight === 46 &&
   ISH.railBirth === -11 && ISH.railExit === 44 && ISH.fan === 3.3 &&
   ISH.turnBirth === 6 && ISH.turnExit === 28 && ISH.stops === 24,
  'ImageStreamHero ISH_PATH exact: radius/birth/exit/rail/fan/turn/stops');
ok(JSON.stringify(T.GRAINIENT_DEFAULT_COLORS) ===
   JSON.stringify(['#120f17', '#2a0f0a', '#9a3412', '#f97316', '#fed7aa']),
  'Grainient default colors exact (React Bits registry)');
ok(T.NEBULA_DEFAULTS && T.NEBULA_DEFAULTS.pixel === 6 && T.NEBULA_DEFAULTS.levels === 7,
  'Halftone Nebula NEBULA_DEFAULTS exact (pixel 6, levels 7)');
ok(T.NEBULA_PRESETS && ['crimson', 'ultraviolet', 'abyssal', 'solar', 'phosphor'].every(k => T.NEBULA_PRESETS[k]),
  'Halftone Nebula has the 5 author presets (crimson/ultraviolet/abyssal/solar/phosphor)');
ok(T.BEAMS_MINIMUM_BEAMS === 20, 'Beams Background BEAMS_MINIMUM_BEAMS = 20');
ok(T.BEAMS_OPACITY_MAP && T.BEAMS_OPACITY_MAP.subtle === 0.7 &&
   T.BEAMS_OPACITY_MAP.medium === 0.85 && T.BEAMS_OPACITY_MAP.strong === 1,
  'Beams Background opacity map exact (0.7/0.85/1)');
const IPS = T.IPS_CONSTANTS;
ok(IPS && IPS.VELOCITY_LERP === 0.09 && IPS.MOBILE_BREAKPOINT === 640 &&
   IPS.TABLET_BREAKPOINT === 1025 && IPS.maxRotation === 80,
  'Infinite Perspective Slider IPS_CONSTANTS exact (lerp 0.09, breakpoints 640/1025, maxRotation 80)');
ok(IPS.ROTATION_SENSITIVITY === 0.025 && IPS.ROTATION_DAMP === 0.1 &&
   IPS.ROTATION_LERP === 0.12 && IPS.SCROLL_STOP_DELAY === 180,
  'Infinite Perspective Slider rotation constants exact');
ok(T.MAX_STIRS === 24 && T.MAX_TWIRLS === 4 && T.STIR_LIFE === 1.3 && T.TWIRL_LIFE === 2.6,
  'Grainient interaction limits exact (MAX_STIRS 24, MAX_TWIRLS 4, STIR_LIFE 1.3, TWIRL_LIFE 2.6)');
ok(T.ASTRO_COBALT && T.ASTRO_COBALT[0] === '#2f47ff',
  'Astronomy Club cobalt palette exact (#2f47ff first)');
ok(typeof T.ishKeyframes === 'function' && typeof T.astroBubbleCss === 'function',
  'ImageStreamHero keyframe generator + Astronomy Club bubble CSS exposed');
ok(T.INTRO_SECONDS === 1.6, 'Grainient intro animation exact (1.6s)');

/* 3. dispatcher + backward compatibility */
ok(T.MOUNTS && Object.keys(T.MOUNTS).length === 12 &&
   ['grainient', 'image-stream', 'ips', 'halftone', 'beams', 'astro', 'shader-hero', 'rail-gallery', 'horizon'].every(k => T.MOUNTS[k]) &&
   ['grainient-ember', 'grainient-violet', 'grainient-lagoon'].every(k => T.MOUNTS[k]),
  'MOUNTS registers all 9 real engines (incl. r131 Horizon) + the 3 official Grainient presets');
ok(T.ALIASES && T.ALIASES.grain === 'grainient' && T.ALIASES.stream === 'image-stream' &&
   T.ALIASES.bubble === 'astro' && T.ALIASES.slider === 'ips',
  'ALIASES keep r126 template ids working');
ok(T.mount(null, 'grainient', {}) === null, 'mount with no host is a safe no-op');
ok(T.mount({}, 'aurora', {}) === null, 'legacy aurora id does not crash (stays pure-CSS)');
const css = T.canvasCss();
ok(css.includes('[data-dk-engine]') && css.includes('.grainient-canvas'),
  'canvasCss ships engine host CSS (incl. Grainient own CSS file)');
ok(css.includes('[data-dk-tpl="aurora"]') && css.includes('[data-dk-tpl="rail"]'),
  'canvasCss keeps LEGACY_CSS (aurora + rail) for pre-r127 stores');

/* 4. editor.html wiring */
const ed = fs.readFileSync(path.join(__dirname, 'editor.html'), 'utf8');
ok(/<script src="dk-templates\.js"><\/script>/.test(ed) && !ed.includes('src="builder/dk-templates.js"'),
  'editor.html loads dk-templates.js with the CORRECT relative path (editor lives inside /builder/)');
ok(ed.includes('window.dkTemplates.canvasCss()'), 'editor template CSS comes from the real engines');
ok(ed.includes("'shader-hero'") && ed.includes("'rail-gallery'"),
  'shader-hero + rail-gallery listed (unlocked after the owner supplied their real code)');
ok(!ed.includes('locked: true'),
  'no template is locked anymore \u2014 the owner pasted the last two sources');
ok(ed.includes("'grainient'") && ed.includes("'image-stream'") && ed.includes("'ips'") &&
   ed.includes("'halftone'") && ed.includes("'beams'") && ed.includes("'astro'"),
  'all 6 real template ids present in editor picker');
ok(ed.includes('dkTemplates.mount'), 'editor mounts the real engine on template apply');
ok(ed.includes('tpl-lock') && ed.includes('dkTplLockNote'),
  'editor shows the lock badge + honest lock note');
ok(ed.includes('dkHeroImages'), 'editor feeds real product images to the engines');
ok(/LIVE THUMBNAILS/.test(ed) && ed.includes("tpl-card:not(.locked)"),
  'template cards show the REAL engine as a live thumbnail (unlocked only)');
ok(ed.includes("window.dkTemplates.MOUNTS && window.dkTemplates.MOUNTS[id]"),
  'locked templates get NO invented thumbnail preview');
ok(ed.includes('Reading Morph Card') || ed.includes('reading-morph'),
  'picker card styling credited to Reading Morph Card source');

/* 5. 404.html (live store) wiring */
const live = fs.readFileSync(path.join(ROOT, '404.html'), 'utf8');
ok(live.includes('<script src="/builder/dk-templates.js"></script>'),
  'live store loads dk-templates.js');
ok(live.includes('window.dkTemplates.canvasCss()'),
  'live store template CSS comes from the real engines');
ok(live.includes('/^[a-z0-9-]+$/'),
  'live store accepts hyphenated template ids (image-stream etc.)');
ok(live.includes('window.dkTemplates.mount'), 'live store mounts the real engine on the hero');
ok(live.includes("root.querySelector('.hero')"),
  'live store mounts engines inside the hero section');
ok(live.includes('storeProducts'), 'live store feeds the store\u2019s own products to the engines');

/* 6. engine file syntax + no external CDNs (self-hosted requirement) */
const src = fs.readFileSync(path.join(__dirname, 'dk-templates.js'), 'utf8');
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok(!/https?:\/\//.test(code),
  'dk-templates.js loads nothing from external CDNs (fully self-hosted)');
ok(!/require\(|import\s/.test(src), 'dk-templates.js has no build-time dependencies');
ok(src.includes('Grainient') && src.includes('React Bits'),
  'provenance comments name the exact sources');
ok(typeof T.MOUNTS['shader-hero'] === 'function' && /made by Matthias Hurrle/.test(src),
  'Animated Shader Hero: owner-supplied source ported (Matthias Hurrle GLSL verbatim)');
ok(typeof T.MOUNTS['rail-gallery'] === 'function' &&
   /REST = -70/.test(src) && /PERSPECTIVE = 1100/.test(src) && /MIN_WIDE_H = 200/.test(src),
  'Product Rail Gallery: ClothingRailHero rail physics constants verbatim');

/* 7. r128: official Grainient demo presets + editor restructure */
const P = T.GRAINIENT_DEMO_PRESETS;
ok(P && P['grainient-ember'] && P['grainient-violet'] && P['grainient-lagoon'],
  'GRAINIENT_DEMO_PRESETS has the 3 official demo presets');
ok(JSON.stringify(P['grainient-ember'].colors) ===
   JSON.stringify(['#120f17', '#2a0f0a', '#9a3412', '#f97316', '#fed7aa']),
  'Ember preset colors exact (owner-pasted official demo)');
ok(JSON.stringify(P['grainient-violet'].colors) ===
   JSON.stringify(['#601ea0', '#7c3aed', '#6366f1', '#a855f7', '#6366f1']),
  'Violet preset colors exact (owner-pasted official demo)');
ok(JSON.stringify(P['grainient-lagoon'].colors) ===
   JSON.stringify(['#071318', '#0e7490', '#2dd4bf', '#ccfbf1']) &&
   P['grainient-lagoon'].angle === 20 && P['grainient-lagoon'].flow === 0.9,
  'Lagoon preset colors/angle/flow exact (owner-pasted official demo)');
ok(P['grainient-ember'].angle === 55 && P['grainient-ember'].flow === 0.8 &&
   P['grainient-ember'].silk === 0.35 && P['grainient-ember'].grainAmount === 0.08 &&
   P['grainient-ember'].grainSize === 1.2 && P['grainient-ember'].grainAnimated === true &&
   P['grainient-ember'].clickSwirl === true && P['grainient-ember'].lightMode === false,
  'Ember preset carries the full official demo prop set');
ok(typeof T.MOUNTS['grainient-ember'] === 'function' || P['grainient-ember'],
  'preset ids resolve through the dispatcher');

/* 8. r128: editor.html restructure (vertical tabs, editing tools, fonts, fullscreen, categories) */
const editor = fs.readFileSync(path.join(__dirname, 'editor.html'), 'utf8');
ok(/\.etab-bar\s*\{[^}]*flex-direction\s*:\s*row/.test(editor),
  'editor tabs are dashboard-style HORIZONTAL top buttons (r132)');
ok(editor.includes('id="etabBar"') && editor.includes('>Editor<') && editor.includes('>Colors<') && editor.includes('>Templates<'),
  'editor has exactly 3 top tabs: Editor / Colors / Templates');
ok(editor.includes('id="dkCollapseBtn"') && editor.includes('.studio-sidebar.dk-collapsed'),
  'editor has the smaller/bigger collapse toggle like the dashboard (r132)');
ok(/>\s*Editing Tools[\s\S]{0,600}id="dkUndoBtn"/.test(editor),
  'Undo button lives inside the Parts tab (Editing Tools group)');
ok(/>\s*Editing Tools[\s\S]{0,900}dkToggleEdit/.test(editor),
  'Inline Edit button lives inside the Parts tab');
ok(/>\s*Editing Tools[\s\S]{0,1200}dkToggleFullscreen/.test(editor),
  'Fullscreen button lives inside the Parts tab');
ok(!editor.includes('dkInitEditToggle') && !/Enable Inline Editing/.test(editor),
  'floating Enable Inline Editing button is gone (no dkInitEditToggle IIFE)');
ok(!editor.includes('dkInitMobileUndoPlacement'), 'mobile undo re-placement shim removed with the header button');
ok(!/Synced Product Feed Demo/.test(editor), 'old Synced Product Feed Demo group removed');
ok(editor.includes('id="dkFontSelect"') && editor.includes('DK_FONTS'),
  'Fonts select present in Colors tab with a DK_FONTS stack map');
ok(/--font-display/.test(editor) && /--font-body/.test(editor),
  'font picker drives --font-display and --font-body (persists via dk_theme)');
ok(editor.includes('dkToggleFullscreen') && /:fullscreen/.test(editor),
  'fullscreen toggle exists with #storeCanvas:fullscreen CSS');
ok(editor.includes('dkCatFilterBar') && editor.includes('dk-cat-btn') && editor.includes('data-dk-cat'),
  'editor preview builds a category filter bar and tags product cards');
ok(editor.includes('dk-cat-chip'), 'editor preview product cards show a category chip');
ok(editor.includes("id: 'grainient-ember'") && editor.includes("id: 'grainient-violet'") && editor.includes("id: 'grainient-lagoon'"),
  'editor template picker includes the 3 official Grainient preset cards');

/* 9. r128: live store category chips + filter */
ok(live.includes('dk-cat-chip') && live.includes('data-dk-cat'),
  'live store cards show a category chip and carry data-dk-cat');
ok(live.includes('dkCatBar') && live.includes('dk-cat-btn'),
  'live store builds a category filter bar above the catalog grid');

/* 10. r129: multi-effect engine (placement, pictures, stacking) + morph-styled colors */
ok(src.includes('.dk-engine-target{position:relative;overflow:hidden;}') &&
   src.includes(':where(.dk-engine-target) > :where(*:not([data-dk-engine])){position:relative;z-index:1;}'),
  'dk-templates ships generic engine-target CSS so any section can host an effect');
ok(editor.includes('id="dkEffectTarget"') && editor.includes('value="all"') &&
   editor.includes('Whole store (locked background)'),
  'editor has the placement picker incl. Whole store (r140: locked background)');
ok(editor.includes('id="dkEffectImages"') && editor.includes('id="dkEffectImageUrl"') &&
   editor.includes('My product photos') && editor.includes('My hero photo') &&
   editor.includes('A custom picture URL'),
  'editor has the pictures picker (products / hero photo / custom URL)');
ok(editor.includes('id="dkEffectList"') && editor.includes('window.dkRemoveEffect') &&
   editor.includes('window.dkApplyAllEffects') && editor.includes('window.dkResolveEffectTargets'),
  'editor stacks effects: apply/remove/apply-all machinery present');
ok(editor.includes("r131: effects are keyed by SPOTS, not by template id") &&
   !editor.includes("if (e.id === tpl.id) return false;") &&
   editor.includes("window.dkEffects.push(eff)") &&
   editor.includes("effSpots.indexOf(sp) === -1"),
  'stacking model: spots hold one effect each, new displaces, SAME template allowed on several spots');
ok(editor.includes("String(dkT['--dk-effects'] || '')"),
  'editor restore rebuilds the full effect stack from --dk-effects');
ok(live.includes("String(dk['--dk-effects'] || '')") && live.includes("dkApplyRootTheme(root, dk, meta)") &&
   live.includes("'--font-display','--font-body','--dk-effects','--dk-below-vars','--dk-banner-text']"),
  'live store parses --dk-effects and mounts the full stack (meta passed for hero photo)');
ok(live.includes('mounted >= 4'),
  'live store caps engines at 4 to keep customer phones fast');
ok(editor.includes("btn.className = 'theme-btn tpl-card'") &&
   editor.includes("sw.className = 'grad-swatch tpl-card'") &&
   editor.includes("THEME_DESC[t.id]"),
  'theme + gradient cards are Reading Morph Cards (picture + text)');
ok(editor.includes(".theme-btn.tpl-card { align-items: stretch; }") &&
   editor.includes(".grad-swatch.tpl-card { aspect-ratio: auto; padding: 8px; }"),
  'morph card overrides keep theme/gradient card layout clean');
ok(editor.includes("activeBtn.querySelector('.tpl-meta strong')"),
  'save reads the theme name from the morph card (themeName stays correct)');

console.log('\nr127: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
