# Round 7 (RunPod): run `cactus convert` (cactus-engine 2.2.2) for MedGemma 2 E4B.
#
# cactus-engine 2.2.2's transpiler registers a Gemma 4 profile only for E2B, and hard-codes E2B's layer
# pattern (full attention every 5th layer: index % 5 == 4; last KV-owning sliding layer 13). MedGemma 2
# E4B (= Gemma 4 E4B layout) has 42 layers, full attention at index % 6 == 5, 18 KV-shared layers, so the
# last KV-owning layers are 22 (sliding) and 23 (full). This wrapper:
#   1. patches those constants in the installed package source (E4B values),
#   2. registers the E2B-it profile for the local model path with full_retention_kv_layers=(22, 23),
#   3. runs `cactus convert <hf dir> <out dir> --bits 4 --skip-model-load`.
#
#   python cactus_e4b.py patch <site-packages dir containing cactus/>
#   python cactus_e4b.py convert <hf dir> <out dir>
import re
import sys
from dataclasses import replace
from pathlib import Path


def patch(root: Path):
    tdir = root / 'cactus' / 'transpiler'
    n = 0
    for f in tdir.rglob('*.py'):
        s = f.read_text()
        t = s.replace('layer_index % 5 == 4', 'layer_index % 6 == 5')
        t = re.sub(r'layer_index == 13\b', 'layer_index == 22', t)
        if f.name == 'component_split_boundaries.py':
            # Gemma 4 component split: E2B hidden size 1536 and per-layer input shape [35, 256]
            t = t.replace('tensor_last_dim(node) == 1536', 'tensor_last_dim(node) == 2560')
            t = t.replace('tensor_last_dim(node) != 1536', 'tensor_last_dim(node) != 2560')
            t = t.replace('[-2:] == [35, 256]', '[-2:] == [42, 256]')
        if f.name == 'constants.py' and f.parent.name == 'Generator' and '"aten.alias.default",' not in t:
            # transformers 5.5.4 exports the final hidden state through aten.alias before lm_head
            t = t.replace('PASS_THROUGH_TARGETS = {\n', 'PASS_THROUGH_TARGETS = {\n    "aten.alias.default",\n')
        if t != s:
            f.write_text(t)
            n += 1
            print('patched', f.relative_to(root))
    left = [str(f) for f in tdir.rglob('*.py') if '% 5 == 4' in f.read_text() or re.search(r'== 13\b', f.read_text())]
    print('files patched:', n, 'left with E2B constants:', left)


def convert(hf_dir: str, out_dir: str):
    from cactus.transpiler.ModelProfiles import profiles as P
    base = P.GEMMA4_E2B_IT_PROFILE
    prof = replace(base, cache_contract=replace(base.cache_contract, full_retention_kv_layers=(22, 23)))
    P.MODEL_ID_MAP[hf_dir] = prof
    print('registered profile', prof.model_profiles, 'for', hf_dir, 'full_retention', prof.cache_contract.full_retention_kv_layers, flush=True)
    from cactus.cli import main
    sys.argv = ['cactus', 'convert', hf_dir, out_dir, '--bits', '4', '--skip-model-load']
    rc = main()
    print('cactus convert exit', rc, flush=True)
    sys.exit(rc or 0)


if __name__ == '__main__':
    if sys.argv[1] == 'patch':
        patch(Path(sys.argv[2]))
    else:
        convert(sys.argv[2], sys.argv[3])
