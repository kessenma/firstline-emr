# List all files of facebook/mms-1b-all matching a regex: ls_mms.py <regex>
import re, sys
from huggingface_hub import HfApi
rx = re.compile(sys.argv[1])
for f in HfApi().list_repo_tree("facebook/mms-1b-all", recursive=True):
    if rx.search(f.path): print(f.path, getattr(f, "size", None))
