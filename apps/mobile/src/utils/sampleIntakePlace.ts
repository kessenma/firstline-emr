// apps/mobile/src/utils/sampleIntakePlace.ts
//
// Where the patient dashboard draws the demo's "Send sample Arabic intake" strip
// (components/demo/SampleIntakeStrip.tsx). On a phone it is the card list's header, so it scrolls
// away with the cards; but with no patients at all the dashboard shows its empty state instead
// of the list, and a list header would never be drawn. A telehealth demo visitor starts exactly
// there (the surgical seed patients are left out of their lists), so the strip then sits above
// the empty state, as on the web and on a tablet.

export type SampleIntakePlace = 'aboveContent' | 'listHeader';

export function sampleIntakePlace(options: { isTablet: boolean; showsEmptyState: boolean }): SampleIntakePlace {
  return options.isTablet || options.showsEmptyState ? 'aboveContent' : 'listHeader';
}
