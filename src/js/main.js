/** Page behaviour: nav chrome, mobile menu, scroll reveals, counters, scene. */

import { createProductScene } from './scene.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ── Sticky nav ───────────────────────────────────────────── */

function initNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;

  const update = () => nav.classList.toggle('is-stuck', window.scrollY > 8);
  update();
  window.addEventListener('scroll', update, { passive: true });
}

/* ── Mobile menu ──────────────────────────────────────────── */

function initMenu() {
  const toggle = document.getElementById('navToggle');
  const menu = document.getElementById('navMenu');
  if (!toggle || !menu) return;

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.classList.toggle('menu-open', open);

    if (open) {
      menu.hidden = false;
      // Let the browser paint the un-hidden element before transitioning it in.
      requestAnimationFrame(() => menu.classList.add('is-open'));
      return;
    }

    menu.classList.remove('is-open');
    const done = () => { menu.hidden = true; };
    if (reduceMotion) done();
    else menu.addEventListener('transitionend', done, { once: true });
  };

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  // A resize past the breakpoint would otherwise leave the body scroll-locked.
  window.matchMedia('(min-width: 901px)').addEventListener('change', (event) => {
    if (event.matches) setOpen(false);
  });
}

/* ── Scroll reveals ───────────────────────────────────────── */

function initReveals() {
  const items = document.querySelectorAll('.reveal');
  if (!items.length) return;

  if (reduceMotion || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-in'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    }
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.1 });

  // Elements already in view at load are revealed on the next frame rather
  // than observed: the observer's negative bottom margin would otherwise
  // leave anything near the fold invisible until the user scrolled.
  const fold = window.innerHeight;
  const pending = [];

  items.forEach((el) => {
    if (el.getBoundingClientRect().top < fold) pending.push(el);
    else observer.observe(el);
  });

  requestAnimationFrame(() => pending.forEach((el) => el.classList.add('is-in')));
}

/* ── Counters ─────────────────────────────────────────────── */

function formatCount(value, suffix) {
  // fr-FR groups thousands with a narrow no-break space, matching the
  // typography of the static markup.
  return value.toLocaleString('fr-FR') + suffix;
}

function initCounters() {
  const counters = document.querySelectorAll('[data-count]');
  if (!counters.length) return;
  if (reduceMotion || !('IntersectionObserver' in window)) return;

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      observer.unobserve(entry.target);

      const el = entry.target;
      const to = Number(el.dataset.count);
      const suffix = el.dataset.suffix ?? '';
      if (!Number.isFinite(to)) continue;

      const duration = 1100;
      const start = performance.now();

      const tick = (now) => {
        const t = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = formatCount(Math.round(to * eased), suffix);
        if (t < 1) requestAnimationFrame(tick);
      };

      el.textContent = formatCount(0, suffix);
      requestAnimationFrame(tick);
    }
  }, { threshold: 0.6 });

  counters.forEach((el) => observer.observe(el));
}

/* ── Boot ─────────────────────────────────────────────────── */

function init() {
  initNav();
  initMenu();
  initReveals();
  initCounters();

  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  const canvas = document.getElementById('scene');
  const fallback = document.querySelector('.webgl__fallback');
  if (canvas) createProductScene({ canvas, fallback });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
