from huggingface_hub import HfApi
import sys
api = HfApi()
for repo in sys.argv[1:]:
    try:
        info = api.model_info(repo, files_metadata=True)
    except Exception as e:
        print("!!", repo, str(e)[:120]); continue
    print("=====", repo, "gated=", getattr(info, "gated", None), "license=", (info.card_data or {}).get("license") if info.card_data else None)
    for s in info.siblings:
        n = s.rfilename
        if n.endswith((".gguf", ".litertlm", ".task", ".pte", ".safetensors")) or "config.json" == n:
            print(f"  {n}  {(s.size or 0)/1e9:.3f} GB")
