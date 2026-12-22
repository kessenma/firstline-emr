// For tests of the data shape number (lib/dataShape.ts): what a request body can hold where
// the number goes, besides a number an app would send. All of them survive JSON.
export const NOT_A_DATA_SHAPE: unknown[] = [
  null,
  "",
  "1",
  "2",
  "two",
  0,
  -1,
  -2,
  1.5,
  2.5,
  1e308,
  Number.MAX_SAFE_INTEGER + 2,
  true,
  false,
  [],
  [2],
  {},
  { dataShape: 2 },
];
