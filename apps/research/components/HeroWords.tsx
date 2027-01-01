'use client';

import { useEffect, useRef } from 'react';

// The field of Arabic intake words behind an article's title: rows of words that turn over in
// place, crossfading through the site's teal. Ported from Die Kartei's HeroGlitch (the German
// tutor article), with Arabic words laid out right to left. A word is only replaced by one that
// fits its slot, so nothing shifts under the title. It starts after the page has painted (the
// title is plain HTML, so it never waits on this), starts moving once the page is idle, idles
// off screen, paints one still frame under prefers-reduced-motion and repaints when the theme
// flips. Each frame repaints only the words that are changing.

// Words a patient might write on an intake form: complaints, body parts, people, care.
const WORDS = (
  'ألم صداع سكري ضغط حرارة سعال كحة دواء طفل حامل قلب دم بطن ظهر نفس دوخة إسهال استفراغ ' +
  'حساسية ربو صدر عين أذن جلد أسنان معدة كلى طبيب دكتور عيادة وجع التهاب حبوب مستشفى ' +
  'ولادة رضيع نوم قلق تعب سخونة مفاصل كسر جرح علاج تحليل أشعة حمى ضيق رجل يد راس ' +
  'إبرة مرهم ممرضة صيدلية فحص'
).split(' ');

// Mostly a quiet teal so the field reads as texture, with brighter teal above it. Light mode
// adds a pale orange about one word in eleven; in dark mode the site's orange reads as red,
// which looks like an alarm on a medical page, so dark stays teal.
const PALETTE = {
  light: [
    '#d5f2ee', '#d5f2ee', '#d5f2ee', '#abe4dd', '#abe4dd', '#abe4dd',
    '#79cfc7', '#79cfc7', '#4db4ad', '#359d98', '#ffc8a8',
  ],
  dark: [
    '#1e4342', '#1e4342', '#1e4342', '#204f4f', '#204f4f', '#204f4f',
    '#236261', '#277a78', '#277a78', '#359d98', '#4db4ad',
  ],
};

const SIZE = 15; // px
const LINE = 26; // row height, px
const GLITCH_MS = 110; // how often a batch of words turns over
const CHURN = 0.03; // share of the field that turns over each time
const FADE = 0.07; // colour crossfade step per frame
const BIN = 6; // words whose widths fall in the same 6 px bin can swap

type Rgb = { r: number; g: number; b: number };
type Slot = { x: number; y: number; bin: number; word: string; from: Rgb; to: Rgb; p: number; color: string };

const rgb = (hex: string): Rgb => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
});
const css = (c: Rgb) => `rgb(${c.r},${c.g},${c.b})`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({
  r: Math.round(a.r + (b.r - a.r) * t),
  g: Math.round(a.g + (b.g - a.g) * t),
  b: Math.round(a.b + (b.b - a.b) * t),
});
const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export function HeroWords() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const hero = canvas?.parentElement;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !hero || !ctx) return;

    const root = document.documentElement;
    // next/font's generated family for Noto Sans Arabic, then the system's Arabic fonts.
    const family = `${getComputedStyle(root).getPropertyValue('--font-noto-sans-arabic').trim() || 'system-ui'}, "Geeza Pro", "Noto Sans Arabic", sans-serif`;
    const font = `500 ${SIZE}px ${family}`;

    let colours: Rgb[] = [];
    let slots: Slot[] = [];
    let byBin: Record<number, string[]> = {};
    let width: Record<string, number> = {};
    let size = { w: 0, h: 0 };
    let raf = 0;
    let last = 0;
    let visible = false;
    let cancelled = false;
    let idle = false; // the motion waits until the page has loaded and gone quiet
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    const setColours = () => {
      colours = (root.classList.contains('dark') ? PALETTE.dark : PALETTE.light).map(rgb);
    };

    // Widths depend on the font, so they're measured once it has loaded.
    const measureWords = () => {
      ctx.font = font;
      width = {};
      byBin = {};
      for (const w of WORDS) {
        width[w] = ctx.measureText(w).width;
        const bin = Math.ceil(width[w] / BIN);
        (byBin[bin] ||= []).push(w);
      }
    };

    // Rows fill from the right edge leftwards, like the script, each starting part-way into
    // a word so the right edge stays ragged. A slot keeps its bin's full width, so any word
    // from that bin fits it.
    const build = () => {
      slots = [];
      const gap = SIZE * 0.6;
      const rows = Math.ceil(size.h / LINE) + 1;
      for (let r = 0; r < rows; r++) {
        let x = size.w + Math.random() * SIZE * 3;
        while (x > 0) {
          const word = pick(WORDS);
          const bin = Math.ceil(width[word] / BIN);
          const c = pick(colours);
          slots.push({ x, y: r * LINE + 4, bin, word, from: c, to: c, p: 1, color: css(c) });
          x -= bin * BIN + gap + Math.random() * gap;
        }
      }
    };

    const setText = () => {
      ctx.font = font;
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
    };

    const draw = () => {
      ctx.clearRect(0, 0, size.w, size.h);
      setText();
      for (const s of slots) {
        ctx.fillStyle = s.color;
        ctx.fillText(s.word, s.x, s.y);
      }
    };

    // One slot only: its box is its bin's width, and the gap to the next word is wider than
    // the 2 px margin, so clearing it never touches a neighbour.
    const drawSlot = (s: Slot) => {
      const w = s.bin * BIN;
      ctx.clearRect(s.x - w - 2, s.y - 3, w + 4, LINE);
      ctx.fillStyle = s.color;
      ctx.fillText(s.word, s.x, s.y);
    };

    const resize = () => {
      const rect = hero.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (!w || !h || (w === size.w && h === size.h)) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      size = { w, h };
      build();
      draw();
    };

    const turnOver = () => {
      const n = Math.max(1, Math.round(slots.length * CHURN));
      for (let i = 0; i < n; i++) {
        const s = slots[Math.floor(Math.random() * slots.length)];
        if (!s) continue;
        s.word = pick(byBin[s.bin] || [s.word]);
        s.from = mix(s.from, s.to, s.p); // crossfade out of whatever it shows now
        s.to = pick(colours);
        s.p = 0;
      }
    };

    const frame = (now: number) => {
      if (now - last >= GLITCH_MS) {
        turnOver();
        last = now;
      }
      // Repaint only the words that are changing, not the whole field.
      for (const s of slots) {
        if (s.p >= 1) continue;
        s.p = Math.min(1, s.p + FADE);
        s.color = css(mix(s.from, s.to, s.p));
        drawSlot(s);
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (raf || reduced.matches || !visible || !idle) return;
      last = 0;
      setText();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    // Theme flips (ThemeToggle) recolour every word in place.
    const themeWatch = new MutationObserver(() => {
      setColours();
      for (const s of slots) {
        const c = pick(colours);
        s.from = s.to = c;
        s.p = 1;
        s.color = css(c);
      }
      draw();
    });

    let pending: ReturnType<typeof setTimeout> | undefined;
    const sizeWatch = new ResizeObserver(() => {
      clearTimeout(pending);
      pending = setTimeout(resize, 120);
    });
    const viewWatch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });
    const onMotion = () => (reduced.matches ? stop() : start());

    setColours();
    document.fonts
      .load(font, 'ألم')
      .catch(() => undefined)
      .then(() => {
        if (cancelled) return;
        measureWords();
        resize();
        canvas.dataset.ready = '';
        themeWatch.observe(root, { attributes: true, attributeFilter: ['class'] });
        sizeWatch.observe(hero);
        viewWatch.observe(hero);
        reduced.addEventListener('change', onMotion);
      });

    // Start moving only after the load event and an idle moment, so the first paint and the
    // page's own scripts never compete with it.
    let idleId: number | undefined;
    const goIdle = () => {
      const ready = () => {
        idle = true;
        start();
      };
      // Safari has no requestIdleCallback: a short timer instead.
      if (typeof window.requestIdleCallback === 'function') idleId = window.requestIdleCallback(ready, { timeout: 3000 });
      else idleId = setTimeout(ready, 1500) as unknown as number;
    };
    if (document.readyState === 'complete') goIdle();
    else window.addEventListener('load', goIdle, { once: true });

    return () => {
      cancelled = true;
      stop();
      window.removeEventListener('load', goIdle);
      if (idleId !== undefined) {
        if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
        clearTimeout(idleId);
      }
      clearTimeout(pending);
      themeWatch.disconnect();
      sizeWatch.disconnect();
      viewWatch.disconnect();
      reduced.removeEventListener('change', onMotion);
    };
  }, []);

  return <canvas ref={canvasRef} className="hero-words" aria-hidden="true" />;
}
