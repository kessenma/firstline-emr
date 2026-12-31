#!/usr/bin/env python3
"""Start the Firstline spike build's MgSpike screen on the Pixel and sample memory, battery and
temperature every ~4 s. Throwaway, adapted from ../medgemma-telehealth-arabic/pixel/drive.py.

  python3 drive.py <tag> <config file in the app's files folder>
"""
import json, os, re, subprocess, sys, time

ADB = [os.path.expanduser("~/Library/Android/sdk/platform-tools/adb"), "-s", "64141JEBF06808"]
PKG = "com.fajremr.mgspike"
EXT = f"/sdcard/Android/data/{PKG}/files"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")
os.makedirs(OUT, exist_ok=True)


def sh(*a, timeout=60):
    return subprocess.run(ADB + ["shell", *a], capture_output=True, text=True, timeout=timeout).stdout


def power():
    s = sh("cat /sys/class/power_supply/battery/current_now /sys/class/power_supply/battery/voltage_now "
           "/sys/class/power_supply/battery/charge_counter /sys/class/power_supply/battery/capacity "
           "/sys/class/power_supply/battery/status /sys/class/power_supply/battery/temp").split("\n")
    d = {}
    try:
        d = {"current_ua": int(s[0]), "voltage_uv": int(s[1]), "charge_uah": int(s[2]), "level": int(s[3]),
             "bstatus": s[4].strip(), "batt_c": int(s[5]) / 10}
    except Exception:
        d = {"raw": s}
    u = sh("cat /sys/class/power_supply/usb/current_now /sys/class/power_supply/usb/voltage_now "
           "/sys/class/power_supply/main-charger/current_now /sys/class/power_supply/main-charger/voltage_now").split()
    try:
        d["usb_w"] = round(int(u[0]) * int(u[1]) / 1e12, 2)
        d["chg_w"] = round(int(u[2]) * int(u[3]) / 1e12, 2)
    except Exception:
        pass
    t = sh("dumpsys", "thermalservice")
    t = t[t.find("Thermal Status:"):t.find("Cached temperatures:")] + t[t.find("Current temperatures from HAL:"):t.find("Current cooling devices")]
    m = re.search(r"Thermal Status:\s*(\d+)", t)
    d["thermal"] = int(m.group(1)) if m else None
    for name, key in [("VIRTUAL-SKIN", "skin_c"), ("G3D", "gpu_c"), ("soc_therm", "soc_c")]:
        m = re.search(r"mValue=([\d.]+), mType=-?\d+, mName=" + name + r",", t)
        if m:
            d[key] = round(float(m.group(1)), 1)
    return d


def meminfo():
    s = sh("dumpsys", "meminfo", PKG)
    d = {}
    m = re.search(r"TOTAL PSS:\s*(\d+)\s+TOTAL RSS:\s*(\d+)", s)
    if m:
        d["pss_kb"], d["rss_kb"] = int(m.group(1)), int(m.group(2))
    for key in ["Native Heap", "Graphics", "EGL mtrack", "GL mtrack"]:
        m = re.search(r"^\s*" + re.escape(key) + r":?\s+(\d+)", s, re.M)
        if m:
            d[key] = int(m.group(1))
    return d


def main():
    tag, config = sys.argv[1], sys.argv[2]
    extras = ["--es", "config", config]
    sh("rm", "-f", f"{EXT}/results-{tag}.jsonl", f"{EXT}/meta-{tag}.json")
    since = sh("date '+%m-%d %H:%M:%S.000'").strip()  # read the log from here; never logcat -c
    rec = {"tag": tag, "extras": extras, "before": power(), "mem_avail": sh("cat /proc/meminfo | head -3")}
    t0 = time.time()
    print(sh("am", "start", "-S", "-W", "-n", f"{PKG}/com.fajremr.mgspike.MgSpikeActivity", *extras), flush=True)
    samples, peak = [], {}
    while time.time() - t0 < 3600:
        done = sh("ls", f"{EXT}/meta-{tag}.json").strip().endswith(".json")
        if done:
            break
        p = sh("pidof", PKG).strip()
        s = power()
        if p:
            s.update(meminfo())
        w = re.search(r"mWakefulness=(\w+)", sh("dumpsys", "power"))
        s["wake"] = w.group(1) if w else None
        s["t"] = round(time.time() - t0, 1)
        s["jobs_done"] = int((sh(f"wc -l < {EXT}/results-{tag}.jsonl 2>/dev/null").strip() or "0"))
        samples.append(s)
        for k, v in s.items():
            if k not in ("t",) and isinstance(v, (int, float)) and k != "current_ua":
                peak[k] = max(peak.get(k, v), v)
        print({k: s.get(k) for k in ["t", "jobs_done", "pss_kb", "Graphics", "level", "current_ua", "usb_w", "chg_w", "skin_c", "gpu_c", "soc_c", "thermal", "wake"]}, flush=True)
        if not p and time.time() - t0 > 30:
            print("process gone", flush=True)
            break
        time.sleep(3)
    rec["wall_s_mac"] = round(time.time() - t0, 1)
    time.sleep(2)
    rec["after"] = power()
    rec["peak"] = peak
    rec["samples"] = samples
    for f in [f"results-{tag}.jsonl", f"meta-{tag}.json"]:
        subprocess.run(ADB + ["pull", f"{EXT}/{f}", f"{OUT}/{f}"], capture_output=True)
    log = subprocess.run(ADB + ["logcat", "-d", "-v", "time", "-T", since, "-s", "MGSPIKE", "ReactNativeJS"], capture_output=True, text=True).stdout
    open(f"{OUT}/logcat-{tag}.txt", "w").write(log[-300000:])
    json.dump(rec, open(f"{OUT}/drive-{tag}.json", "w"), indent=1)
    print(json.dumps({k: rec[k] for k in ["before", "after", "peak", "wall_s_mac"]}, indent=1))


if __name__ == "__main__":
    main()
