import type { CSSProperties, ReactNode } from 'react';
import { FigureMotion } from '@/components/FigureMotion';
import { Picture } from '@/components/Picture';

// The MedGemma article's figures (art/article-scenes.py renders them; art/README.md has the
// rest). Each sits on a rounded plate in the theme's --plate colour, so the clay reads on the
// white page and the dark one. Each has a plain caption that says what it shows.
//
// Some figures stack transparent layers rendered with the same camera, for the small CSS
// animations in styles/globals.css ("Figure motion"). The numbers below are where the moving
// parts sit in the frame (0-1 from the top left), copied from art/.renders/<scene>.json.

const SIZES_SANDWICH = '(min-width: 900px) 360px, (min-width: 768px) 720px, 100vw';
const SIZES_FLOAT = '(min-width: 640px) 240px, 340px';
const SIZES_COLUMN = '(min-width: 768px) 720px, 100vw';

// 1600 px renders: 3:2, 1:1 and 4:3.
const H32 = 1067;
const H11 = 1600;
const H43 = 1200;

const POS = {
  intake: { gap1: 0.3517, gap2: 0.6587 }, // between the bubble, the half-way shape and the card
  routing: { tray0: [0.4994, 0.575], tray2: [0.8391, 0.5735] },
  lookFirst: { card: [0.6102, 0.4569] },
  twoModels: { pitch: 0.105 }, // average row spacing of the patient list
};

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

function Layer({ name, height }: { name: string; height: number }) {
  return (
    <div className="fig-layer" aria-hidden>
      <Picture name={name} alt="" width={1600} height={height} sizes={SIZES_COLUMN} />
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <figcaption>{children}</figcaption>;
}

/** The patient's answers become one form (three stages, revealed left to right). */
function IntakeFigure({ caption }: { caption: string }) {
  const { gap1, gap2 } = POS.intake;
  const covers = [
    [0, gap1],
    [gap1, gap2],
    [gap2, 1],
  ];
  return (
    <figure className="fig" data-motion="intake">
      <div className="fig-stage">
        <Picture
          name="intake"
          alt="Illustration: a chat bubble, a half-way shape and a tidy form card, left to right."
          width={1600}
          height={H32}
          sizes={SIZES_SANDWICH}
        />
        {covers.map(([a, b], i) => (
          <span
            key={i}
            className="fig-cover"
            aria-hidden
            style={{ left: pct(a), width: pct(b - a + 0.01), '--i': i } as CSSProperties}
          />
        ))}
      </div>
      <Caption>{caption}</Caption>
    </figure>
  );
}

/** The form passes the AI glass; the trays light in order and the middle one stays lit. */
function RoutingFigure({ caption }: { caption: string }) {
  const { tray0, tray2 } = POS.routing;
  return (
    <figure className="fig" data-motion="routing">
      <div className="fig-stage">
        <Picture
          name="routing"
          alt="Illustration: a form passes a magnifying glass with a circuit in its lens. Of three trays, for the spine, the brain and an anaesthesia mask, the middle one is lit."
          width={1600}
          height={H32}
          sizes={SIZES_SANDWICH}
        />
        <Layer name="routing-unlit" height={H32} />
        {[tray0, tray2].map(([x, y], i) => (
          <span
            key={i}
            className="fig-glow"
            aria-hidden
            style={{ left: pct(x), top: pct(y), '--i': i } as CSSProperties}
          />
        ))}
      </div>
      <Caption>{caption}</Caption>
    </figure>
  );
}

/**
 * Image, paragraph, image: a row wider than the text column on a wide screen, stacked on a
 * narrow one. <Sandwich intake="caption" routing="caption">paragraph</Sandwich>
 */
export function Sandwich({
  intake,
  routing,
  children,
}: {
  intake: string;
  routing: string;
  children: ReactNode;
}) {
  return (
    <div className="sandwich">
      <IntakeFigure caption={intake} />
      <div className="sandwich-text">{children}</div>
      <RoutingFigure caption={routing} />
      <FigureMotion />
    </div>
  );
}

/** "Look at this first": the card the model flagged rises off the stack. Floats right. */
export function LookFirstFigure({ caption }: { caption: string }) {
  const [x, y] = POS.lookFirst.card;
  return (
    <figure
      className="fig fig-float"
      data-motion="look-first"
      style={{ '--ox': pct(x), '--oy': pct(y) } as CSSProperties}
    >
      <div className="fig-stage">
        <Picture
          name="look-first"
          alt="Illustration: a magnifying glass with a circuit in its lens, beside a form lifted off a stack of forms and marked with a small red flag."
          width={1600}
          height={H11}
          sizes={SIZES_FLOAT}
        />
        <Layer name="look-first-card" height={H11} />
      </div>
      <Caption>{caption}</Caption>
      <FigureMotion />
    </figure>
  );
}

/** The unsure mark: a dim tray and a question mark that bobs twice. Floats right. */
export function UnsureFigure({ caption }: { caption: string }) {
  return (
    <figure className="fig fig-float" data-motion="unsure">
      <div className="fig-stage">
        <Picture
          name="unsure"
          alt="Illustration: the magnifying glass over a dimly lit tray, with a soft question mark beside it."
          width={1600}
          height={H11}
          sizes={SIZES_FLOAT}
        />
        <Layer name="unsure-mark" height={H11} />
      </div>
      <Caption>{caption}</Caption>
      <FigureMotion />
    </figure>
  );
}

/** Two models: a teal and a coral glass glide down the same patient list and settle. */
export function TwoModelsFigure({ caption }: { caption: string }) {
  return (
    <figure
      className="fig"
      data-motion="two-models"
      style={{ '--pitch': pct(POS.twoModels.pitch) } as CSSProperties}
    >
      <div className="fig-stage">
        <Picture
          name="two-models"
          alt="Illustration: a teal and a coral magnifying glass, each with a circuit in its lens, over the same list of patients."
          width={1600}
          height={H43}
          sizes={SIZES_COLUMN}
        />
        <div className="fig-layer fig-glass-teal" aria-hidden>
          <Picture name="two-models-teal" alt="" width={1600} height={H43} sizes={SIZES_COLUMN} />
        </div>
        <div className="fig-layer fig-glass-coral" aria-hidden>
          <Picture name="two-models-coral" alt="" width={1600} height={H43} sizes={SIZES_COLUMN} />
        </div>
      </div>
      <Caption>{caption}</Caption>
      <FigureMotion />
    </figure>
  );
}
