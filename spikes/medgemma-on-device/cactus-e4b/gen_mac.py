# Round 7, stage 2 on this Mac (arm64): cactus-engine 2.2.2's Generator builds the runtime graphs through
# the native Cactus library, which has no x86_64 build, so the RunPod pod (x86_64) stopped after the
# converter and IR simplifier. This runs the rest of `build_transpiled_bundle` exactly as the CLI would,
# on the stage-1 bundle (int4 weights + transpiler_ir/*_simplified.json) from the pod.
#
#   PYTHONPATH=<patched cactus pkg parent> python gen_mac.py <bundle dir>
import sys, time
from dataclasses import replace
from pathlib import Path

MODEL_ID = '/work/medgemma-2-gemma-4-E4B-it'  # the path the pod converted from (same id in the metadata)
bundle = Path(sys.argv[1])

from cactus.transpiler.ModelProfiles import profiles as P
base = P.GEMMA4_E2B_IT_PROFILE
profile = replace(base, cache_contract=replace(base.cache_contract, full_retention_kv_layers=(22, 23)))
P.MODEL_ID_MAP[MODEL_ID] = profile

# Gemma 4 full attention uses "proportional" RoPE (partial_rotary_factor 0.25 of global_head_dim 512):
# transformers zeroes the inverse frequencies past the first 64 angle pairs. cactus-engine 2.2.2's
# generated rope table rotates all 256 pairs. Write the table the way transformers computes it.
import json as _json
import numpy as _np
from cactus.transpiler.Generator.lowerings import lowering_special_ops as _L

_rope = _json.loads((bundle / 'config.json').read_text())['text_config']['rope_parameters']


def _write_gemma4_rope_table(path, max_positions, rotary_dim, theta, table_kind):
    path.parent.mkdir(parents=True, exist_ok=True)
    name = 'full_attention' if '_full_attention_' in path.name else 'sliding_attention'
    partial = float(_rope.get(name, {}).get('partial_rotary_factor', 1.0))
    rope_angles = int(partial * rotary_dim // 2)
    inv_freq = _np.zeros(rotary_dim // 2, dtype=_np.float32)
    inv_freq[:rope_angles] = [1.0 / (float(theta) ** (i / rotary_dim)) for i in range(0, 2 * rope_angles, 2)]
    with path.open('wb') as f:
        _L.write_cactus_tensor_header(f, (max_positions, rotary_dim), 1, max_positions * rotary_dim * 2)
        for start in range(0, max_positions, 1024):
            end = min(start + 1024, max_positions)
            freqs = _np.arange(start, end, dtype=_np.float32)[:, None] * inv_freq[None, :]
            values = _np.concatenate((freqs, freqs), axis=1)
            values = _np.cos(values) if table_kind == 'cos' else _np.sin(values)
            f.write(values.astype(_np.float16).tobytes(order='C'))
    print('rope table', path.name, 'partial', partial, 'rotated pairs', rope_angles, flush=True)


if '--hf-rope' in sys.argv:
    _L.write_gemma4_rope_table = _write_gemma4_rope_table

from cactus.cli.transpiler import resolve_transpile_config, mode_name
from cactus.transpiler.Converter.models import LayerMap
from cactus.transpiler.Generator.generate import generate_bundle

resolved = resolve_transpile_config(MODEL_ID)
assert resolved.profile.cache_contract.full_retention_kv_layers == (22, 23)
ir = bundle / 'transpiler_ir'
maps = {}
for mode in resolved.inference_modes:
    key = 'decoder_full_context' if mode == 'prefill_no_cache' else mode_name(mode)
    maps[key] = LayerMap.model_validate_json((ir / f'output_{mode}_simplified.json').read_text(encoding='utf-8'))
    print('loaded', key, flush=True)
t0 = time.time()
result = generate_bundle(
    maps, bundle, model_profile=resolved.profile, weights_dir=bundle,
    metadata={'model_id': MODEL_ID, 'source_model_id': MODEL_ID, 'input_modalities': ','.join(resolved.modalities),
              'profile_source': resolved.profile_source, 'generic_task': resolved.generic_task,
              'cache_style': resolved.cache_style, 'fusion_groups': ','.join(resolved.profile.fusion_fields)},
    strict=True, allow_unsupported_ops=('--allow' in sys.argv))
print('generate ok' if result.ok else 'generate FAILED', round(time.time() - t0, 1), 's', flush=True)
for w in result.warnings:
    print('warning:', w)
