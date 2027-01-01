#!/bin/sh
# Sequential eval chain (one heavy job at a time). Usage: sh run_chain1.sh > logs_chain1.txt 2>&1
cd "$(dirname "$0")"
P=.venv/bin/python
for s in tiny base small; do
  $P eval_fw.py whisper-$s models/fw-$s fleurs forced,auto
  $P eval_fw.py whisper-$s models/fw-$s mixed,cs forced,auto,en
done
$P eval_sherpa.py omni omniasr-ctc-300m-v2 models/omni300-v2 fleurs,mixed,cs
$P eval_sherpa.py dolphin dolphin-base models/dolphin-base fleurs,mixed,cs
$P eval_sherpa.py dolphin dolphin-small models/dolphin-small fleurs,mixed,cs
echo CHAIN1 DONE
