/**
 * The three Dracoss products, built as real geometry rather than an
 * abstract shape: the Hydreau wastewater engine, the tap purifier and
 * the shower filter.
 *
 * Everything is lit by an environment map, so the materials do the work —
 * brushed aluminium, soft-touch graphite, ceramic white, chrome. No
 * transmission: it needs its own render target every frame and costs more
 * on a phone than the look is worth at this size.
 */

import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  SRGBColorSpace,
  TorusGeometry,
} from 'three';

import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/* ── Materials ────────────────────────────────────────────── */

function physical(options) {
  const material = new MeshPhysicalMaterial({ transparent: true, ...options });
  // Remembered so the scroll fade can scale every material from its own
  // resting opacity rather than flattening glass and solid to the same value.
  material.userData.baseOpacity = options.opacity ?? 1;
  return material;
}

export function createMaterials() {
  return {
    graphite: physical({ color: 0x2a2f34, metalness: 0.55, roughness: 0.34,
                         clearcoat: 0.7, clearcoatRoughness: 0.22,
                         envMapIntensity: 1.35 }),
    aluminium: physical({ color: 0xc6ccd2, metalness: 1.0, roughness: 0.26,
                          envMapIntensity: 1.5 }),
    chrome: physical({ color: 0xe9eef2, metalness: 1.0, roughness: 0.06,
                       envMapIntensity: 1.7 }),
    ceramic: physical({ color: 0xf5f7f8, metalness: 0.05, roughness: 0.28,
                        clearcoat: 0.95, clearcoatRoughness: 0.08,
                        envMapIntensity: 1.2 }),
    shell: physical({ color: 0xe7ebee, metalness: 0.1, roughness: 0.40,
                      clearcoat: 0.7 }),
    glass: physical({ color: 0xa8c4d0, metalness: 0.0, roughness: 0.04,
                      clearcoat: 1.0, opacity: 0.30, envMapIntensity: 1.6 }),
    water: physical({ color: 0x2ec2e6, metalness: 0.0, roughness: 0.12,
                      clearcoat: 1.0, opacity: 0.72 }),
    media: physical({ color: 0x76cfbe, metalness: 0.0, roughness: 0.68,
                      opacity: 0.95 }),
    accent: physical({ color: 0x14a7dd, metalness: 0.2, roughness: 0.30,
                       emissive: 0x0d7fb0, emissiveIntensity: 0.7 }),
    solar: physical({ color: 0x0a1524, metalness: 0.82, roughness: 0.24,
                      clearcoat: 1.0, clearcoatRoughness: 0.06 }),
    seal: physical({ color: 0x1b1f22, metalness: 0.0, roughness: 0.85 }),
  };
}

/* ── Canvas textures ──────────────────────────────────────── */

/** Cell grid for the photovoltaic lid. */
function solarTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0a1524';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(150, 190, 230, 0.30)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i += 1) {
    const p = (i / 6) * 256;
    ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(256, p); ctx.stroke();
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The unit's front readout. */
function displayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#05090c';
  ctx.fillRect(0, 0, 512, 192);

  ctx.fillStyle = '#5eead4';
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillText('RECYCLÉ', 34, 52);

  ctx.fillStyle = '#e8fbff';
  ctx.font = '600 76px system-ui, sans-serif';
  ctx.fillText('142 L', 34, 128);

  // Level bar.
  ctx.fillStyle = 'rgba(94, 234, 212, 0.22)';
  ctx.fillRect(34, 152, 444, 8);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(34, 152, 316, 8);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Soft contact shadow, so each product sits on a surface rather than floating. */
function shadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');

  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0.00, 'rgba(10, 20, 28, 0.55)');
  gradient.addColorStop(0.45, 'rgba(10, 20, 28, 0.22)');
  gradient.addColorStop(1.00, 'rgba(10, 20, 28, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function addContactShadow(group, { radius, y }) {
  const material = new MeshBasicMaterial({
    map: shadowTexture(),
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  material.userData.baseOpacity = 1;

  const mesh = new Mesh(new CircleGeometry(radius, 48), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.renderOrder = -1;
  group.add(mesh);
}

/** Six-sided cylinder: a hex nut, the shape every plumbing fitting uses. */
function hexNut(radius, height, material) {
  return new Mesh(new CylinderGeometry(radius, radius, height, 6), material);
}

/** Low radial-segment cylinder: the facets read as a knurled grip. */
function knurled(radius, height, material, segments = 24) {
  const geometry = new CylinderGeometry(radius, radius, height, segments);
  return new Mesh(geometry, material);
}

function put(mesh, x, y, z) {
  mesh.position.set(x, y, z);
  return mesh;
}

/* ── Hydreau: the wastewater engine ───────────────────────── */

export function createHydreau(m) {
  const group = new Group();

  const body = new Mesh(new RoundedBoxGeometry(1.55, 2.30, 1.10, 6, 0.10), m.graphite);
  group.add(put(body, 0, 0, 0));

  // Photovoltaic lid, recessed into an aluminium bezel that overhangs the
  // body — the panel reads as part of the product, not a slab set on top.
  const bezel = new Mesh(new RoundedBoxGeometry(1.60, 0.11, 1.15, 4, 0.03), m.aluminium);
  group.add(put(bezel, 0, 1.13, 0));

  const lid = new Mesh(new RoundedBoxGeometry(1.36, 0.05, 0.92, 4, 0.015), m.solar);
  lid.material = m.solar.clone();
  lid.material.map = solarTexture();
  lid.material.userData.baseOpacity = 1;
  group.add(put(lid, 0, 1.155, 0));

  // Recessed inspection window with the treated column behind it.
  const well = new Mesh(new RoundedBoxGeometry(1.02, 1.16, 0.06, 4, 0.04), m.seal);
  group.add(put(well, 0, 0.30, 0.53));

  const column = new Mesh(new CylinderGeometry(0.27, 0.27, 1.00, 40), m.water);
  group.add(put(column, 0, 0.28, 0.50));

  const windowPane = new Mesh(new RoundedBoxGeometry(0.94, 1.08, 0.05, 4, 0.03), m.glass);
  group.add(put(windowPane, 0, 0.30, 0.57));

  // Waist band splits the body so it does not read as one slab.
  const band = new Mesh(new RoundedBoxGeometry(1.58, 0.09, 1.13, 3, 0.03), m.aluminium);
  group.add(put(band, 0, -0.52, 0));

  // Readout.
  const display = new Mesh(new BoxGeometry(0.72, 0.27, 0.02),
    new MeshBasicMaterial({ map: displayTexture(), transparent: true }));
  display.material.userData.baseOpacity = 1;
  group.add(put(display, 0, -0.84, 0.56));

  // Inlet and outlet.
  for (const [x, z] of [[-0.42, -0.60], [0.42, -0.60]]) {
    const pipe = new Mesh(new CylinderGeometry(0.10, 0.10, 0.34, 20), m.chrome);
    pipe.rotation.x = Math.PI / 2;
    group.add(put(pipe, x, -0.30, z));

    const flange = knurled(0.14, 0.08, m.aluminium, 20);
    flange.rotation.x = Math.PI / 2;
    group.add(put(flange, x, -0.30, z - 0.14));
  }

  // Plinth.
  const plinth = new Mesh(new RoundedBoxGeometry(1.40, 0.10, 0.98, 3, 0.03), m.aluminium);
  group.add(put(plinth, 0, -1.19, 0));

  const status = new Mesh(new TorusGeometry(0.09, 0.018, 12, 32), m.accent);
  group.add(put(status, 0.52, 0.98, 0.56));

  addContactShadow(group, { radius: 1.45, y: -1.26 });
  return group;
}

/* ── Tap purifier ─────────────────────────────────────────── */

export function createTapPurifier(m) {
  const group = new Group();

  // Collar that clamps onto the spout.
  const collar = knurled(0.34, 0.24, m.chrome, 28);
  group.add(put(collar, 0, 0.86, 0));

  const collarSeal = new Mesh(new CylinderGeometry(0.30, 0.30, 0.06, 28), m.seal);
  group.add(put(collarSeal, 0, 0.72, 0));

  // Tapered ceramic-white body.
  const body = new Mesh(new CylinderGeometry(0.36, 0.31, 0.92, 48), m.ceramic);
  group.add(put(body, 0, 0.22, 0));

  const waist = new Mesh(new CylinderGeometry(0.365, 0.365, 0.05, 48), m.aluminium);
  group.add(put(waist, 0, 0.46, 0));

  // Cartridge window: a slim band of glass over the filter media.
  const windowBand = new Mesh(new CylinderGeometry(0.325, 0.325, 0.26, 48), m.glass);
  group.add(put(windowBand, 0, -0.02, 0));

  const cartridge = new Mesh(new CylinderGeometry(0.302, 0.302, 0.26, 40), m.media);
  group.add(put(cartridge, 0, -0.02, 0));

  // Status ring and outlet.
  const ring = new Mesh(new TorusGeometry(0.30, 0.020, 12, 44), m.accent);
  ring.rotation.x = Math.PI / 2;
  group.add(put(ring, 0, -0.27, 0));

  const nozzle = new Mesh(new CylinderGeometry(0.30, 0.23, 0.18, 40), m.chrome);
  group.add(put(nozzle, 0, -0.38, 0));

  const aerator = knurled(0.20, 0.07, m.aluminium, 24);
  group.add(put(aerator, 0, -0.50, 0));

  // The stream is what makes it read as a tap fitting rather than a canister.
  const stream = new Mesh(new CylinderGeometry(0.055, 0.075, 0.62, 20), m.water);
  group.add(put(stream, 0, -0.85, 0));

  // No contact shadow: this hangs off a spout, it does not stand on anything.
  return group;
}

/* ── Shower filter ────────────────────────────────────────── */

export function createShowerFilter(m) {
  const group = new Group();

  // Hose fitting.
  const topNut = hexNut(0.32, 0.20, m.chrome);
  group.add(put(topNut, 0, 0.66, 0));

  const topBody = new Mesh(new CylinderGeometry(0.28, 0.28, 0.26, 44), m.graphite);
  group.add(put(topBody, 0, 0.45, 0));

  const topTrim = new Mesh(new CylinderGeometry(0.295, 0.295, 0.04, 44), m.aluminium);
  group.add(put(topTrim, 0, 0.31, 0));

  // Media window: the widest element, and the one that carries the colour.
  const media = new Mesh(new CylinderGeometry(0.235, 0.235, 0.54, 40), m.media);
  group.add(put(media, 0, 0.02, 0));

  const windowBand = new Mesh(new CylinderGeometry(0.30, 0.30, 0.56, 48), m.glass);
  group.add(put(windowBand, 0, 0.02, 0));

  // Two ribs across the window so it reads as a cage, not a bare tube.
  for (const y of [0.02]) {
    const rib = new Mesh(new TorusGeometry(0.301, 0.014, 10, 40), m.aluminium);
    rib.rotation.x = Math.PI / 2;
    group.add(put(rib, 0, y, 0));
  }

  const bottomTrim = new Mesh(new CylinderGeometry(0.295, 0.295, 0.04, 44), m.aluminium);
  group.add(put(bottomTrim, 0, -0.27, 0));

  const bottomBody = new Mesh(new CylinderGeometry(0.28, 0.28, 0.26, 44), m.graphite);
  group.add(put(bottomBody, 0, -0.43, 0));

  const indicator = new Mesh(new TorusGeometry(0.285, 0.016, 12, 44), m.accent);
  indicator.rotation.x = Math.PI / 2;
  group.add(put(indicator, 0, -0.43, 0));

  // Shower-head fitting.
  const bottomNut = hexNut(0.32, 0.20, m.chrome);
  group.add(put(bottomNut, 0, -0.66, 0));

  // No contact shadow: this sits inline on a hose.
  return group;
}
