#!/bin/sh
# Whisper family via faster-whisper (CTranslate2 int8, 1 thread). Usage: sh run_chain2.sh > logs_chain2.txt 2>&1
cd "$(dirname "$0")"
P=.venv/bin/python
for s in tiny base small; do
  $P eval_fw.py whisper-$s models/fw-$s fleurs forced,auto
  $P eval_fw.py whisper-$s models/fw-$s mixed,cs forced,auto,en
done
FW_LANG=ps FW_KEYS=ps_af $P eval_fw.py whisper-small-ps-ft models/ct2-ps-small fleurs forced
FW_LANG=ur FW_KEYS=ur_pk,mixed/ur_ $P eval_fw.py whisper-small-ur-ft models/ct2-ur-small fleurs,mixed forced
echo CHAIN2 DONE
