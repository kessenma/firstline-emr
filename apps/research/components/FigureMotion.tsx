'use client';

import { useEffect } from 'react';

// Starts the article figures' small CSS animations (styles/globals.css, "Figure motion").
// Each figure with data-motion gets data-anim="wait" (its starting pose) once the page has
// loaded, then "play" the first time most of it is on screen. It plays once. Figures stay on
// their final still when the reader prefers reduced motion, when the figure is already on
// screen at load (so nothing jumps under the reader's eyes), or without JavaScript.
export function FigureMotion() {
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const figures = Array.from(
      document.querySelectorAll<HTMLElement>('[data-motion]:not([data-anim])'),
    ).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= window.innerHeight || r.bottom <= 0;
    });
    if (figures.length === 0) return;
    // Wait for the figure's images (lazy, so they may still be loading after a fast scroll),
    // at most a second and a half, so the animation doesn't play over an empty plate.
    const play = (el: HTMLElement) => {
      const images = Array.from(el.querySelectorAll('img')).map((img) =>
        img.complete ? Promise.resolve() : img.decode().catch(() => undefined),
      );
      const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
      void Promise.race([Promise.all(images), timeout]).then(() => {
        el.dataset.anim = 'play';
      });
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          io.unobserve(e.target);
          play(e.target as HTMLElement);
        }
      },
      { threshold: 0.6 },
    );
    for (const el of figures) {
      el.dataset.anim = 'wait';
      io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return null;
}
