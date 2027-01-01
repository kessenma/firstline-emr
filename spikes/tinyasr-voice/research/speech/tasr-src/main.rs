// Spike CLI: transcribe a 16 kHz mono 16-bit WAV with tinyasr, print text + timing.
// usage:
//   tasr file   <model.tzf> <lang> <wav> [--beam N] [--threads N] [--hot phrases.txt]
//   tasr stream <model.tzf> <lang> <wav>             (feeds 100 ms chunks, prints partial/commit counts + final)
//   tasr lid    <tinylid.bin> <wav> <cands e.g. en,ar,fa>
use std::time::Instant;
use tinyasr::{lid, Event, Models, Options, Session, Transcription};

fn vad_path() -> String { std::env::var("TASR_VAD").unwrap_or_else(|_| format!("{}/tinyasr/models/silero_vad.onnx", std::env::var("TASR_SPIKE").unwrap_or(".".into()))) }

fn read_wav(path: &str) -> Vec<f32> {
    let b = std::fs::read(path).expect("read wav");
    // find "data" chunk
    let mut i = 12;
    while i + 8 <= b.len() {
        let id = &b[i..i + 4];
        let sz = u32::from_le_bytes([b[i + 4], b[i + 5], b[i + 6], b[i + 7]]) as usize;
        if id == b"data" {
            let d = &b[i + 8..(i + 8 + sz).min(b.len())];
            return d.chunks_exact(2).map(|c| i16::from_le_bytes([c[0], c[1]]) as f32 / 32768.0).collect();
        }
        i += 8 + sz + (sz & 1);
    }
    panic!("no data chunk");
}

fn words_text(ws: &[tinyasr::Word]) -> String {
    let mut s = String::new();
    for w in ws {
        if !s.is_empty() && !w.join && w.text != "\n" && w.text != "\n\n" { s.push(' '); }
        s.push_str(&w.text);
    }
    s
}

fn arg(args: &[String], k: &str) -> Option<String> {
    args.iter().position(|a| a == k).and_then(|i| args.get(i + 1).cloned())
}

fn rss_mb() -> f64 {
    unsafe {
        let mut ru: libc_rusage = std::mem::zeroed();
        getrusage(0, &mut ru);
        if cfg!(target_os = "macos") { ru.ru_maxrss as f64 / 1024.0 / 1024.0 } else { ru.ru_maxrss as f64 / 1024.0 }
    }
}
#[repr(C)]
struct libc_rusage { ru_utime: [i64; 2], ru_stime: [i64; 2], ru_maxrss: i64, _rest: [i64; 13] }
unsafe extern "C" { fn getrusage(who: i32, r: *mut libc_rusage) -> i32; }

fn main() {
    let a: Vec<String> = std::env::args().collect();
    match a[1].as_str() {
        "lid" => {
            let t = Instant::now();
            let mut m = lid::Model::from_file(&a[2]).expect("lid");
            m.set_vad(&std::fs::read(vad_path()).unwrap()).unwrap();
            let pcm = read_wav(&a[3]);
            let cands: Vec<&str> = a[4].split(',').collect();
            let r = m.detect(&pcm, &cands);
            let probs = m.predict(&pcm, lid::Mode::Fast);
            let top = m.top(&probs, 3);
            println!("detect={:?} top3(unrestricted)={:?} ms={}", r, top, t.elapsed().as_millis());
        }
        "vadrange" => {
            // print first and last voiced sample (Silero p>0.5) of a wav: tasr vadrange <wav>
            let vad = tinyasr::Vad::from_onnx(&std::fs::read(vad_path()).unwrap()).unwrap();
            let pcm = read_wav(&a[2]);
            let mut st = tinyasr::VadState::new();
            let v: Vec<usize> = (0..pcm.len() / 512).filter(|&i| vad.chunk(&mut st, &pcm[i * 512..(i + 1) * 512]) > 0.5).collect();
            println!("{} {}", v.first().map(|i| i * 512).unwrap_or(0), v.last().map(|i| (i + 1) * 512).unwrap_or(pcm.len()));
        }
        "info" => {
            let m = Models::load_file(&a[2], vad_path()).expect("load");
            println!("langs={:?}", m.langs());
        }
        "seg" => {
            // Research mode (not in the library): app-level per-segment language switching.
            // tasr seg <tinylid.bin> <en=model.tzf:en,fa=model.tzf:fa> <wav> [--split vad|lid] [--beam N] [--pause S]
            let t0 = Instant::now();
            let vad_bytes = std::fs::read(vad_path()).unwrap();
            let mut lm = lid::Model::from_file(&a[2]).expect("lid");
            lm.set_vad(&vad_bytes).unwrap();
            let vad = tinyasr::Vad::from_onnx(&vad_bytes).unwrap();
            let map: Vec<(String, String, String)> = a[3].split(',').map(|kv| {
                let (k, v) = kv.split_once('=').unwrap();
                let (p, c) = v.rsplit_once(':').unwrap();
                (k.to_string(), p.to_string(), c.to_string())
            }).collect();
            let mut paths: Vec<String> = map.iter().map(|x| x.1.clone()).collect();
            paths.dedup();
            let models: Vec<Models> = paths.iter().map(|p| { let mut m = Models::load_file(p, vad_path()).expect("load"); m.set_threads(1); m }).collect();
            let cands: Vec<&str> = map.iter().map(|x| x.0.as_str()).collect();
            let beam: usize = arg(&a, "--beam").map(|s| s.parse().unwrap()).unwrap_or(4);
            let split = arg(&a, "--split").unwrap_or("vad".into());
            let pause: f32 = arg(&a, "--pause").map(|s| s.parse().unwrap()).unwrap_or(0.25);
            let load_ms = t0.elapsed().as_millis();
            let pcm = read_wav(&a[4]);
            let secs = pcm.len() as f32 / 16000.0;
            let t1 = Instant::now();
            // 1) VAD segments split at pauses >= `pause`
            let ch = 512usize;
            let mut st = tinyasr::VadState::new();
            let probs: Vec<f32> = (0..pcm.len() / ch).map(|i| vad.chunk(&mut st, &pcm[i * ch..(i + 1) * ch])).collect();
            let need_quiet = ((pause * 16000.0) as usize + ch - 1) / ch;
            let mut segs: Vec<(usize, usize)> = Vec::new();
            let (mut start, mut quiet) = (None::<usize>, 0usize);
            for (i, &p) in probs.iter().enumerate() {
                match start {
                    None if p > 0.5 => { start = Some(i); quiet = 0; }
                    None => {}
                    Some(s) => {
                        if p < 0.35 { quiet += 1; } else { quiet = 0; }
                        if quiet >= need_quiet { segs.push((s * ch, (i + 1 - quiet) * ch)); start = None; }
                    }
                }
            }
            if let Some(s) = start { segs.push((s * ch, pcm.len())); }
            let pad = 1600;
            let mut segs: Vec<(usize, usize)> = segs.into_iter().map(|(s, e)| (s.saturating_sub(pad), (e + pad).min(pcm.len()))).collect();
            if segs.is_empty() { segs.push((0, pcm.len())); }
            // pick a candidate from unrestricted LID probabilities
            let pick = |x: &[f32]| -> String {
                let pr = lm.predict(x, lid::Mode::Fast);
                for (l, _) in lm.top(&pr, 100) { if let Some(c) = cands.iter().find(|c| **c == &l[..]) { return c.to_string(); } }
                cands[0].to_string()
            };
            // 2) optional: split segments further where a sliding-window LID changes its mind
            let mut labeled: Vec<(usize, usize, String)> = Vec::new();
            for (s, e) in segs {
                if split == "lid" && e - s > 32000 {
                    let (win, hop) = (24000usize, 8000usize);
                    let mut labs: Vec<(usize, String)> = Vec::new();
                    let mut w0 = s;
                    while w0 + win <= e { labs.push((w0 + win / 2, pick(&pcm[w0..w0 + win]))); w0 += hop; }
                    // smooth: majority of 3
                    let sm: Vec<(usize, String)> = (0..labs.len()).map(|i| {
                        let lo = i.saturating_sub(1); let hi = (i + 2).min(labs.len());
                        let mut best = labs[i].1.clone(); let mut bc = 0;
                        for j in lo..hi { let c = labs[lo..hi].iter().filter(|x| x.1 == labs[j].1).count(); if c > bc { bc = c; best = labs[j].1.clone(); } }
                        (labs[i].0, best)
                    }).collect();
                    let mut cur = s;
                    for i in 1..sm.len() {
                        if sm[i].1 != sm[i - 1].1 {
                            let cut = (sm[i].0 + sm[i - 1].0) / 2;
                            labeled.push((cur, cut, sm[i - 1].1.clone()));
                            cur = cut;
                        }
                    }
                    let last = sm.last().map(|x| x.1.clone()).unwrap_or_else(|| pick(&pcm[s..e]));
                    labeled.push((cur, e, last));
                } else {
                    let l = lm.detect(&pcm[s..e], &cands).map(|x| x.0).unwrap_or_else(|| cands[0].to_string());
                    labeled.push((s, e, l));
                }
            }
            // 3) decode each piece in its language
            let mut text = String::new();
            for (s, e, l) in &labeled {
                let (_, p, code) = map.iter().find(|x| &x.0 == l).unwrap();
                let mi = paths.iter().position(|x| x == p).unwrap();
                let mut tr = Transcription::new(&models[mi], code, beam).expect("lang");
                let mut out = Vec::new();
                for c in pcm[*s..*e].chunks(16000) { tr.push(c); while let Some(ws) = tr.next() { out.extend(ws); } }
                tr.finish();
                while let Some(ws) = tr.next() { out.extend(ws); }
                let t = words_text(&out);
                eprintln!("seg {:.2}-{:.2}s [{}] {}", *s as f32 / 16000.0, *e as f32 / 16000.0, l, t);
                if !text.is_empty() && !t.is_empty() { text.push(' '); }
                text.push_str(&t);
            }
            let dt = t1.elapsed().as_secs_f32();
            println!("{}", text);
            eprintln!("audio={:.1}s decode={:.2}s ({:.0}x realtime) load={}ms threads=1 beam={} segs={} peakRSS={:.0}MB", secs, dt, secs / dt, load_ms, beam, labeled.len(), rss_mb());
        }
        mode @ ("file" | "stream") => {
            let t0 = Instant::now();
            let mut m = Models::load_file(&a[2], vad_path()).expect("load");
            let threads: usize = arg(&a, "--threads").map(|s| s.parse().unwrap()).unwrap_or(1);
            m.set_threads(threads);
            let load_ms = t0.elapsed().as_millis();
            let pcm = read_wav(&a[4]);
            let secs = pcm.len() as f32 / 16000.0;
            let beam: usize = arg(&a, "--beam").map(|s| s.parse().unwrap()).unwrap_or(4);
            let hot = arg(&a, "--hot").map(|p| std::fs::read_to_string(p).unwrap()).unwrap_or_default();
            let phrases: Vec<&str> = hot.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
            let t1 = Instant::now();
            let text;
            let mut first_partial_ms: Option<f32> = None;
            if mode == "file" {
                let mut tr = Transcription::new(&m, &a[3], beam).expect("lang");
                if !phrases.is_empty() { tr.set_context_phrases(&phrases, arg(&a, "--score").map(|s| s.parse().unwrap()).unwrap_or(0.0)); }
                let mut out = Vec::new();
                let dbg = std::env::var("TASR_DEBUG").is_ok();
                let whole = std::env::var("TASR_WHOLE").is_ok();
                if whole { tr.push(&pcm); } else {
                    for c in pcm.chunks(16000) { tr.push(c); while let Some(ws) = tr.next() { if dbg { eprintln!("piece@{:.1}: {}", tr.position(), words_text(&ws)); } out.extend(ws); } }
                }
                tr.finish();
                while let Some(ws) = tr.next() { if dbg { eprintln!("piece@{:.1}: {}", tr.position(), words_text(&ws)); } out.extend(ws); }
                text = words_text(&out);
            } else {
                let mut s = Session::new(&m, &a[3], Options { beam, ..Default::default() }).expect("lang");
                if !phrases.is_empty() { s.set_context_phrases(&phrases, arg(&a, "--score").map(|s| s.parse().unwrap()).unwrap_or(0.0)); }
                let mut committed = Vec::new();
                let (mut np, mut nc) = (0, 0);
                for (k, c) in pcm.chunks(1600).enumerate() {
                    for e in s.push(c) {
                        match e {
                            Event::Commit(ws) => { nc += 1; if std::env::var("TASR_DEBUG").is_ok() { eprintln!("COMMIT @{:.1}s: {}", (k+1) as f32 * 0.1, words_text(&ws)); } committed.extend(ws); }
                            Event::Partial { open, tail } => { np += 1; if std::env::var("TASR_DEBUG").is_ok() && np % 10 == 0 { eprintln!("partial#{} @{:.1}s open=[{}] tail=[{}]", np, (k+1) as f32 * 0.1, words_text(&open), words_text(&tail)); } if first_partial_ms.is_none() { first_partial_ms = Some((k + 1) as f32 * 100.0); } }
                            Event::Replace(ws) => committed = ws,
                            _ => {}
                        }
                    }
                }
                for e in s.finish() {
                    match e { Event::Commit(ws) => committed.extend(ws), Event::Replace(ws) => committed = ws, _ => {} }
                }
                eprintln!("partials={} commits={} first_partial_at_audio_ms={:?}", np, nc, first_partial_ms);
                text = words_text(&committed);
            }
            let dt = t1.elapsed().as_secs_f32();
            println!("{}", text);
            eprintln!("audio={:.1}s decode={:.2}s ({:.0}x realtime) load={}ms threads={} beam={} hot={} peakRSS={:.0}MB",
                secs, dt, secs / dt, load_ms, threads, beam, phrases.len(), rss_mb());
        }
        _ => panic!("mode"),
    }
}
