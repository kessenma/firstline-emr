'use client';

/**
 * Full-screen viewer for <Shot> screenshots: zoom, pan, and step through every screenshot on the page.
 *
 * Mounted once in the docs layout. It listens for clicks on any element with `data-shot-src`
 * (rendered by <Shot>), collects all of them on the current page in reading order, and opens the
 * viewer at the one that was clicked. The underlying <a href> still works without JavaScript and
 * for middle-click / open-in-new-tab.
 *
 * Controls: scroll wheel, pinch, double-click/double-tap or the +/- buttons to zoom; drag to pan;
 * arrow keys or swipe to move between screenshots; Esc closes.
 */
import { useCallback, useEffect, useState } from 'react';
import Lightbox, { type SlideImage } from 'yet-another-react-lightbox';
import Captions from 'yet-another-react-lightbox/plugins/captions';
import Counter from 'yet-another-react-lightbox/plugins/counter';
import Zoom from 'yet-another-react-lightbox/plugins/zoom';
import 'yet-another-react-lightbox/styles.css';
import 'yet-another-react-lightbox/plugins/captions.css';
import 'yet-another-react-lightbox/plugins/counter.css';

function collectSlides(): { slides: SlideImage[]; nodes: HTMLElement[] } {
  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-shot-src]'));
  const slides = nodes.map((el) => ({
    src: el.dataset.shotSrc!,
    alt: el.dataset.shotAlt,
    width: Number(el.dataset.shotWidth) || undefined,
    height: Number(el.dataset.shotHeight) || undefined,
    description: el.dataset.shotCaption || el.dataset.shotAlt,
  }));
  return { slides, nodes };
}

export function ShotGallery() {
  const [slides, setSlides] = useState<SlideImage[]>([]);
  const [index, setIndex] = useState(-1);

  const onClick = useCallback((event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-shot-src]');
    if (!target) return;
    event.preventDefault();
    const { slides, nodes } = collectSlides();
    setSlides(slides);
    setIndex(Math.max(0, nodes.indexOf(target)));
  }, []);

  useEffect(() => {
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [onClick]);

  return (
    <Lightbox
      open={index >= 0}
      index={index}
      close={() => setIndex(-1)}
      on={{ view: ({ index }) => setIndex(index) }}
      slides={slides}
      plugins={[Zoom, Captions, Counter]}
      carousel={{ finite: true, padding: '16px' }}
      controller={{ closeOnBackdropClick: true }}
      zoom={{
        maxZoomPixelRatio: 3,
        scrollToZoom: true,
        doubleClickMaxStops: 2,
        wheelZoomDistanceFactor: 200,
        pinchZoomDistanceFactor: 200,
      }}
      captions={{ descriptionTextAlign: 'center', descriptionMaxLines: 3 }}
      styles={{ container: { backgroundColor: 'rgba(0, 0, 0, 0.92)' } }}
    />
  );
}
