# Print lines of an HF repo file matching a regex: grep_hf.py <repo> <type> <file> <regex>
import re, sys
from huggingface_hub import hf_hub_download
p = hf_hub_download(sys.argv[1], sys.argv[3], repo_type=sys.argv[2])
rx = re.compile(sys.argv[4], re.I)
for i, l in enumerate(open(p, encoding="utf-8", errors="replace")):
    if rx.search(l):
        print(i, l.rstrip()[:300])
