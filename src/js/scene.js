/**
 * Scroll-driven product stage.
 *
 * One fixed canvas sits behind the page. Sections come in two kinds:
 * `.pane` is opaque and covers the canvas, `.stage` is transparent and
 * reveals it. Each stage holds a `[data-anchor]` element naming a pose.
 *
 * The choreography is anchored to the DOM, not to a scroll percentage.
 * Every frame the scene finds the anchor nearest the centre of the
 * viewport, moves the product to it, and turns the product by how far
 * that anchor has travelled through the viewport — so scrolling rotates
 * it. Position and scale cross-fade between the two nearest anchors.
 * That keeps the animation aligned at any viewport size, phone or
 * desktop, with no breakpoint-specific keyframes.
 */

import {
  ACESFilmicToneMapping,
  Group,
  DirectionalLight,
  MathUtils,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';

import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import {
  createMaterials,
  createHydreau,
  createTapPurifier,
  createShowerFilter,
} from './products.js';

/**
 * Each pose names the product to show and how to present it. `spin` is how
 * far it turns across a full pass through the viewport, in radians.
 */
const POSES = {
  hydreauHero:  { product: 'hydreau', rotX:  0.08, rotY: -0.70, spin: 0.50, scale: 0.80 },
  hydreauTurn:  { product: 'hydreau', rotX:  0.18, rotY:  0.72, spin: 0.62, scale: 0.86 },
  tapHero:      { product: 'tap',     rotX:  0.05, rotY: -0.55, spin: 0.48, scale: 1.15 },
  tapDetail:    { product: 'tap',     rotX:  0.14, rotY:  0.62, spin: 0.55, scale: 1.28 },
  showerHero:   { product: 'shower',  rotX:  0.07, rotY:  0.50, spin: 0.52, scale: 1.55 },
  hydreauCalm:  { product: 'hydreau', rotX:  0.06, rotY:  0.42, spin: 0.42, scale: 0.70 },
};

const CAM_Z = 8;
const FOV = 42;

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

/** Signed position of an element's centre in the viewport: +1 bottom, 0 centre, -1 top. */
function travel(rect, viewportH) {
  return MathUtils.clamp(((rect.top + rect.height / 2) - viewportH / 2) / (viewportH / 2), -1, 1);
}

/** How centred an element is: 1 at the middle, 0 once it is a screen away. */
function centrality(rect, viewportH) {
  const distance = Math.abs((rect.top + rect.height / 2) - viewportH / 2);
  const reach = viewportH * 0.95;
  return distance >= reach ? 0 : MathUtils.smoothstep(1 - distance / reach, 0, 1);
}

export function createProductScene({ canvas, fallback }) {
  const anchors = [...document.querySelectorAll('[data-anchor]')].map((el) => ({
    el,
    pose: POSES[el.dataset.pose] ?? POSES.hydreauHero,
  }));

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Reduced motion gets the static stand-in instead of a moving render.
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
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setClearAlpha(0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = CAM_Z;

  // A room environment does most of the lighting. Without it, metal and
  // clearcoat have nothing to reflect and every part reads as flat plastic.
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = environment.texture;
  pmrem.dispose();

  const key = new DirectionalLight(0xffffff, 1.6);
  key.position.set(3.2, 4.5, 4.0);
  scene.add(key);

  const rim = new DirectionalLight(0xbfe8ff, 0.95);
  rim.position.set(-3.6, 1.6, -2.6);
  scene.add(rim);

  const fill = new DirectionalLight(0xffffff, 0.55);
  fill.position.set(-2.0, -1.2, 3.4);
  scene.add(fill);

  /* ── Products ────────────────────────────────────────────── */

  const materials = createMaterials();
  const stage = new Group();
  scene.add(stage);

  const products = {
    hydreau: createHydreau(materials),
    tap: createTapPurifier(materials),
    shower: createShowerFilter(materials),
  };

  // Collected once so the reveal fade does not walk the graph every frame.
  const fadeTargets = new Map();
  for (const [name, group] of Object.entries(products)) {
    stage.add(group);
    group.visible = false;

    const list = [];
    group.traverse((node) => {
      if (!node.isMesh) return;
      node.material.transparent = true;
      list.push(node.material);
    });
    fadeTargets.set(name, list);
  }

  /* ── State ───────────────────────────────────────────────── */

  const target = { x: 0, y: 0, scale: 1, rotX: 0, rotY: 0, reveal: 0 };
  const current = { ...target };

  let active = 'hydreau';
  let pending = 'hydreau';
  let viewport = { w: 1, h: 1, worldW: 1, worldH: 1, sizeScale: 1 };
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  let running = true;
  let frame = 0;
  let clock = 0;
  let last = performance.now();

  // The tallest product, used to keep every pose framed the same way.
  const compact = window.matchMedia('(max-width: 820px)').matches;

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;

    // Past ~2 the extra pixels cost far more than they show.
    const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.75 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);

    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const worldH = 2 * Math.tan(MathUtils.degToRad(FOV) / 2) * CAM_Z;
    viewport = {
      w, h,
      worldH,
      worldW: worldH * camera.aspect,
      sizeScale: MathUtils.clamp(w / 1280, 0.62, 1),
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
   * Read the layout. The dominant anchor decides which product is on
   * stage and how far it has turned; position and scale blend with the
   * runner-up so the move between sections is continuous.
   */
  function sample() {
    let best = null, bestW = 0, bestRect = null;
    let second = null, secondW = 0, secondRect = null;

    for (const anchor of anchors) {
      const rect = anchor.el.getBoundingClientRect();
      const weight = centrality(rect, viewport.h);
      if (weight <= 0) continue;

      if (weight > bestW) {
        second = best; secondW = bestW; secondRect = bestRect;
        best = anchor; bestW = weight; bestRect = rect;
      } else if (weight > secondW) {
        second = anchor; secondW = weight; secondRect = rect;
      }
    }

    if (!best) {
      target.reveal = 0;
      return;
    }

    const mix = bestW + secondW > 0 ? secondW / (bestW + secondW) : 0;

    let px = bestRect.left + bestRect.width / 2;
    let py = bestRect.top + bestRect.height / 2;
    let scale = best.pose.scale;

    if (second && mix > 0) {
      px = MathUtils.lerp(px, secondRect.left + secondRect.width / 2, mix);
      py = MathUtils.lerp(py, secondRect.top + secondRect.height / 2, mix);
      scale = MathUtils.lerp(scale, second.pose.scale, mix);
    }

    const world = toWorld(px, py);
    target.x = world.x;
    target.y = world.y;
    target.scale = scale;
    target.reveal = bestW;
    target.rotX = best.pose.rotX;
    // Scrolling is the input: the further the anchor has travelled through
    // the viewport, the further the product has turned.
    target.rotY = best.pose.rotY - travel(bestRect, viewport.h) * best.pose.spin;

    // Products share materials, so cross-fading two at once would fight
    // over the same opacity. Hand off instead: request the new product,
    // hold reveal at zero so the outgoing one fades, and swap once it has.
    pending = best.pose.product;
    if (pending !== active) target.reveal = 0;
  }

  function render(now) {
    frame = requestAnimationFrame(render);
    if (!running) return;

    // Frame-rate independent damping, so a 120Hz display does not chase
    // four times faster than a 30Hz one.
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const ease = 1 - Math.pow(0.001, dt);
    clock += dt;

    sample();

    current.x = MathUtils.lerp(current.x, target.x, ease);
    current.y = MathUtils.lerp(current.y, target.y, ease);
    current.scale = MathUtils.lerp(current.scale, target.scale, ease);
    current.rotX = MathUtils.lerp(current.rotX, target.rotX, ease);
    current.rotY = MathUtils.lerp(current.rotY, target.rotY, ease);
    current.reveal = MathUtils.lerp(current.reveal, target.reveal, ease);

    if (pending !== active && current.reveal < 0.04) active = pending;

    // Pointer parallax, desktop only.
    pointer.x = MathUtils.lerp(pointer.x, pointer.tx, ease * 0.6);
    pointer.y = MathUtils.lerp(pointer.y, pointer.ty, ease * 0.6);

    const scale = current.scale * viewport.sizeScale;
    const settle = (1 - current.reveal) * 0.35;   // rises into place as it appears

    for (const [name, group] of Object.entries(products)) {
      const on = name === active;
      group.visible = on && current.reveal > 0.01;
      if (!on) continue;

      group.position.set(
        current.x + pointer.x,
        current.y + pointer.y - settle + Math.sin(clock * 0.6) * 0.02,
        0
      );
      group.scale.setScalar(scale);
      group.rotation.set(current.rotX, current.rotY, 0);

      for (const material of fadeTargets.get(name)) {
        material.opacity = material.userData.baseOpacity * current.reveal;
      }
    }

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
    pointer.tx = (event.clientX / viewport.w - 0.5) * 0.35;
    pointer.ty = -(event.clientY / viewport.h - 0.5) * 0.35;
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

      stage.traverse((node) => {
        if (!node.isMesh) return;
        node.geometry.dispose();
        node.material.map?.dispose();
        node.material.dispose();
      });
      environment.texture.dispose();
      renderer.dispose();
    },
  };
}
