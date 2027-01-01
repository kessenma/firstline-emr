# List top-level dirs/configs of an HF dataset that match a regex: ls_cfg.py <repo> <regex>
import re, sys
from huggingface_hub import HfApi
api = HfApi()
rx = re.compile(sys.argv[2], re.I)
seen = set()
for f in api.list_repo_tree(sys.argv[1], repo_type="dataset", recursive=False):
    print("top:", f.path)
for f in api.list_repo_tree(sys.argv[1], repo_type="dataset", path_in_repo="data", recursive=False):
    if rx.search(f.path): print(f.path)
