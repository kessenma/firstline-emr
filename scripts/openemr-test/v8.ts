// V8: bulk export on the old image. Run by v8-old-image.sh against the 7.0.0 stack (port 9382).
// Records the result in .state/v8.json (read by verify.ts) and writes the 7.0.x fixture.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DIR, FHIR, bulkExport, http, readState, today, writeFixture, type Clients } from './lib';

async function main() {
  const meta = await http('GET', `${FHIR}/metadata`);
  const version = `${meta.json?.software?.name ?? 'OpenEMR'} ${meta.json?.software?.version ?? '7.0.0'}`;
  const info = await bulkExport();
  const clients = readState<Clients>('clients');
  const v1Only = clients?.backend.scope.includes('.read') && !clients.backend.scope.includes('.rs');
  const fhirWrites = (clients?.user.scope ?? '').split(' ').filter((s) => /^user\/[A-Z].*\.write$/.test(s)).map((s) => s.slice(5, -6));
  const codedConditions = (info.files.Condition ?? []).filter((c: any) => (c.code?.coding ?? []).length > 0).length;
  const systems = [...new Set((info.files.Condition ?? []).flatMap((c: any) => (c.code?.coding ?? []).map((x: any) => x.system)))];
  const withText = (info.files.Condition ?? []).some((c: any) => c.code?.text);
  const result = info.ok
    ? `system-level bulk export works with a backend-services client (JWT assertion). Line counts: ` +
      `${Object.entries(info.files).map(([k, v]) => `${k} ${v.length}`).join(', ')}; Condition lines with a coding: ${codedConditions} (systems ${JSON.stringify(systems)}, code.text ${withText ? 'present' : 'absent'}). ` +
      `Registration differs: ${v1Only ? 'SMART v1 scopes only (.read/.write)' : 'v2 scopes'}, no private_key_jwt method (register with jwks only), ` +
      `200 instead of 201; FHIR write scopes offered: ${fhirWrites.join(', ') || 'none'}; list routes want begdate "Y-m-d"`
    : `bulk export failed: ${info.status}`;
  mkdirSync(join(DIR, '.state'), { recursive: true });
  writeFileSync(join(DIR, '.state', 'v8.json'), JSON.stringify({ result, version: 'openemr/openemr:7.0.0', reported: version, date: today() }, null, 2));
  if (info.ok) writeFixture(info, 'openemr-7.0.x', 'openemr/openemr:7.0.0');
  console.log(`V8: ${result}`);
  if (!info.ok) process.exit(1);
}

main().catch((e) => {
  console.error(`v8 failed: ${e.message}`);
  process.exit(1);
});
