#!/bin/sh
# usage: ./serve.sh [extra llama-server args]   (port 8197, logs to results/llama-server.log)
. /Volumes/Extra/scratch-mg-ondevice/round7/env.sh
exec /Users/ke/ws/llama.cpp/build/bin/llama-server -m /Volumes/Extra/ws-models/medgemma-2-e4b/medgemma-2-E4B-it-Q4_K_M.gguf --mmproj /Volumes/Extra/ws-models/medgemma-2-e4b/mmproj-medgemma-2-E4B-it-Q8_0.gguf --jinja -c 8192 --parallel 1 --reasoning-budget 0 --cache-ram 0 --no-webui --host 127.0.0.1 --port 8197 "$@" >> $R7/results/llama-server.log 2>&1
