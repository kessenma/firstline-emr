#!/bin/bash
# usage: run_model.sh <label> <gguf> [suites...]   (default suites: include task)
set -u
LABEL="$1"; GGUF="$2"; shift 2
SUITES="${*:-include task}"
case "$SUITES" in *task*) [ -f ~/.hermes/cache/scratch/voice-device-models/results/$LABEL.belebele.jsonl ] || SUITES="$SUITES belebele";; esac
R=~/.hermes/cache/scratch/voice-device-models
BIN=~/ws/llama.cpp/build/bin
PORT=8341
mkdir -p $R/results $R/logs
df -h / | tail -1
ls -la "$GGUF"
/usr/bin/time -l $BIN/llama-server -m "$GGUF" --port $PORT -c 16384 -np 4 -ngl 99 --jinja --reasoning-budget 0 --cache-ram 0 --ctx-checkpoints 0 \
  --no-webui -lv 1 > $R/logs/$LABEL.server.log 2>&1 &
SPID=$!
for i in $(seq 1 120); do
  if curl -s localhost:$PORT/health | grep -q '"ok"'; then break; fi
  sleep 1
done
curl -s localhost:$PORT/health; echo
for S in $SUITES; do
  node $R/harness.mjs "$LABEL" "$S" $PORT
done
SRV=""
for p in $(pgrep -x llama-server); do
  if ps -o command= -p $p | grep -q -- "--port $PORT"; then SRV=$p; fi
done
ps -o rss=,command= -p $SRV | awk '{print "server RSS MB:", $1/1024}'
kill $SRV 2>/dev/null
wait $SPID 2>/dev/null
grep -E "maximum resident|KV self size|KV buffer size|CPU_Mapped model buffer|Metal_Mapped model buffer|n_ctx_train|general.name|chat template" $R/logs/$LABEL.server.log | head -12
