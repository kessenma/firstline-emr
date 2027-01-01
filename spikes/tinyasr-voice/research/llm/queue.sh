#!/bin/bash
# usage: queue.sh <queue file>  lines: label|repo|file|suites   (repo "local" = file is a full path, never deleted)
R=~/.hermes/cache/scratch/voice-llm-research
while IFS='|' read -r LABEL REPO FILE SUITES; do
  [ -z "$LABEL" ] && continue
  case "$LABEL" in \#*) continue;; esac
  echo "########## $LABEL $(date +%H:%M:%S)"
  if [ -f $R/results/$LABEL.task.jsonl ] && [ -f $R/bench/$LABEL.t1.json ]; then echo "done already"; continue; fi
  if [ "$REPO" = "local" ]; then G="$FILE"; else
    $R/.venv/bin/python $R/dl.py "$REPO" "$FILE" || { echo "download failed/stopped"; exit 3; }
    G="$R/models/$FILE"
  fi
  $R/run_model.sh "$LABEL" "$G" ${SUITES:-include task}
  $R/bench_cpu.sh "$LABEL" "$G"
  if [ "$REPO" != "local" ]; then rm -f "$G"; rm -rf $R/models/.cache; fi
  df -h / | tail -1
done < "$1"
echo "QUEUE DONE $(date +%H:%M:%S)"
