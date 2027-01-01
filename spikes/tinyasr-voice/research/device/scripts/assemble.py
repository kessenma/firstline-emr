"""Fill the placeholders of research-device-models.md from partc.md, partd.md, answer.md, rows.md, g42.md."""
import os
import re

S = os.path.expanduser("~/.hermes/cache/scratch/voice-device-models/")
DOC = os.path.expanduser("~/.hermes/notes/voice-tinyasr/research-device-models.md")

rows = open(S + "rows.md").read()
parts = {}
for block in re.split(r"\n(?=### )", rows.strip()):
    title, _, body = block.partition("\n")
    parts[title.strip("# ").strip()] = body.strip()

partc = open(S + "partc.md").read()
partc = partc.replace("%%INCLUDE%%", parts["INCLUDE 0-shot (lenient %)"])
partc = partc.replace("%%BELEBELE%%", parts["Belebele (%)"])
partc = partc.replace("%%EXASIS%%", parts["Extraction, app prompts as they are"])
partc = partc.replace("%%EXL%%", parts["Extraction with the same-language sentence"])
partc = partc.replace("%%G42%%", open(S + "g42.md").read().strip())

doc = open(DOC).read()
doc = doc.replace("%%ANSWER%%", open(S + "answer.md").read().strip())
doc = doc.replace("%%PARTC%%", partc.strip())
doc = doc.replace("%%PARTD%%", open(S + "partd.md").read().strip())
left = re.findall(r"%%[A-Z0-9]+%%", doc)
open(DOC, "w").write(doc)
print("written", len(doc), "chars; placeholders left:", left)
