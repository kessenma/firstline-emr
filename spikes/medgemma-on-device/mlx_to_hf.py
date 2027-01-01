# Spike only (round 5). Turns nativ-community/medgemma-2-E4B-it-bf16 (an MLX bf16 copy of
# google/medgemma-2-E4B-it, public) back into the Hugging Face layout that transformers-based
# converters (Cactus, ExecuTorch) read, by inverting mlx-vlm's gemma4 sanitize():
#   - keys: "language_model.model.X" -> "model.language_model.X", other towers get "model." back;
#   - audio convs: MLX [out, kH, kW, in] -> PyTorch [out, in, kH, kW], [out, kW, in] -> [out, in, kW].
# No weight values change (bf16 in, bf16 out). Only used because Google's own repository is gated
# and the account on this Mac hasn't accepted its terms.
#
#   python mlx_to_hf.py <mlx bf16 dir> <out dir>
import json, shutil, sys
from pathlib import Path

from safetensors import safe_open
from safetensors.torch import save_file

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
index = json.loads((src / 'model.safetensors.index.json').read_text())


def hf_key(k: str) -> str:
    if k.startswith('language_model.model.'):
        return 'model.language_model.' + k[len('language_model.model.'):]
    return 'model.' + k


def hf_tensor(k: str, t):
    if 'subsample_conv_projection' in k and k.endswith('conv.weight') and t.ndim == 4:
        return t.permute(0, 3, 1, 2).contiguous()
    if k.endswith('depthwise_conv1d.weight') and t.ndim == 3:
        return t.permute(0, 2, 1).contiguous()
    return t


new_map = {}
for shard in sorted(set(index['weight_map'].values())):
    tensors = {}
    with safe_open(src / shard, framework='pt') as f:
        for k in f.keys():
            nk = hf_key(k)
            tensors[nk] = hf_tensor(k, f.get_tensor(k))
            new_map[nk] = shard
    save_file(tensors, out / shard, metadata={'format': 'pt'})
    print('wrote', shard, len(tensors), flush=True)
    del tensors

(out / 'model.safetensors.index.json').write_text(json.dumps({'metadata': index.get('metadata', {}), 'weight_map': new_map}, indent=1))
for name in ['config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json', 'chat_template.jinja',
             'processor_config.json', 'LICENSE', 'NOTICE', 'PROHIBITED_USE_POLICY.txt']:
    if (src / name).exists():
        shutil.copy(src / name, out / name)
(out / 'MODIFICATIONS.txt').write_text(
    'Keys renamed and two audio conv layouts permuted back from the MLX layout of '
    'nativ-community/medgemma-2-E4B-it-bf16 to the Hugging Face layout, for a local conversion test. '
    'Values unchanged. Not for distribution.\n')
cfg = json.loads((out / 'config.json').read_text())
cfg.pop('quantization', None)
cfg.pop('quantization_config', None)
(out / 'config.json').write_text(json.dumps(cfg, indent=1))
print('done', len(new_map), 'tensors')
