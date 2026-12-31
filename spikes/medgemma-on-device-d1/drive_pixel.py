#!/usr/bin/env python3
"""Spike tooling (on-device-d1.md, never shipped): runs one bench on the Pixel through the test build
(com.fajremr.mgd1) and samples battery temperature, thermal status and charge from the Mac while it
runs. The model and the app must already be on the phone; this pushes bench.json, starts the app,
waits for bench-<label>.meta.json and pulls the results.

  python3 spikes/medgemma-on-device-d1/drive_pixel.py <bench.json> <label>
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

SERIAL = os.environ.get('PIXEL', '64141JEBF06808')
PKG = 'com.fajremr.mgd1'
DIR = f'/sdcard/Android/data/{PKG}/files/medgemma'
OUT = Path(__file__).parent / 'results'


def sh(cmd: str) -> str:
    return subprocess.run(['adb', '-s', SERIAL, 'shell', cmd], capture_output=True, text=True).stdout.strip()


def battery() -> dict:
    out = {}
    for line in sh('dumpsys battery').splitlines():
        k, _, v = line.strip().partition(': ')
        if k in ('level', 'temperature', 'AC powered', 'USB powered', 'status'):
            out[k] = v
    t = out.get('temperature')
    return {'level': int(out.get('level', 0)), 'battery_c': int(t) / 10 if t else None, 'usb': out.get('USB powered'), 'status': out.get('status')}


def thermal() -> str:
    for line in sh('dumpsys thermalservice').splitlines():
        if line.strip().startswith('Thermal Status:'):
            return line.split(':', 1)[1].strip()
    return '?'


def main() -> None:
    bench, label = sys.argv[1], sys.argv[2]
    OUT.mkdir(exist_ok=True)
    subprocess.run(['adb', '-s', SERIAL, 'push', bench, f'{DIR}/bench.json'], check=True, capture_output=True)
    sh(f'rm -f {DIR}/bench-{label}.jsonl {DIR}/bench-{label}.meta.json {DIR}/bench-error.txt')
    since = sh("date '+%m-%d %H:%M:%S.000'")
    sh(f'am force-stop {PKG}')
    t0 = time.time()
    sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    samples = []
    while True:
        time.sleep(10)
        s = {'t': round(time.time() - t0, 1), **battery(), 'thermal': thermal(), 'pid': sh(f'pidof {PKG}'),
             'wake': sh('dumpsys power | grep -m1 mWakefulness=').split('=')[-1]}
        samples.append(s)
        print(json.dumps(s), flush=True)
        if sh(f'ls {DIR}/bench-{label}.meta.json 2>/dev/null'):
            break
        if sh(f'ls {DIR}/bench-error.txt 2>/dev/null'):
            print(sh(f'cat {DIR}/bench-error.txt'))
            break
        if not s['pid'] and time.time() - t0 > 30:
            print('app not running')
            break
        if time.time() - t0 > 3600:
            break
    for f in (f'bench-{label}.jsonl', f'bench-{label}.meta.json'):
        subprocess.run(['adb', '-s', SERIAL, 'pull', f'{DIR}/{f}', str(OUT / f)], capture_output=True)
    log = subprocess.run(['adb', '-s', SERIAL, 'logcat', '-d', '-T', since, '-s', 'ReactNativeJS:W', 'ReactNativeJS:E', 'AndroidRuntime:E'],
                         capture_output=True, text=True).stdout
    (OUT / f'logcat-{label}.txt').write_text(log)
    json.dump({'label': label, 'wall_s': round(time.time() - t0, 1), 'samples': samples}, open(OUT / f'drive-{label}.json', 'w'), indent=1)
    temps = [s['battery_c'] for s in samples if s.get('battery_c') is not None]
    print('battery', min(temps, default=None), '->', max(temps, default=None), 'thermal', sorted({s['thermal'] for s in samples}))


if __name__ == '__main__':
    main()
