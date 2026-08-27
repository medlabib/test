/**
 * GLSL for the scroll-driven water orb.
 *
 * The orb is an icosphere displaced along its normals by two octaves of
 * 3D simplex noise. Normals are recomputed per-fragment-input by sampling
 * the displacement at two tangent offsets, so lighting tracks the surface
 * rather than the undisplaced sphere.
 */

/* Ashima / Stefan Gustavson 3D simplex noise (public domain). */
const SIMPLEX = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
             i.z + vec4(0.0, i1.z, i2.z, 1.0))
           + i.y + vec4(0.0, i1.y, i2.y, 1.0))
           + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

/* Linear -> sRGB. The orb uses a raw ShaderMaterial, so the renderer's
   output colour space is set to linear and the encode happens here. */
const ENCODE = /* glsl */ `
vec3 toSRGB(vec3 c) {
  return mix(c * 12.92,
             1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055,
             step(vec3(0.0031308), c));
}
`;

export const orbVertex = /* glsl */ `
uniform float uTime;
uniform float uNoiseAmp;
uniform float uNoiseFreq;
uniform float uSpeed;

varying vec3 vNormal;
varying vec3 vViewPos;
varying float vDisp;

${SIMPLEX}

/* Displacement field sampled on the unit sphere. */
float field(vec3 p) {
  float t = uTime * uSpeed;
  float a = snoise(p * uNoiseFreq + vec3(0.0, t, 0.0));
  float b = snoise(p * uNoiseFreq * 2.13 + vec3(t * 0.72, 0.0, t * 0.31));
  return a * 0.76 + b * 0.24;
}

vec3 displace(vec3 p, vec3 n, out float d) {
  d = field(p);
  return p + n * d * uNoiseAmp;
}

/* Any vector orthogonal to v, without the pole degeneracy of a fixed up axis. */
vec3 ortho(vec3 v) {
  return abs(v.x) > abs(v.z) ? vec3(-v.y, v.x, 0.0) : vec3(0.0, -v.z, v.y);
}

void main() {
  vec3 n = normalize(normal);
  float d;
  vec3 pos = displace(position, n, d);
  vDisp = d;

  /* Recompute the normal from two neighbouring samples. */
  const float eps = 0.035;
  vec3 t = normalize(ortho(n));
  vec3 b = normalize(cross(n, t));

  float dt, db;
  vec3 pT = position + t * eps;
  vec3 pB = position + b * eps;
  vec3 sT = displace(pT, normalize(pT), dt);
  vec3 sB = displace(pB, normalize(pB), db);

  vec3 newNormal = normalize(cross(sT - pos, sB - pos));
  if (dot(newNormal, n) < 0.0) newNormal = -newNormal;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  vNormal  = normalize(normalMatrix * newNormal);
  vViewPos = mvPosition.xyz;

  gl_Position = projectionMatrix * mvPosition;
}
`;

export const orbFragment = /* glsl */ `
precision highp float;

uniform vec3  uColorA;
uniform vec3  uColorB;
uniform vec3  uColorRim;
uniform float uOpacity;

varying vec3 vNormal;
varying vec3 vViewPos;
varying float vDisp;

${ENCODE}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(-vViewPos);
  vec3 L = normalize(vec3(0.55, 0.85, 0.75));

  /* Depth of the displacement reads as thickness in the liquid. Biased
     toward the bright tone so the body stays luminous rather than grey. */
  vec3 base = mix(uColorA, uColorB, clamp(vDisp * 0.40 + 0.62, 0.0, 1.0));

  /* Wrapped diffuse: a soft terminator, so the unlit side still carries
     colour the way a translucent volume does. */
  float diff = max(dot(N, L), 0.0);
  float wrapped = dot(N, L) * 0.5 + 0.5;
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.4);

  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), 56.0);

  /* Cheap procedural environment so the surface reads as wet, not matte. */
  vec3 R = reflect(-V, N);
  vec3 env = mix(uColorB * 0.55, vec3(1.0), pow(clamp(R.y * 0.5 + 0.5, 0.0, 1.0), 2.0));

  vec3 col = base * (0.52 + 0.70 * wrapped);
  col += uColorB * pow(1.0 - diff, 3.0) * 0.16;   /* faked back-scatter */
  col = mix(col, env, 0.20);
  col += uColorRim * fres * 1.15;
  col += vec3(1.0) * spec * 0.60;

  gl_FragColor = vec4(toSRGB(col), uOpacity);
}
`;

export const dropVertex = /* glsl */ `
attribute float aScale;
attribute float aSeed;

uniform float uTime;
uniform float uSpread;
uniform float uSize;
uniform float uPixelRatio;

varying float vAlpha;

void main() {
  vec3 p = position * uSpread;

  /* Slow, seeded drift so no two droplets move together. */
  float t = uTime * 0.22 + aSeed * 6.2831;
  p.x += sin(t * 0.9) * 0.12;
  p.y += cos(t * 0.7) * 0.14;
  p.z += sin(t * 1.1) * 0.10;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float dist = max(-mvPosition.z, 0.001);
  gl_PointSize = uSize * aScale * uPixelRatio * (10.0 / dist);

  /* Two falloffs: distance from the orb, so the cloud reads as a halo
     rather than as scattered dust, and distance from camera for depth. */
  float halo = 1.0 - smoothstep(1.25, 2.35, length(position));
  vAlpha = smoothstep(22.0, 5.0, dist) * (0.35 + 0.65 * aScale) * halo;
}
`;

export const dropFragment = /* glsl */ `
precision mediump float;

uniform vec3  uColor;
uniform float uOpacity;

varying float vAlpha;

${ENCODE}

void main() {
  /* Round, soft-edged point. */
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;

  float mask = smoothstep(0.5, 0.06, d);
  gl_FragColor = vec4(toSRGB(uColor), mask * vAlpha * uOpacity);
}
`;
