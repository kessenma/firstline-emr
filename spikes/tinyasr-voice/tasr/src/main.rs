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
