# Print the licence tag of HF repos: lic.py <repo> [<repo> ...]
import sys
from huggingface_hub import HfApi
api = HfApi()
for r in sys.argv[1:]:
    try:
        i = api.model_info(r)
        print(r, [t for t in (i.tags or []) if t.startswith("license")], getattr(i, "card_data", None) and i.card_data.get("license"))
    except Exception as e:
        print(r, "ERR", type(e).__name__)
