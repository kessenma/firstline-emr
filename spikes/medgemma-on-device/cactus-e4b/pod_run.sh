#!/bin/bash
# Round 7 (RunPod pod, x86_64 CPU): MedGemma 2 E4B -> Cactus 4-bit with cactus-engine 2.2.2.
#   bash pod_run.sh setup     # python deps + cactus-engine 2.2.2 python package (patched for E4B)
#   bash pod_run.sh prep      # download public MLX bf16 copy, restore Hugging Face layout
#   bash pod_run.sh convert   # cactus convert --bits 4 --skip-model-load
#   HF_TOKEN=... bash pod_run.sh upload   # private repo (token only in the env of this one command)
# No secrets are written to disk or logs.
set -euo pipefail
W=/work
export HF_HOME=$W/hf PIP_CACHE_DIR=$W/pipcache UV_CACHE_DIR=$W/uvcache CACTUS_TELEMETRY=0 PYTHONUNBUFFERED=1
export HF_HUB_DISABLE_TELEMETRY=1 PYTHONPATH=$W/pylib
HFDIR=$W/medgemma-2-gemma-4-E4B-it
OUT=$W/medgemma-2-e4b-it-cactus
REPO=remoteHaus/medgemma-2-e4b-it-cactus-test
cd $W
case "$1" in
setup)
  python3 -m pip install -q uv
  uv pip install --system -q --index-strategy unsafe-best-match \
    --extra-index-url https://download.pytorch.org/whl/cpu \
    "torch>=2.8,<3" "torchvision>=0.23,<1" "transformers==5.5.4" "scipy>=1.13" "sentencepiece>=0.2" \
    "numpy>=1.26,<3" "huggingface-hub>=1.5,<2" safetensors "Pillow>=11,<12" "protobuf>=4.25,<7" \
    fastapi uvicorn python-multipart hf_transfer psutil
  # cactus-engine 2.2.2 has no x86_64 Linux wheel; its converter is pure Python, so take the package
  # from the manylinux aarch64 wheel (the native engine library in it is unused here).
  python3 - <<'EOF'
import json, urllib.request, zipfile, io, hashlib
d = json.load(urllib.request.urlopen('https://pypi.org/pypi/cactus-engine/2.2.2/json'))
u = [x for x in d['urls'] if 'manylinux' in x['filename']][0]
b = urllib.request.urlopen(u['url']).read()
assert hashlib.sha256(b).hexdigest() == u['digests']['sha256'], 'wheel sha mismatch'
zipfile.ZipFile(io.BytesIO(b)).extractall('/work/pylib')
print('cactus-engine wheel', u['filename'], u['digests']['sha256'])
EOF
  python3 $W/cactus_e4b.py patch $W/pylib
  python3 -c "import cactus, torch, transformers; print('cactus', cactus.__version__, 'torch', torch.__version__, 'transformers', transformers.__version__)"
  ;;
prep)
  HF_HUB_ENABLE_HF_TRANSFER=1 hf download nativ-community/medgemma-2-E4B-it-bf16 --local-dir $W/mlx-bf16
  python3 - <<'EOF'
from huggingface_hub import HfApi
i = HfApi().model_info('nativ-community/medgemma-2-E4B-it-bf16')
print('source revision', i.sha)
EOF
  python3 $W/mlx_to_hf.py $W/mlx-bf16 $HFDIR
  rm -rf $W/mlx-bf16 $W/hf
  ls -la $HFDIR; df -h $W
  ;;
convert)
  date -u; python3 $W/cactus_e4b.py convert $HFDIR $OUT; date -u; cat /sys/fs/cgroup/memory.peak || true
  du -sh $OUT; find $OUT -maxdepth 2 | head -50
  ;;
zip)
  # one stored (uncompressed) zip, the layout Cactus-Compute publishes (weights/<name>-int4.zip)
  python3 - <<'EOF'
import hashlib, os, zipfile
from pathlib import Path
src = Path('/work/medgemma-2-e4b-it-cactus'); z = Path('/work/medgemma-2-e4b-it-cactus-int4.zip')
with zipfile.ZipFile(z, 'w', zipfile.ZIP_STORED, allowZip64=True) as zf:
    for p in sorted(src.rglob('*')):
        if p.is_file():
            zf.write(p, p.relative_to(src))
h = hashlib.sha256()
with open(z, 'rb') as f:
    for b in iter(lambda: f.read(1 << 24), b''):
        h.update(b)
print('zip', z.stat().st_size, h.hexdigest())
EOF
  ;;
upload)
  python3 - <<'EOF'
import os
from huggingface_hub import HfApi
api = HfApi(token=os.environ['HF_TOKEN'])
repo = 'remoteHaus/medgemma-2-e4b-it-cactus-test'
api.create_repo(repo, private=True, exist_ok=True, repo_type='model')
assert api.model_info(repo).private, 'repo is not private'
api.upload_file(path_or_fileobj='/work/medgemma-2-e4b-it-cactus-int4.zip',
                path_in_repo='weights/medgemma-2-e4b-it-cactus-int4.zip', repo_id=repo,
                commit_message='MedGemma 2 E4B in Cactus format (cactus-engine 2.2.2, int4 RTN), test build')
print('uploaded; private =', api.model_info(repo).private)
EOF
  ;;
esac
echo "STAGE $1 DONE"
