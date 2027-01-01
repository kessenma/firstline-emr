# Round 7, stage 2 fix: cactus convert --skip-model-load (needed on the pod? no: it is what round 6 chose)
# writes only checkpoint tensors, so the model's non-persistent buffers (embed scales, rotary inverse
# frequencies, audio softcaps) are missing and the Generator can't bind them. This builds the model
# skeleton with parameters on the meta device (no weight memory) so the buffers get their real values,
# then runs cactus-engine 2.2.2's own converter on just those buffers and merges the files and manifest
# entries into the bundle (same code path `_augment_state_dict_with_model_buffers` would have used).
#
#   PYTHONPATH=<patched cactus pkg parent> python add_buffers.py <bundle dir> <hf-layout source dir (configs)>
import json, shutil, sys, tempfile
from pathlib import Path

import torch
from torch import nn

bundle, src = Path(sys.argv[1]), Path(sys.argv[2])

_orig = nn.Module.register_parameter


def _meta_param(self, name, param):
    _orig(self, name, param)
    if param is not None:
        p = self._parameters[name]
        self._parameters[name] = nn.Parameter(p.to('meta'), requires_grad=p.requires_grad)


from transformers import AutoConfig
from transformers.models.gemma4 import modeling_gemma4 as M

cfg = AutoConfig.from_pretrained(src)
nn.Module.register_parameter = _meta_param
try:
    from transformers.initialization import no_init_weights  # transformers 5
except Exception:
    from transformers.modeling_utils import no_init_weights
with no_init_weights():
    model = M.Gemma4ForConditionalGeneration(cfg)
nn.Module.register_parameter = _orig

bufs = {n: b for n, b in model.named_buffers() if b.device.type != 'meta'}
print(len(bufs), 'buffers')
for n, b in bufs.items():
    print(' ', n, tuple(b.shape), b.dtype, b.flatten()[:3].tolist())


class FakeModel:
    def named_buffers(self):
        return iter(bufs.items())


import cactus.convert.cli as C

orig_load_hf = C._load_hf


def _load_hf(model_id_or_path, device, *, skip_model_load=False):
    cfg2, processor, _ = orig_load_hf(model_id_or_path, device, skip_model_load=True)
    return cfg2, processor, model


C._load_hf = _load_hf
C._load_checkpoint_state_dict = lambda _m: {}
tmp = Path(tempfile.mkdtemp(prefix='cactus_buffers_', dir=bundle.parent))
C.main(['convert', '--model', str(src), '--out', str(tmp / 'out'), '--bits', '4', '--skip-model-load'])
out = tmp / 'out'
wm_new = json.loads((out / 'weights_manifest.json').read_text())
wm = json.loads((bundle / 'weights_manifest.json').read_text())
print('manifest keys', list(wm.keys()) if isinstance(wm, dict) else type(wm))
json.dump(wm_new, open(tmp / 'buffers_manifest.json', 'w'), indent=1)
print('new manifest written to', tmp / 'buffers_manifest.json')
