# List HF models by author or search: ls_models.py <author|-> [search]
import sys
from huggingface_hub import HfApi
api = HfApi()
author = None if sys.argv[1] == "-" else sys.argv[1]
search = sys.argv[2] if len(sys.argv) > 2 else None
for m in api.list_models(author=author, search=search, sort="downloads", limit=40):
    print(m.id, m.downloads, m.pipeline_tag, getattr(m, "library_name", None))
