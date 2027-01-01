import os, json
from huggingface_hub import HfApi, hf_hub_download
import pandas as pd
api = HfApi()
files = api.list_repo_files("facebook/belebele", repo_type="dataset")
want = ["pbt_Arab", "pes_Arab", "urd_Arab", "arb_Arab", "prs_Arab"]
print([f for f in files if any(w in f for w in want)])
OUT = os.path.expanduser("~/.hermes/cache/scratch/voice-llm-research")
items = {}
for w in want:
    fs = [f for f in files if w in f and (f.endswith(".parquet") or f.endswith(".jsonl"))]
    if not fs:
        print("missing", w); continue
    p = hf_hub_download("facebook/belebele", fs[0], repo_type="dataset", local_dir=os.path.join(OUT, "belebele"))
    df = pd.read_parquet(p) if p.endswith(".parquet") else pd.read_json(p, lines=True)
    print(w, len(df), list(df.columns))
    df = df.sample(80, random_state=11)
    items[w] = [{"id": f"{w}-{i}", "lang": w, "passage": r.flores_passage, "q": r.question,
                 "opts": [r.mc_answer1, r.mc_answer2, r.mc_answer3, r.mc_answer4],
                 "answer": "ABCD"[int(r.correct_answer_num) - 1]} for i, r in df.iterrows()]
json.dump(items, open(os.path.join(OUT, "belebele_items.json"), "w"), ensure_ascii=False)
