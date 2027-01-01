# Make the made-up clinical dictation audio from clinical/*.txt with macOS `say`.
# <name>.wav: as spoken; <name>_p.wav: with short pauses after sentences and colons (closer to
# real dictation); <name>_p_noisy.wav: the paused one with pink noise mixed in (~10 dB SNR).
# Synthetic voices: good for "does the word come through", not for accent or real-room accuracy.
import os, subprocess
from eval_fleurs import B
SRC = os.path.join(os.path.dirname(__file__), "clinical")
OUT = f"{B}/clinical"
FF = os.environ.get("FFMPEG", "ffmpeg")
VOICES = {
    "en_ortho1": "Samantha", "en_ortho2": "Eddy (English (US))", "en_anes": "Samantha",
    "en_general": "Flo (English (US))", "de_ortho": "Anna (German (Germany))",
    "de_general": "Eddy (German (Germany))", "es_general": "Eddy (Spanish (Mexico))",
    "fr_general": "Eddy (French (France))",
}
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(SRC):  # the scripts and hotword lists sit next to the audio for the eval scripts
    if f.endswith(".txt"):
        open(f"{OUT}/{f}", "w").write(open(f"{SRC}/{f}").read())

def to16k(src, dst):
    subprocess.run([FF, "-loglevel", "error", "-y", "-i", src, "-ac", "1", "-ar", "16000", "-sample_fmt", "s16", dst], check=True)

for k, voice in VOICES.items():
    text = open(f"{SRC}/{k}.txt").read()
    for suffix, t in (("", text), ("_p", text.replace(". ", ". [[slnc 450]] ").replace(": ", ": [[slnc 300]] "))):
        subprocess.run(["say", "-v", voice, "-o", f"{OUT}/{k}{suffix}.aiff", t], check=True)
        to16k(f"{OUT}/{k}{suffix}.aiff", f"{OUT}/{k}{suffix}.wav")
        subprocess.run([FF, "-loglevel", "error", "-y", "-i", f"{OUT}/{k}{suffix}.wav", "-f", "lavfi", "-i",
                        "anoisesrc=c=pink:a=0.06:r=16000", "-filter_complex",
                        "[0][1]amix=inputs=2:duration=first:normalize=0", "-ac", "1", "-ar", "16000",
                        "-sample_fmt", "s16", f"{OUT}/{k}{suffix}_noisy.wav"], check=True)
    print(k)
