/**
 * <UploadParticles>: a build leaving the Mac as a stream of dots, landing at Apple, then waiting.
 *
 *   <UploadParticles />
 *
 * Same visual language as the marketing site's role cards (teal dots on a quiet line). SVG with
 * SMIL animateMotion, so no client JS. With reduced motion the dots are hidden and the drawing
 * stays still.
 */
const PATH = "M 118 128 C 200 30, 380 20, 492 74";

const PARTICLES = [
  { begin: 0, r: 5 },
  { begin: 0.45, r: 3.5 },
  { begin: 0.9, r: 4.5 },
  { begin: 1.35, r: 3 },
  { begin: 1.8, r: 4 },
];

export function UploadParticles({ caption }: { caption?: string }) {
  return (
    <figure className="fl-up not-prose my-6 rounded-xl border bg-fd-card px-4 py-5">
      <style>{`@media (prefers-reduced-motion: reduce){.fl-up [data-p]{display:none}.fl-up animate{display:none}}`}</style>
      <svg
        viewBox="0 0 640 190"
        className="h-auto w-full text-fd-muted-foreground"
        role="img"
        aria-label="A build travels from your Mac to App Store Connect, where it's processed and then reviewed."
      >
        {/* The route */}
        <path d={PATH} fill="none" stroke="var(--color-fd-border)" strokeWidth="1.5" strokeDasharray="3 6" />

        {/* Your Mac: a Mac mini seen from the front */}
        <rect x="58" y="128" width="120" height="30" rx="9" fill="var(--color-fd-background)" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="160" cy="143" r="2" fill="var(--color-fd-primary)" />
        <line x1="74" y1="162" x2="162" y2="162" stroke="var(--color-fd-border)" strokeWidth="1.5" strokeLinecap="round" />
        <text x="118" y="182" textAnchor="middle" fontSize="12" fill="currentColor">Your Mac</text>

        {/* App Store Connect: a plain box, three dots while Apple processes the build */}
        <rect x="492" y="40" width="96" height="68" rx="12" fill="var(--color-fd-background)" stroke="currentColor" strokeWidth="1.5" />
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={524 + i * 16} cy="74" r="4" fill="currentColor" opacity="0.25">
            <animate
              attributeName="opacity"
              values="0.25;0.9;0.25"
              dur="1.5s"
              begin={`${i * 0.25}s`}
              repeatCount="indefinite"
            />
          </circle>
        ))}
        <text x="540" y="128" textAnchor="middle" fontSize="12" fill="currentColor">App Store Connect</text>
        <text x="540" y="145" textAnchor="middle" fontSize="11" fill="currentColor" opacity="0.7">
          processing, then review
        </text>

        {/* The build, as dots */}
        {PARTICLES.map((p, i) => (
          <circle key={i} data-p r={p.r} fill="var(--color-fd-primary)" opacity="0">
            <animateMotion dur="2.8s" begin={`${p.begin}s`} repeatCount="indefinite" path={PATH} keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.4 0 0.6 1" />
            <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.1;0.85;1" dur="2.8s" begin={`${p.begin}s`} repeatCount="indefinite" />
          </circle>
        ))}
      </svg>
      {caption && (
        <figcaption className="mt-2 text-center text-xs text-fd-muted-foreground">{caption}</figcaption>
      )}
    </figure>
  );
}
