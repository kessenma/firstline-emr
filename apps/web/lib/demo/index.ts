// apps/web/lib/demo/index.ts
//
// The demo's server side. Plan: docs/features/demo-mode-plan.md; what the
// clients see: docs/features/demo-mode-contract.md.
//
// The seed (lib/demo/seed.ts) is left out on purpose: it is large and only the
// seeding script and the reset need it. Import it by its own path.

export { isDemo, demoEnvOn, clearDemoCache } from "./config";
export { DemoBlockedError, isDemoBlockedError } from "./errors";
export { demoDecision, demoRuleFor, DEMO_RULES } from "./policy";
export type { DemoDecision, DemoRule } from "./policy";
