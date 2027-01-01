#!/bin/sh
# Reduced Whisper chain (machine heavily shared): Usage: sh run_chain2b.sh > logs_chain2b.txt 2>&1
cd "$(dirname "$0")"
P=.venv/bin/python
$P eval_fw.py whisper-base models/fw-base mixed,cs forced,auto
$P eval_fw.py whisper-small models/fw-small fleurs forced
$P eval_fw.py whisper-small models/fw-small cs forced,auto,en
$P eval_fw.py whisper-small models/fw-small mixed auto
FW_LANG=ps FW_KEYS=ps_af $P eval_fw.py whisper-small-ps-ft models/ct2-ps-small fleurs forced
FW_LANG=ur FW_KEYS=ur_pk,mixed/ur_ $P eval_fw.py whisper-small-ur-ft models/ct2-ur-small fleurs,mixed forced
echo CHAIN2B DONE
sh run_chain3.sh > logs_chain3.txt 2>&1
