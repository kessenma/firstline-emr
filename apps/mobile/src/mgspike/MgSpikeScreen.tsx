// SPIKE ONLY (branch docs/medgemma-on-device, never shipped). A dev-only screen that runs the
// shipped specialty-suggestion prompt (@firstline/shared/medgemma) through MedGemma 2 E4B on the
// phone via LiteRT-LM (native module MgSpike), and writes timings to the app's files folder.
// Started by MgSpikeActivity over adb; see spikes/medgemma-on-device/README.md.
import React, { useEffect, useState } from 'react';
import { NativeModules, ScrollView, Text } from 'react-native';
import { appendFile, readFile, writeFile } from '@dr.pogodin/react-native-fs';
import {
  readTriageSpecialtyAnswer,
  triageSpecialtyPatientBlock,
  triageSpecialtySchema,
  triageSpecialtySystemPrompt,
  TRIAGE_SPECIALTY_MAX_TOKENS,
  isUnsure,
  type TriageSpecialtyFields,
} from '@firstline/shared/medgemma';

interface SpikeConfig {
  tag: string;
  backend: 'gpu' | 'cpu';
  maxNumTokens: number;
  runs: number;
  model: string;
  jobs: string;
  exitWhenDone: boolean;
}

interface SpikeJobs {
  specialties: string[];
  cases: Array<{ id: string; fields: TriageSpecialtyFields }>;
}

const { MgSpike } = NativeModules as {
  MgSpike: {
    filesDir(): Promise<string>;
    load(path: string, backend: string, maxNumTokens: number): Promise<{ initMs: number }>;
    run(system: string, user: string, schema: string, maxOut: number): Promise<Record<string, unknown>>;
    memory(): Promise<{ rssMb?: number; hwmMb?: number }>;
    exit(): void;
  };
};

export default function MgSpikeScreen({ config }: { config?: string }) {
  const [lines, setLines] = useState<string[]>(['MgSpike starting']);
  useEffect(() => {
    const log = (s: string) => {
      console.warn('MGSPIKE ' + s);
      setLines((l) => [...l.slice(-40), s]);
    };
    (async () => {
      const dir = await MgSpike.filesDir();
      const cfg = JSON.parse(await readFile(`${dir}/${config ?? 'mgspike-config.json'}`, 'utf8')) as SpikeConfig;
      const jobs = JSON.parse(await readFile(`${dir}/${cfg.jobs}`, 'utf8')) as SpikeJobs;
      const out = `${dir}/results-${cfg.tag}.jsonl`;
      await writeFile(out, '', 'utf8');
      const meta: Record<string, unknown> = { tag: cfg.tag, backend: cfg.backend, maxNumTokens: cfg.maxNumTokens, startedAt: new Date().toISOString() };
      try {
        const system = triageSpecialtySystemPrompt(jobs.specialties, 'telehealth');
        const schema = JSON.stringify(triageSpecialtySchema(jobs.specialties));
        log(`load ${cfg.backend}`);
        const t0 = Date.now();
        const loaded = await MgSpike.load(`${dir}/${cfg.model}`, cfg.backend, cfg.maxNumTokens);
        meta.loadJsMs = Date.now() - t0;
        meta.loadNativeMs = loaded.initMs;
        log(`loaded in ${meta.loadJsMs} ms`);
        for (let run = 0; run < cfg.runs; run++) {
          for (const c of jobs.cases) {
            const user = triageSpecialtyPatientBlock(c.fields);
            const tj = Date.now();
            const r = await MgSpike.run(system, user, schema, TRIAGE_SPECIALTY_MAX_TOKENS);
            const jsMs = Date.now() - tj;
            const answer = readTriageSpecialtyAnswer(r.text as string, jobs.specialties);
            const mem = await MgSpike.memory();
            const row = {
              run,
              id: c.id,
              at: new Date().toISOString(),
              jsMs,
              ...r,
              answer,
              unsure: answer.state === 'suggested' ? isUnsure(answer.confidence) : null,
              rssMb: mem.rssMb,
              hwmMb: mem.hwmMb,
            };
            await appendFile(out, JSON.stringify(row) + '\n', 'utf8');
            log(`run ${run} ${c.id} ${jsMs} ms ${String(r.text).slice(0, 90)}`);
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
    <ScrollView style={{ flex: 1, backgroundColor: '#fff', padding: 12 }}>
      {lines.map((l, i) => (
        <Text key={i} style={{ fontSize: 11, color: '#111' }}>
          {l}
        </Text>
      ))}
    </ScrollView>
  );
}
