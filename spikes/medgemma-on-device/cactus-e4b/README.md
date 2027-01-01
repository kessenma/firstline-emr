# MedGemma 2 E4B to Cactus format (round 7, spike only; the result is unusable)

cactus-engine 2.2.2 supports Gemma 4 E2B only. These are the patches that made an E4B conversion run
on a rented RunPod CPU machine (16 vCPU, 128 GB RAM, about 19 minutes, about $0.29):

- `cactus_e4b.py`: registers a profile for E4B (42 layers, full attention every sixth layer, KV
  layers 22/23, hidden size 2560, per-layer inputs [42, 256]) and lowers `aten.alias`.
- `add_buffers.py`: writes the 21 non-persistent buffers that `--skip-model-load` drops.
- `gen_mac.py`: the generator step on an arm64 Mac (the native library has no x86_64 build), with
  transformers-style partial RoPE.
- `pod_run.sh`: setup, the layout rebuild (`../mlx_to_hf.py`) and `cactus convert --bits 4`.

The bundle loads and generates, but the text is nonsense ("As in the end in in in …"). It was
stopped after 3 of the 20 Arabic cases. The output is in the private repository
`remoteHaus/medgemma-2-e4b-it-cactus-test`. See
[on-device-e4b.md](../../../docs/features/medgemma/research/on-device-e4b.md#rounds-6-and-7-images-mirage-and-medgemma-in-cactus-format-od28od36).
