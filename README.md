# Dracoss — website

A redesign of [dracoss.tn](https://www.dracoss.tn/): a single-page site for Dracoss,
the Tunis-based water recycling and filtration company.

English throughout. Apple-like art direction — very large display type, tight
tracking, generous whitespace, translucent chrome, restrained motion — with a
Three.js scroll animation that runs on both mobile and desktop.

## Run it

```bash
npm install
npm run dev      # dev server
npm run build    # production build into dist/
npm run preview  # serve the production build
```

Static output. `dist/` can be dropped on any static host — Netlify, Vercel,
Cloudflare Pages, S3, nginx.

## Structure

```
index.html            markup and copy
src/css/main.css      design tokens and layout
src/js/main.js        nav, mobile menu, scroll reveals, counters
src/js/scene.js       the Three.js stage
src/js/shaders.js     GLSL for the orb and the droplet field
public/favicon.svg
```

## The scroll animation

One fixed WebGL canvas sits behind the page. Sections come in two kinds:

- `.pane` — opaque, so it covers the canvas as it scrolls over.
- `.stage` — transparent, so the canvas shows through.

The subject is a water orb: an icosphere displaced along its normals by two
octaves of 3D simplex noise, with normals recomputed from neighbouring samples
so lighting tracks the displaced surface rather than the underlying sphere. A
field of droplets orbits it, fading out with distance so it reads as a halo.

Choreography is **anchored to the DOM, not to a scroll percentage.** Every
`[data-anchor]` element names a preset and a position:

```html
<div class="stage__anchor" data-anchor data-preset="turbulence"></div>
```

Each frame the scene finds the two anchors nearest the centre of the viewport
and blends between them, weighted by how centred each one is. That is what keeps
the animation aligned on a phone and on a 27" display without breakpoint-specific
keyframes — the layout moves, and the animation follows it.

The presets carry the story: `hero` (clear), `turbulence` (agitated, clouded —
wastewater arriving), `network` (tight and dense — the connected fleet), `reuse`
(settled and bright — the loop closed). Each names a radius, noise amplitude and
frequency, speed, spin, three colours and a droplet spread.

To add a stage, add a transparent section and drop an anchor into the column
where the orb should sit. No JavaScript changes needed.

### Performance and fallbacks

- Device pixel ratio capped at 2 (1.75 on small screens).
- Sphere subdivision drops from 5 to 4 and the droplet count from 760 to 320
  below 820px. Subdivision is the knob that decides whether a phone holds 60fps —
  each vertex runs six noise samples.
- Damping is frame-rate independent, so a 120Hz display does not chase four
  times faster than a 30Hz one.
- Rendering pauses when the tab is hidden.
- `prefers-reduced-motion`, no WebGL, or a lost context all fall back to a
  static CSS gradient. Scroll reveals become instant.

Light and dark themes both ship, driven by `prefers-color-scheme`.

## Before launch

- **Contact address.** `index.html` uses `mailto:contact@dracoss.tn` as a
  placeholder — swap it for the real inbox, or wire up a form.
- **Product imagery.** The two filtration cards use CSS gradients where product
  photography should go (`.card__art--tap`, `.card__art--shower`).
- **Open Graph image.** `og:title` and `og:description` are set; add an
  `og:image` once artwork exists.
- **Figures.** The numbers on the page (500 purifiers in Kairouan, 2,000+
  people, 6 L/min, 85% lower CO₂ per cartridge) come from Dracoss's own
  published materials. Confirm them before they go live.

## Content sources

Copy was written from publicly available material about Dracoss — the Kairouan
deployment with Sanofi, JCI Hajeb Laayoun and Enda inter-arabe; the Hydreau
wastewater engine; the tap and shower filtration cartridges; and the 2023 and
2024 recognitions. The live site was not reachable from the build environment,
so **every claim should be checked against what the team wants to say.**
