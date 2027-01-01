# Search HF datasets: ls_datasets.py <search>
import sys
from huggingface_hub import HfApi
for d in HfApi().list_datasets(search=sys.argv[1], sort="downloads", limit=40):
    print(d.id, d.downloads, [t for t in (d.tags or []) if t.startswith(("task_categories", "language:", "license", "modality"))][:6])
