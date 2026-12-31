// SPIKE ONLY (branch docs/medgemma-on-device, never shipped). A dev-only screen that runs the
// shipped MedGemma prompts (@firstline/shared/medgemma: the specialty suggestion and the look-first
// flag) through MedGemma 2 E4B on the phone via LiteRT-LM (native module MgSpike: Kotlin on
// Android, Swift on iOS), and writes timings and answers to the app's files folder.
// Android: started by MgSpikeActivity over adb. iOS: the app is launched with `-mgspike <config>`.
// See spikes/medgemma-on-device/README.md.
import React, { useEffect, useState } from 'react';
import { NativeModules, ScrollView, Text } from 'react-native';
import { appendFile, exists, readFile, writeFile } from '@dr.pogodin/react-native-fs';
import {
  LOOK_FIRST_MAX_TOKENS,
  lookFirstSchema,
  lookFirstSystemPrompt,
  readLookFirstAnswer,
  readTriageSpecialtyAnswer,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  TRIAGE_SPECIALTY_MAX_TOKENS,
  isUnsure,
  type TriageSpecialtyFields,
} from '@firstline/shared/medgemma';

type Request = 'triage_specialty' | 'look_first';

interface SpikeConfig {
  tag: string;
  backend: 'gpu' | 'cpu';
  maxNumTokens: number;
  runs: number;
  /** A file name in the files folder, or an absolute path (the iOS simulator reads the Mac's disk). */
  model: string;
  jobs: string;
  requests?: Request[];
  offset?: number;
  limit?: number;
  exitWhenDone: boolean;
}

interface SpikeJobs {
  specialties: string[];
  cases: Array<{ id: string; fields: TriageSpecialtyFields }>;
}

interface MgSpikeNative {
  filesDir(): Promise<string>;
  load(path: string, backend: string, maxNumTokens: number): Promise<{ initMs: number; availableMb?: number }>;
  run(system: string, user: string, schema: string, maxOut: number): Promise<Record<string, unknown>>;
  memory(): Promise<{ rssMb?: number; hwmMb?: number; availableMb?: number }>;
  exit(): void;
}

const { MgSpike } = NativeModules as { MgSpike: MgSpikeNative };

export default function MgSpikeScreen({ config }: { config?: string }) {
  const [lines, setLines] = useState<string[]>(['MgSpike starting']);
  useEffect(() => {
    const log = (s: string) => {
      console.warn('MGSPIKE ' + s);
      setLines((l) => [...l.slice(-40), s]);
    };
    (async () => {
      const dir = await MgSpike.filesDir();
      const cfgPath = `${dir}/${config ?? 'mgspike-config.json'}`;
      if (!(await exists(cfgPath))) {
        log(`no config at ${cfgPath}`);
        return;
      }
      const cfg = JSON.parse(await readFile(cfgPath, 'utf8')) as SpikeConfig;
      const jobs = JSON.parse(await readFile(`${dir}/${cfg.jobs}`, 'utf8')) as SpikeJobs;
      const requests: Request[] = cfg.requests ?? ['triage_specialty'];
      const from = cfg.offset ?? 0;
      const cases = jobs.cases.slice(from, from + (cfg.limit ?? jobs.cases.length));
      const out = `${dir}/results-${cfg.tag}.jsonl`;
      await writeFile(out, '', 'utf8');
      const meta: Record<string, unknown> = { tag: cfg.tag, backend: cfg.backend, maxNumTokens: cfg.maxNumTokens, startedAt: new Date().toISOString() };
      try {
        const prompts = {
          triage_specialty: {
            system: triageSpecialtySystemPrompt(jobs.specialties, 'telehealth'),
            schema: JSON.stringify(triageSpecialtySchema(jobs.specialties)),
            maxOut: TRIAGE_SPECIALTY_MAX_TOKENS,
          },
          look_first: { system: lookFirstSystemPrompt(), schema: JSON.stringify(lookFirstSchema()), maxOut: LOOK_FIRST_MAX_TOKENS },
        };
        const model = cfg.model.startsWith('/') ? cfg.model : `${dir}/${cfg.model}`;
        meta.memoryBefore = await MgSpike.memory();
        log(`load ${cfg.backend} ${model}`);
        const t0 = Date.now();
        const loaded = await MgSpike.load(model, cfg.backend, cfg.maxNumTokens);
        meta.loadJsMs = Date.now() - t0;
        meta.loadNativeMs = loaded.initMs;
        log(`loaded in ${meta.loadJsMs} ms`);
        for (let run = 0; run < cfg.runs; run++) {
          for (const c of cases) {
            for (const request of requests) {
              const p = prompts[request];
              const user = triageSpecialtyPatientBlock(c.fields);
              const tj = Date.now();
              const r = await MgSpike.run(p.system, user, p.schema, p.maxOut);
              const jsMs = Date.now() - tj;
              const answer =
                request === 'triage_specialty' ? readTriageSpecialtyAnswer(r.text as string, jobs.specialties) : readLookFirstAnswer(r.text as string);
              const mem = await MgSpike.memory();
              const row = {
                run,
                id: c.id,
                request,
                at: new Date().toISOString(),
                jsMs,
                ...r,
                answer,
                unsure: answer.state === 'suggested' ? isUnsure(answer.confidence) : null,
                rssMb: mem.rssMb,
                hwmMb: mem.hwmMb,
              };
              await appendFile(out, JSON.stringify(row) + '\n', 'utf8');
              log(`run ${run} ${c.id} ${request} ${jsMs} ms ${String(r.text).replace(/\s+/g, ' ').slice(0, 90)}`);
            }
          }
        }
      } catch (e) {
        meta.error = String(e);
        log(`ERROR ${String(e)}`);
      }
      meta.finishedAt = new Date().toISOString();
      meta.memory = await MgSpike.memory();
      await writeFile(`${dir}/meta-${cfg.tag}.json`, JSON.stringify(meta, null, 1), 'utf8');
      log(`DONE ${cfg.tag}`);
      if (cfg.exitWhenDone) setTimeout(() => MgSpike.exit(), 1500);
    })().catch((e) => log(`FATAL ${String(e)}`));
  }, [config]);
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#fff', padding: 12, paddingTop: 60 }}>
      {lines.map((l, i) => (
        <Text key={i} style={{ fontSize: 11, color: '#111' }}>
          {l}
        </Text>
      ))}
    </ScrollView>
  );
}
