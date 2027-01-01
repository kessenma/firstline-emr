from huggingface_hub import HfApi
import sys
api = HfApi()
authors = sys.argv[1:] or ["ibm-granite"]
for a in authors:
    print("=====", a)
    for m in api.list_models(author=a, sort="created_at", limit=120):
        print(m.created_at.date() if m.created_at else "?", m.id, m.gated if hasattr(m, "gated") else "")
