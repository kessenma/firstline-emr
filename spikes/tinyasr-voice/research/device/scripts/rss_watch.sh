#!/bin/bash
# sample RSS (MB) of the llama-server on port 8341 every 15 s for N samples
N=${1:-40}
for i in $(seq 1 $N); do
  for p in $(pgrep -x llama-server); do
    if ps -o command= -p $p | grep -q -- "--port 8341"; then
      echo "$(date +%H:%M:%S) $(ps -o rss= -p $p | awk '{printf "%.0f", $1/1024}') MB"
    fi
  done
  sleep 15
done
