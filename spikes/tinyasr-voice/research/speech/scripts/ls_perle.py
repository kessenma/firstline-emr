# List non-audio files of the Perle code-switch dataset
from huggingface_hub import HfApi
api = HfApi()
for f in api.list_repo_tree("Perle-ai/ASR_Code_Switch", repo_type="dataset", recursive=True):
    if not f.path.endswith(".mp3"):
        print(f.path, getattr(f, "size", None))
