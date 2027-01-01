# Download an HF repo snapshot into models/<name>: dl.py <repo> <name> [allow_pattern,...]
# Refuses (exit 1) when the download would leave less than 14 GB free on /.
import sys, os, shutil, fnmatch
from huggingface_hub import snapshot_download, HfApi
repo, name = sys.argv[1], sys.argv[2]
allow = sys.argv[3].split(",") if len(sys.argv) > 3 else None
need = 0
for f in HfApi().list_repo_tree(repo, recursive=True):
    sz = getattr(f, "size", None)
    if sz and (allow is None or any(fnmatch.fnmatch(f.path, a) for a in allow)):
        need += sz
free = shutil.disk_usage("/").free
print(f"need {need/1e9:.2f} GB, free {free/1e9:.2f} GB", file=sys.stderr)
if free - need < 14 * 1024**3:
    print("REFUSED: would leave < 14 GB free", file=sys.stderr); sys.exit(1)
p = snapshot_download(repo, local_dir=os.path.join(os.path.dirname(os.path.abspath(__file__)), "models", name), allow_patterns=allow)
print(p)
