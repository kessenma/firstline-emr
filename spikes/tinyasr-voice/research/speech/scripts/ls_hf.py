# List files of an HF repo: ls_hf.py <repo> [dataset|model] [prefix]
import sys
from huggingface_hub import HfApi
repo = sys.argv[1]; kind = sys.argv[2] if len(sys.argv) > 2 else "dataset"
pre = sys.argv[3] if len(sys.argv) > 3 else ""
api = HfApi()
n = 0
for f in api.list_repo_tree(repo, repo_type=kind, recursive=True, path_in_repo=pre or None):
    sz = getattr(f, "size", None)
    print(f.path, sz)
    n += 1
    if n > 80: break
