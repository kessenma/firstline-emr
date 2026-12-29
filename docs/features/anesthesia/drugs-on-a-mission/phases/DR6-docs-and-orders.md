# Phase DR6: docs pass, and the link to medication orders

Branch `feat/drugs-docs` off `origin/main`. Web/server lane. Read D4 of [the plan](../README.md).

**Starts:** last. **Pushes alone:** no. **Phone build:** no.
**Migration, sync rule, access:** none.

## The link to medication orders

Kyle (Q62): the admin's medication orders view was built for this sort of use, and tying into it
is cumbersome. What it takes, and what stays apart:

| Part | In this feature? | Why |
| --- | --- | --- |
| "Asked for" on the Drugs page (DR1) | Yes | A read through the patient's mission |
| A mission filter in the admin's medication orders (`apps/web/app/api/admin/GET/med-orders/route.ts`, `apps/web/components/adminDashboard/sections/med-orders/MedOrdersView.tsx`) and a link to it from the Drugs page | Yes, here | Small: the orders already name their patient |
| On an order's medicine: "on this mission's sheet: on site" when the typed name equals a sheet row's name | Yes, here, exact names only | A hint for whoever procures; nothing is matched loosely. It carries the value (on site, not on site, not known) and never the sheet's number: an order's quantity is typed text, and the two are not set against each other |
| Fulfilling, validating or closing an order from the Drugs page | No | That is the admin's own flow |
| One vocabulary for medicine names | No | A feature of its own; typed names stay typed |

## Docs pass

- Every page the earlier phases wrote, read end to end: short, plain, humble; Beta on each; the
  sentence "the anesthesia record never reads this sheet" near the top.
- `apps/docs/content/docs/admin/clinical.mdx`: the filter and the link.
- Shot blocks from a local stack with the seed; phone shots from the simulator.
- `apps/docs/content/docs/about/roadmap.mdx` and the sidebar files are the work order's Phase 11's
  to write; this phase hands it one line each.

## Review stop: what to look at on the demo

With admin rights: Admin dashboard → Medication orders → the mission filter → an order → the
line under a medicine; then the link back to the Drugs page.

## Done when

The docs build, every link of the changed pages opens in the built site, and the filter shows
only the picked mission's orders.
