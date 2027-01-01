#!/bin/bash
# Extra MCQ runs for a model that explains instead of answering (Granite 4.2 3B):
# 5-shot INCLUDE (harness include5) and the long-answer Belebele/INCLUDE variant (mcq_long.mjs).
# usage: extra_long.sh <label> <repo> <file>
set -u
LABEL="$1"; REPO="$2"; FILE="$3"
R=~/.hermes/cache/scratch/voice-device-models
PY=~/.hermes/cache/scratch/voice-llm-research/.venv/bin/python
BIN=~/ws/llama.cpp/build/bin
PORT=8341
df -h / | tail -1
$PY $R/dl.py "$REPO" "$FILE" || { echo "download refused"; exit 3; }
G="$R/models/$FILE"
/usr/bin/time -l $BIN/llama-server -m "$G" --port $PORT -c 16384 -np 4 -ngl 99 --jinja --reasoning-budget 0 --cache-ram 0 --ctx-checkpoints 0 \
  --no-webui -lv 1 > $R/logs/$LABEL.extra.server.log 2>&1 &
SPID=$!
for i in $(seq 1 120); do
  if curl -s localhost:$PORT/health | grep -q '"ok"'; then break; fi
  sleep 1
done
node $R/harness.mjs "$LABEL" include5 $PORT
node $R/mcq_long.mjs "$LABEL" belebele $PORT
node $R/mcq_long.mjs "$LABEL" include $PORT
SRV=""
for p in $(pgrep -x llama-server); do
  if ps -o command= -p $p | grep -q -- "--port $PORT"; then SRV=$p; fi
done
kill $SRV 2>/dev/null
wait $SPID 2>/dev/null
grep "maximum resident" $R/logs/$LABEL.extra.server.log
trash "$G"
ls $R/models
df -h / | tail -1
echo "EXTRA DONE"
