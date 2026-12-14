// The WebAssembly build of libheif inside libheif-js (lib/fhir/import/heic.ts). Its own
// typings describe only the raw module, so the factory is typed loosely here and the parts
// used are typed in heic.ts.
declare module "libheif-js/libheif-wasm/libheif-bundle.js" {
  const factory: () => unknown;
  export default factory;
}
