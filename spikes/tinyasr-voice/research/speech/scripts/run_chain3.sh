#!/bin/sh
# Reference / larger models, one at a time; each model is deleted after measuring. Usage: sh run_chain3.sh > logs_chain3.txt 2>&1
cd "$(dirname "$0")"
P=.venv/bin/python
export HF_HUB_CACHE=$PWD/hf
free_gb() { df -g / | awk 'NR==2{print $4}'; }
guard() { if [ "$(free_gb)" -lt 14 ]; then echo "STOP: free disk under 14 GB"; exit 1; fi; }

# 1) Omnilingual CTC with an Arabic-script mask (Urdu/Pashto/Farsi/Arabic + mixed + cs)
$P eval_omni_mask.py models/omni300-v2 ur_pk,ps_af,fa_ir,ar_eg,mixed/,cs/

# 2) Qwen3-ASR 0.6B int8 (sherpa-onnx), reference: over the 500 MB budget
guard; df -h / | tail -1
$P dl.py csukuangfj2/sherpa-onnx-qwen3-asr-0.6B-int8-2026-03-25 qwen3 "*.onnx,tokenizer/*" > /dev/null
SO_THREADS=2 $P eval_sherpa.py qwen3 qwen3-asr-0.6b-int8 models/qwen3 fleurs,mixed,cs
rm -rf models/qwen3

# 3) Whisper large-v3-turbo (CT2 int8), reference; 4 threads for the sweep, 1-thread RTF on a subset
guard; df -h / | tail -1
$P dl.py deepdml/faster-whisper-large-v3-turbo-ct2 fw-turbo > /dev/null
FW_THREADS=4 $P eval_fw.py whisper-large-v3-turbo models/fw-turbo fleurs forced
FW_THREADS=4 $P eval_fw.py whisper-large-v3-turbo models/fw-turbo mixed,cs auto
FW_MAX=5 FW_KEYS=fleurs/en_us/,fleurs/fa_ir/ $P eval_fw.py whisper-large-v3-turbo models/fw-turbo fleurs forced
rm -rf models/fw-turbo

# 4) MMS-1b-all (reference, ~3.9 GB fp32) with ara/eng/fas/urd/pus adapters, FLEURS only
guard; df -h / | tail -1
$P dl.py facebook/mms-1b-all mms "model.safetensors,config.json,preprocessor_config.json,tokenizer_config.json,vocab.json,special_tokens_map.json,adapter.ara.safetensors,adapter.eng.safetensors,adapter.fas.safetensors,adapter.pus.safetensors,adapter.urd-script_arabic.safetensors" > /dev/null
$P eval_mms.py models/mms
rm -rf models/mms
echo CHAIN3 DONE
