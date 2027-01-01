#!/bin/sh
# Download a transformers Whisper fine-tune, convert to CTranslate2 int8, delete the original.
# Usage: sh convert_ft.sh <hf_repo> <name>
set -e
cd "$(dirname "$0")"
df -h / | tail -1
.venv/bin/python dl.py "$1" "src-$2" "*.json,*.safetensors,*.txt,*.model" > /dev/null
.venv/bin/ct2-transformers-converter --model "models/src-$2" --output_dir "models/ct2-$2" --quantization int8 --force \
  --copy_files $(cd models/src-$2 && ls tokenizer.json preprocessor_config.json 2>/dev/null | tr '\n' ' ')
rm -rf "models/src-$2"
du -sh "models/ct2-$2"
