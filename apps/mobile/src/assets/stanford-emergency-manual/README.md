# Stanford Emergency Manual (not part of Firstline, not under this repository's licence)

This folder holds one file that is **not ours** and is **not covered by this repository's Apache-2.0
licence**: `SEM_interactive.pdf`, the Stanford Emergency Manual, exactly as Stanford publishes it.

|  |  |
|---|---|
| What it is | Emergency Manual: Cognitive aids for perioperative crises |
| Whose it is | Stanford Anesthesia Cognitive Aid Program (SACAP), Stanford University |
| Edition | V4.4 (the cover reads "V4.4 2022"; Stanford's download page lists it as "V4.4 - 2021") |
| Licence | [Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International (CC BY-NC-ND 4.0)](https://creativecommons.org/licenses/by-nc-nd/4.0/) |
| Stanford's site | <https://emergencymanual.stanford.edu/> |
| Downloaded from | <http://web.stanford.edu/dept/anesthesia/em/SEM_interactive.pdf>, the "Interactive PDF" linked from the site's English download page |
| Downloaded on | 21 December 2026 |
| Size | 5,098,827 bytes, 60 pages |
| SHA-256 | `e997e631d933e8a0df6d81208448409675004aed26e7ee4a70dabc74828aa2e1` |

## The credit Stanford asks for

From the manual's own "Publication Details" page and from Stanford's download page:

> Stanford Anesthesia Cognitive Aid Program,* Emergency Manual: Cognitive aids for perioperative
> crises, Version 4, 2021. See http://emergencymanual.stanford.edu for latest version. Creative
> Commons BY-NC-ND (https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode).
> *Goldhaber-Fiebert SN, Austin N, Sultan E, Burian BK, Burden A, Howard SK, Gaba DM, Harrison TK.

Stanford does not endorse Firstline.

## What the licence means here

- **Non-commercial use only.** The Apache licence of the rest of this repository allows commercial
  use; this file does not. Anyone who builds or passes on the app with this file in it takes on
  the manual's licence for the file. A build for commercial use has to leave the file out.
- **Unchanged.** The file is byte for byte what Stanford's server sent. No page is removed,
  reordered, cropped, recompressed, watermarked or translated. A test
  (`apps/mobile/src/utils/__tests__/emergencyManual.test.ts`) fails when the file's SHA-256
  is not the one above.
- **No derivative.** Nothing of the manual's content is rebuilt in the app or the docs: no list
  of its events in our code, no search index over its text, no doses or steps quoted. The app
  opens the PDF in a viewer and uses only what the PDF itself carries (its contents page and
  its own links), plus the page number, scrolling and zoom.
- **Credit wherever it is offered.** The app shows the title, the program, the edition, the
  licence and Stanford's site above the pages, and the citation above under "Credits".

## Why the interactive PDF

Stanford offers two English files. This is the "Interactive PDF" (5 MB), the one Stanford's
download page itself points phone users to; its contents page and page tabs are links. The
"for Printing" file is 185 MB and made for a print shop.

## Replacing it with a newer edition

Download the new file from Stanford's site only (never a mirror), put it here under the same
name, and update together: the table above, `EMERGENCY_MANUAL` and `EMERGENCY_MANUAL_FILE` in
`apps/mobile/src/utils/anesthesia/emergencyManual.ts`, and the docs page "Sources and credits".
Read the new file's Publication Details page first: the licence or the citation may have changed.
