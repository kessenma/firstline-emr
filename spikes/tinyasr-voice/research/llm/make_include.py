import os, json, random
import pandas as pd
D = os.path.expanduser("~/.hermes/cache/scratch/voice-llm-research/include")
LANGS = ["Arabic", "Persian", "Turkish", "Urdu", "German", "Spanish", "French"]
HEALTH = {"Medicine", "Biology", "Psychology"}
TOTAL = 100
out = {"langs": {}, "shots": {}}
for lang in LANGS:
    df = pd.read_parquet(f"{D}/{lang}/test-00000-of-00001.parquet").reset_index().rename(columns={"index": "row"})
    df["group"] = "general"
    df.loc[df.subject.isin(HEALTH), "group"] = "health"
    lic = (df.group == "general") & (df.level.isin(["Professional", "License"]) | (df.domain == "Driving License") | (df.domain == "Professional certification"))
    df.loc[lic, "group"] = "licence"
    h = df[df.group == "health"]
    l = df[df.group == "licence"].sample(min(25, int(lic.sum())), random_state=7)
    rest = TOTAL - len(h) - len(l)
    g = df[df.group == "general"].sample(min(rest, int((df.group == "general").sum())), random_state=7)
    sel = pd.concat([h, l, g])
    items = []
    for _, r in sel.iterrows():
        items.append({"id": f"{lang}-{int(r.row)}", "lang": lang, "group": r.group, "subject": r.subject, "level": r.level,
                      "regional_feature": r.regional_feature, "q": r.question,
                      "opts": [r.option_a, r.option_b, r.option_c, r.option_d], "answer": "ABCD"[int(r.answer)]})
    out["langs"][lang] = items
    v = pd.read_parquet(f"{D}/{lang}/validation-00000-of-00001.parquet").head(5)
    out["shots"][lang] = [{"q": r.question, "opts": [r.option_a, r.option_b, r.option_c, r.option_d], "answer": "ABCD"[int(r.answer)]} for _, r in v.iterrows()]
    print(lang, len(items), sel.group.value_counts().to_dict())
json.dump(out, open(os.path.join(os.path.dirname(D), "include_items.json"), "w"), ensure_ascii=False)
