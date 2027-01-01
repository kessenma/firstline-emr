#!/bin/bash
# usage: bench_cpu.sh <label> <gguf>  -- CPU-only llama-bench as a phone proxy (1 and 4 threads), plus peak RSS
set -u
LABEL="$1"; GGUF="$2"
R=~/.hermes/cache/scratch/voice-llm-research
BIN=~/ws/llama.cpp/build/bin
mkdir -p $R/bench
/usr/bin/time -l $BIN/llama-bench -m "$GGUF" -ngl 0 -t 4 -p 512 -n 128 -r 2 -o json > $R/bench/$LABEL.t4.json 2> $R/bench/$LABEL.t4.err
grep "maximum resident" $R/bench/$LABEL.t4.err
/usr/bin/time -l $BIN/llama-bench -m "$GGUF" -ngl 0 -t 1 -p 128 -n 32 -r 1 -o json > $R/bench/$LABEL.t1.json 2> $R/bench/$LABEL.t1.err
grep "maximum resident" $R/bench/$LABEL.t1.err
node $R/benchparse.mjs $R/bench/$LABEL.t4.json $R/bench/$LABEL.t1.json
