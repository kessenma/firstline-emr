import sys, os, shutil
from huggingface_hub import hf_hub_download, HfApi
repo, fn = sys.argv[1], sys.argv[2]
dest = os.path.expanduser("~/.hermes/cache/scratch/voice-llm-research/models")
os.makedirs(dest, exist_ok=True)
size = next((s.size for s in HfApi().model_info(repo, files_metadata=True).siblings if s.rfilename == fn), 0) / 1e9
free = shutil.disk_usage("/").free / 1e9
print(f"free before: {free:.1f} GB, file {size:.2f} GB")
if free - size < 14.5:
    print("STOP: would leave under 14.5 GB free"); sys.exit(3)
p = hf_hub_download(repo, fn, local_dir=dest)
print(p)
print(f"free after: {shutil.disk_usage('/').free / 1e9:.1f} GB")
