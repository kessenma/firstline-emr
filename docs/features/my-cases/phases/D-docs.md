# Package D: docs pass

Branch `feat/my-cases-docs` off `feat/my-cases` after W, P and C merge. Single writer of the shared
docs pages for this feature.

- Shared pages: `leadership/roles.mdx` (planner and anesthesia lead markers, styles),
  `about/roadmap.mdx` (case list row), `admin/index.mdx`, `leadership/offline.mdx` (cases and charts
  on phones before travel), `leadership/getting-started.mdx` if it walks through a mission, the
  sidebar `meta.json` entries the other packages listed.
- Screenshots for every `<Shot>` block W and P wrote, from a local stack with the demo seed (both
  itinerary ways), following the docs app's shots tooling; phone shots from the simulator.
- Illustrations: Firstline docs illustrations are clinical and professional with plain captions,
  no rhymes. Add one for the two itinerary ways only if the docs app's illustration tooling makes it
  cheap; otherwise list it.
- Read every page the feature touches end to end for wording (short, plain, humble) and for
  anything that still says joining as lead moves the patient to In Surgery (grep the whole docs
  content).
- Run the docs checks and build; check every link of the changed pages in the built site.

Done when the docs build with all shots present and the grep is clean. Update the Tracking row.
