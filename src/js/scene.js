/**
 * Scroll-driven WebGL stage.
 *
 * A single fixed canvas sits behind the page. Sections marked `.stage` are
 * transparent, so the orb is revealed through them and hidden behind the
 * opaque `.pane` sections as they scroll over it.
 *
 * Choreography is anchored to the DOM rather than to a global scroll
 * percentage: every `[data-anchor]` element names a preset and a position.
 * Each frame the orb blends between the two anchors nearest the centre of
 * the viewport, so the animation stays aligned at any viewport size — phone
 * or desktop — without breakpoint-specific keyframes.
 */

import {
  Color,
  IcosahedronGeometry,
  Mesh,
  MathUtils,
  PerspectiveCamera,
  Points,
  BufferGeometry,
  BufferAttribute,
  Scene,
  ShaderMaterial,
  LinearSRGBColorSpace,
  WebGLRenderer,
} from 'three';

import { orbVertex, orbFragment, dropVertex, dropFragment } from './shaders.js';

/**
 * Each preset is a state of the water: murky and turbulent through
 * treatment, then clear and calm once it is back in service.
 */
const PRESETS = {
  /* Clear and calm: water already back in service. */
  hero: {
    radius: 1.10, amp: 0.19, freq: 0.95, speed: 0.22, spin: 0.10,
    colorA: '#063b52', colorB: '#22d3ee', rim: '#a5f3fc',
    orbOpacity: 0.94, spread: 0.95, dropOpacity: 0.50, dropColor: '#38bdf8',
  },
  /* Agitated and clouded: wastewater entering treatment. */
  turbulence: {
    radius: 1.16, amp: 0.27, freq: 1.55, speed: 0.72, spin: 0.24,
    colorA: '#14343d', colorB: '#5f958f', rim: '#a7ded6',
    orbOpacity: 0.96, spread: 1.10, dropOpacity: 0.58, dropColor: '#2dd4bf',
  },
  /* Tight and dense: the connected fleet, seen as data. */
  network: {
    radius: 0.94, amp: 0.11, freq: 2.40, speed: 0.42, spin: 0.30,
    colorA: '#082f49', colorB: '#22d3ee', rim: '#cffafe',
    orbOpacity: 0.90, spread: 1.35, dropOpacity: 0.72, dropColor: '#22d3ee',
  },
  /* Settled and bright: the loop closed. */
  reuse: {
    radius: 1.06, amp: 0.17, freq: 0.90, speed: 0.18, spin: 0.08,
    colorA: '#064e4a', colorB: '#5eead4', rim: '#ecfeff',
    orbOpacity: 0.92, spread: 0.90, dropOpacity: 0.42, dropColor: '#5eead4',
  },
};

const CAM_Z = 8;
const FOV = 42;

/** Numeric preset keys, interpolated every frame. */
const SCALARS = ['radius', 'amp', 'freq', 'speed', 'spin',
                 'orbOpacity', 'spread', 'dropOpacity'];
/** Colour preset keys, interpolated in the same pass. */
const COLORS = ['colorA', 'colorB', 'rim', 'dropColor'];

function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

/** How centred an element is in the viewport, 1 at the middle and 0 offscreen. */
function centrality(el, viewportH) {
  const rect = el.getBoundingClientRect();
  const center = rect.top + rect.height / 2;
  const distance = Math.abs(center - viewportH / 2);
  const reach = viewportH * 0.95;
  return distance >= reach ? 0 : MathUtils.smoothstep(1 - distance / reach, 0, 1);
}

export function createWaterScene({ canvas, fallback }) {
  const anchors = [...document.querySelectorAll('[data-anchor]')].map((el) => ({
    el,
    preset: PRESETS[el.dataset.preset] ?? PRESETS.hero,
  }));

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Reduced motion gets the static gradient instead of a moving orb.
  if (!anchors.length || !supportsWebGL() || reducedMotion) {
    if (fallback) fallback.hidden = false;
    return { destroy() {} };
  }

  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  // The orb shaders encode to sRGB themselves, so leave the buffer untouched.
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setClearAlpha(0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = CAM_Z;

  // Fewer triangles and droplets on small screens, where fill rate is the
  // limit and the orb is physically smaller anyway.
  const compact = window.matchMedia('(max-width: 820px)').matches;
  // Subdivision 5 is ~61k vertices and each one runs six noise samples, so
  // this is the knob that decides whether the page holds 60fps on a phone.
  const detail = compact ? 4 : 5;
  const dropCount = compact ? 320 : 760;

  /* ── Orb ─────────────────────────────────────────────────── */

  const orbUniforms = {
    uTime:      { value: 0 },
    uNoiseAmp:  { value: PRESETS.hero.amp },
    uNoiseFreq: { value: PRESETS.hero.freq },
    uSpeed:     { value: PRESETS.hero.speed },
    uColorA:    { value: new Color(PRESETS.hero.colorA) },
    uColorB:    { value: new Color(PRESETS.hero.colorB) },
    uColorRim:  { value: new Color(PRESETS.hero.rim) },
    uOpacity:   { value: 0 },
  };

  const orb = new Mesh(
    new IcosahedronGeometry(1, detail),
    new ShaderMaterial({
      uniforms: orbUniforms,
      vertexShader: orbVertex,
      fragmentShader: orbFragment,
      transparent: true,
    })
  );
  scene.add(orb);

  /* ── Droplet field ───────────────────────────────────────── */

  const positions = new Float32Array(dropCount * 3);
  const scales = new Float32Array(dropCount);
  const seeds = new Float32Array(dropCount);

  for (let i = 0; i < dropCount; i += 1) {
    // Uniform direction, biased radius, so droplets form a shell around the orb.
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const r = 1.20 + Math.pow(Math.random(), 0.85) * 1.20;

    positions[i * 3 + 0] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = r * Math.cos(phi);

    scales[i] = 0.25 + Math.random() * 0.75;
    seeds[i] = Math.random();
  }

  const dropGeometry = new BufferGeometry();
  dropGeometry.setAttribute('position', new BufferAttribute(positions, 3));
  dropGeometry.setAttribute('aScale', new BufferAttribute(scales, 1));
  dropGeometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));

  const dropUniforms = {
    uTime:       { value: 0 },
    uSpread:     { value: PRESETS.hero.spread },
    uSize:       { value: compact ? 2.6 : 3.2 },
    uPixelRatio: { value: 1 },
    uColor:      { value: new Color(PRESETS.hero.dropColor) },
    uOpacity:    { value: 0 },
  };

  const drops = new Points(
    dropGeometry,
    new ShaderMaterial({
      uniforms: dropUniforms,
      vertexShader: dropVertex,
      fragmentShader: dropFragment,
      transparent: true,
      depthWrite: false,
    })
  );
  scene.add(drops);

  /* ── State ───────────────────────────────────────────────── */

  // `target` is recomputed from the DOM each frame; `current` chases it,
  // which is what turns discrete section boundaries into a continuous motion.
  const target = { x: 0, y: 0, reveal: 0 };
  const current = { x: 0, y: 0, reveal: 0 };
  for (const key of SCALARS) {
    target[key] = PRESETS.hero[key];
    current[key] = PRESETS.hero[key];
  }

  const targetColors = {};
  const currentColors = {};
  for (const key of COLORS) {
    targetColors[key] = new Color(PRESETS.hero[key]);
    currentColors[key] = new Color(PRESETS.hero[key]);
  }

  // Reused so the per-frame colour blend does not allocate.
  const scratchColor = new Color();

  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  let viewport = { w: 1, h: 1, worldW: 1, worldH: 1, sizeScale: 1 };
  let running = true;
  let frame = 0;
  let clock = 0;
  let last = performance.now();

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Cap DPR: past ~2 the extra pixels cost far more than they show.
    const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    dropUniforms.uPixelRatio.value = dpr;

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const worldH = 2 * Math.tan(MathUtils.degToRad(FOV) / 2) * CAM_Z;
    viewport = {
      w, h,
      worldH,
      worldW: worldH * camera.aspect,
      sizeScale: MathUtils.clamp(w / 1200, 0.60, 1),
    };
  }

  /** Screen pixels -> world units on the z = 0 plane. */
  function toWorld(px, py) {
    return {
      x: (px / viewport.w - 0.5) * viewport.worldW,
      y: -(py / viewport.h - 0.5) * viewport.worldH,
    };
  }

  /**
   * Blend the two most-centred anchors. One anchor alone would snap between
   * sections; two weighted by centrality gives a continuous cross-fade.
   */
  function sample() {
    let bestEl = null, bestW = 0, secondEl = null, secondW = 0;
    let bestPreset = PRESETS.hero, secondPreset = null;

    for (const anchor of anchors) {
      const weight = centrality(anchor.el, viewport.h);
      if (weight <= 0) continue;
      if (weight > bestW) {
        secondEl = bestEl; secondW = bestW; secondPreset = bestPreset;
        bestEl = anchor.el; bestW = weight; bestPreset = anchor.preset;
      } else if (weight > secondW) {
        secondEl = anchor.el; secondW = weight; secondPreset = anchor.preset;
      }
    }

    if (!bestEl) {
      target.reveal = 0;
      return;
    }

    const total = bestW + secondW;
    const mix = total > 0 ? secondW / total : 0;

    const a = bestEl.getBoundingClientRect();
    let px = a.left + a.width / 2;
    let py = a.top + a.height / 2;

    if (secondEl && mix > 0) {
      const b = secondEl.getBoundingClientRect();
      px = MathUtils.lerp(px, b.left + b.width / 2, mix);
      py = MathUtils.lerp(py, b.top + b.height / 2, mix);
    }

    const world = toWorld(px, py);
    target.x = world.x;
    target.y = world.y;
    target.reveal = Math.max(bestW, 0);

    for (const key of SCALARS) {
      const from = bestPreset[key];
      const to = secondPreset ? secondPreset[key] : from;
      target[key] = MathUtils.lerp(from, to, mix);
    }
    for (const key of COLORS) {
      targetColors[key].set(bestPreset[key]);
      if (secondPreset) targetColors[key].lerp(scratchColor.set(secondPreset[key]), mix);
    }
  }

  function render(now) {
    frame = requestAnimationFrame(render);
    if (!running) return;

    // Frame-rate independent damping, so a 120 Hz display does not chase
    // four times faster than a 30 Hz one.
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const ease = 1 - Math.pow(0.001, dt);

    clock += dt;

    sample();

    current.x = MathUtils.lerp(current.x, target.x, ease);
    current.y = MathUtils.lerp(current.y, target.y, ease);
    current.reveal = MathUtils.lerp(current.reveal, target.reveal, ease);
    for (const key of SCALARS) {
      current[key] = MathUtils.lerp(current[key], target[key], ease);
    }
    for (const key of COLORS) {
      currentColors[key].lerp(targetColors[key], ease);
    }

    // Pointer parallax, desktop only — a few world units of drift, no more.
    pointer.x = MathUtils.lerp(pointer.x, pointer.tx, ease * 0.6);
    pointer.y = MathUtils.lerp(pointer.y, pointer.ty, ease * 0.6);

    const scale = current.radius * viewport.sizeScale;
    orb.position.set(current.x + pointer.x, current.y + pointer.y, 0);
    orb.scale.setScalar(scale);
    orb.rotation.y += dt * current.spin;
    orb.rotation.x = Math.sin(clock * 0.12) * 0.16;

    drops.position.copy(orb.position);
    drops.scale.setScalar(scale);
    drops.rotation.y -= dt * current.spin * 0.45;

    orbUniforms.uTime.value = clock;
    orbUniforms.uNoiseAmp.value = current.amp;
    orbUniforms.uNoiseFreq.value = current.freq;
    orbUniforms.uSpeed.value = current.speed;
    orbUniforms.uOpacity.value = current.orbOpacity * current.reveal;
    orbUniforms.uColorA.value.copy(currentColors.colorA);
    orbUniforms.uColorB.value.copy(currentColors.colorB);
    orbUniforms.uColorRim.value.copy(currentColors.rim);

    dropUniforms.uTime.value = clock;
    dropUniforms.uSpread.value = current.spread;
    dropUniforms.uOpacity.value = current.dropOpacity * current.reveal;
    dropUniforms.uColor.value.copy(currentColors.dropColor);

    renderer.render(scene, camera);
  }

  /* ── Wiring ──────────────────────────────────────────────── */

  const onResize = () => resize();
  const onVisibility = () => {
    running = !document.hidden;
    last = performance.now();
  };
  const onPointerMove = (event) => {
    if (compact) return;
    pointer.tx = (event.clientX / viewport.w - 0.5) * 0.5;
    pointer.ty = -(event.clientY / viewport.h - 0.5) * 0.5;
  };
  const onContextLost = (event) => {
    event.preventDefault();
    running = false;
    if (fallback) fallback.hidden = false;
  };

  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('webglcontextlost', onContextLost);

  resize();
  frame = requestAnimationFrame(render);

  return {
    destroy() {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      orb.geometry.dispose();
      orb.material.dispose();
      dropGeometry.dispose();
      drops.material.dispose();
      renderer.dispose();
    },
  };
}
