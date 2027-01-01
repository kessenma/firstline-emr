#!/bin/bash
# usage: queue_dm.sh <queue file>  lines: label|repo|file|suites   (repo "local" = full path, never deleted)
# one model at a time: download (dl.py refuses if free - size < 20 GB) -> run suites -> delete
R=~/.hermes/cache/scratch/voice-device-models
PY=~/.hermes/cache/scratch/voice-llm-research/.venv/bin/python
while IFS='|' read -r LABEL REPO FILE SUITES; do
  [ -z "$LABEL" ] && continue
  case "$LABEL" in \#*) continue;; esac
  echo "########## $LABEL $(date +%H:%M:%S)"
  if [ -f $R/results/$LABEL.taskL.jsonl ]; then echo "done already"; continue; fi
  df -h / | tail -1
  FREE=$(df -g / | tail -1 | awk '{print $4}')
  if [ "$FREE" -lt 20 ]; then echo "STOP: free ${FREE} GB < 20"; exit 3; fi
  if [ "$REPO" = "local" ]; then G="$FILE"; else
    $PY $R/dl.py "$REPO" "$FILE" || { echo "download skipped (disk/err)"; continue; }
    G="$R/models/$FILE"
  fi
  $R/run_model.sh "$LABEL" "$G" ${SUITES:-include task taskL}
  if [ "$REPO" != "local" ]; then trash "$G"; trash $R/models/.cache 2>/dev/null; fi
  ls $R/models
  df -h / | tail -1
done < "$1"
echo "QUEUE DONE $(date +%H:%M:%S)"
