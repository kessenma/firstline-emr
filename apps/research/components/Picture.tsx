// How the images are made, and the size budget: art/README.md.
// One still image from public/images/: AVIF with a WebP fallback at 800 and 1600 px wide.
// The files come from the Blender scripts in art/ (art/encode.mjs writes them).

/** Widths art/encode.mjs writes for every image. */
const WIDTHS = [800, 1600] as const;

export interface PictureProps {
  /** File stem in public/images/, e.g. "hero-clay" for hero-clay-800.avif and friends. */
  name: string;
  /** Empty for a decorative image; otherwise say what it shows, plainly. */
  alt: string;
  /** Intrinsic size of the 1600 px render: sets the aspect ratio so nothing shifts on load. */
  width?: number;
  height?: number;
  /** The first image on the page: load it at once, with high priority. Others load lazily. */
  priority?: boolean;
  /** Rendered width; the article column is at most 720 px wide. */
  sizes?: string;
  className?: string;
}

export function Picture({
  name,
  alt,
  width = 1600,
  height = 800,
  priority = false,
  sizes = '(min-width: 768px) 720px, 100vw',
  className,
}: PictureProps) {
  const set = (ext: string) => WIDTHS.map((w) => `/images/${name}-${w}.${ext} ${w}w`).join(', ');
  return (
    <picture>
      <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
      <source type="image/webp" srcSet={set('webp')} sizes={sizes} />
      <img
        src={`/images/${name}-800.webp`}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
        className={`block h-auto w-full ${className ?? ''}`}
      />
    </picture>
  );
}

/** An image in an article, with an optional plain caption: <Figure name="…" alt="…" caption="…" /> */
export function Figure({ caption, ...props }: PictureProps & { caption?: string }) {
  return (
    <figure className="figure">
      <Picture {...props} />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}
