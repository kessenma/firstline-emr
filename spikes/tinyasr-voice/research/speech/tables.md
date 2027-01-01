### FLEURS test, 20 clips per language: WER / CER (%), RTFx = audio seconds per decode second

| engine | en_us | ar_eg | fa_ir | ur_pk | ps_af | RTFx (mean) |
|---|---|---|---|---|---|---|
| dolphin-base · auto | 99.8 / 99.4 | 36.7 / 12.5 | 38.0 / 10.9 | 77.2 / 51.7 | 68.0 / 30.1 | 49.8 |
| dolphin-small · auto | 100.0 / 99.5 | 21.2 / 8.1 | 35.0 / 14.0 | 83.8 / 70.8 | 62.2 / 32.2 | 21.2 |
| omniasr-ctc-300m-v2+arabic-mask · auto |  | 18.0 / 5.1 | 18.2 / 4.4 | 57.9 / 40.4 | 44.4 / 17.4 | 5.8 |
| omniasr-ctc-300m-v2 · auto | 18.9 / 7.4 | 18.2 / 5.2 | 19.0 / 4.4 | 113.4 / 67.1 | 44.4 / 17.6 | 5.7 |
| qwen3-asr-0.6b-int8 · auto-t2 | 4.3 / 2.1 | 22.9 / 7.5 | 62.4 / 51.2 | 164.2 / 99.8 | 161.9 / 94.5 | 5.2 |
| tinyasr · ar:ar |  | 5.8 / 2.2 |  |  |  | 51.9 |
| tinyasr · ar:ar-EG |  | 5.8 / 2.2 |  |  |  | 49.3 |
| tinyasr · en-es-it-pt:en | 9.3 / 5.5 |  |  |  |  | 116.5 |
| tinyasr · en-fa:en | 7.1 / 4.2 |  |  |  |  | 59.2 |
| tinyasr · en-fa:fa |  |  | 7.3 / 1.1 |  |  | 51.7 |
| tinyasr · fa:fa |  |  | 7.9 / 1.9 |  | 99.8 / 122.3 | 31.9 |
| tinyasr · hi-mr-ur:ur |  |  |  | 15.7 / 6.4 | 95.2 / 76.3 | 53.6 |
| whisper-base · auto | 10.9 / 5.3 | 41.8 / 13.4 | 86.5 / 33.5 | 78.1 / 72.7 | 99.4 / 101.6 | 5.2 |
| whisper-base · forced | 10.9 / 5.3 | 41.8 / 13.4 | 86.8 / 29.6 | 49.0 / 22.0 | 99.1 / 95.0 | 7.9 |
| whisper-large-v3-turbo · forced-t4 | 5.0 / 2.8 | 8.5 / 2.2 | 25.6 / 4.8 | 23.4 / 9.4 | 94.7 / 46.0 | 1.1 |
| whisper-small-ps-ft-nots · forced |  |  |  |  | 56.7 / 35.8 | 1.5 |
| whisper-small-ps-ft · forced |  |  |  |  | 76.4 / 65.1 | 2.0 |
| whisper-small-ur-ft-nots · forced |  |  |  | 18.7 / 7.9 |  | 1.0 |
| whisper-small-ur-ft · forced |  |  |  | 19.3 / 8.1 |  | 2.3 |
| whisper-small · forced | 6.6 / 3.3 | 22.4 / 6.8 | 51.1 / 14.3 | 35.5 / 15.6 | 92.1 / 38.2 | 2.1 |
| whisper-tiny · auto | 12.8 / 5.6 | 57.4 / 22.2 | 91.7 / 43.2 | 94.1 / 92.9 | 102.2 / 78.4 | 8.5 |
| whisper-tiny · forced | 12.8 / 5.6 | 56.7 / 19.5 | 86.5 / 37.8 | 62.6 / 28.1 | 105.0 / 109.4 | 13.3 |

### Synthetic code-switch clips (FLEURS English sentence + other-language sentence), 10 per cell: WER English part / WER other part (%)

| engine | fa gap0 | fa gap600 | ar gap0 | ar gap600 | ur gap0 | ur gap600 | tr gap0 | tr gap600 |
|---|---|---|---|---|---|---|---|---|
| dolphin-base · auto | 100.0 / 61.2 | 100.0 / 55.8 | 100.0 / 53.2 | 100.0 / 42.6 | 100.0 / 88.2 | 100.0 / 80.0 | 100.0 / 99.4 | 100.0 / 99.4 |
| dolphin-small · auto | 100.0 / 43.3 | 100.0 / 50.4 | 100.0 / 27.8 | 100.0 / 19.4 | 100.0 / 90.2 | 100.0 / 80.0 | 100.0 / 99.4 | 100.0 / 99.4 |
| omniasr-ctc-300m-v2+arabic-mask · auto | 100.0 / 29.9 | 100.0 / 26.8 | 100.0 / 24.1 | 100.0 / 25.5 | 100.0 / 29.8 | 100.0 / 31.8 |  |  |
| omniasr-ctc-300m-v2 · auto | 90.5 / 29.5 | 89.1 / 27.2 | 89.6 / 23.6 | 89.6 / 24.1 | 91.9 / 32.1 | 89.6 / 33.1 | 74.9 / 33.1 | 73.9 / 33.1 |
| qwen3-asr-0.6b-int8 · auto-t2 | 55.0 / 84.4 | 34.6 / 86.6 | 105.7 / 37.5 | 70.6 / 34.7 | 65.9 / 119.0 | 88.6 / 115.4 | 41.7 / 51.1 | 44.1 / 31.5 |
| tinyasr-seg-lid · ar |  |  | 13.7 / 14.4 | 8.5 / 11.6 |  |  |  |  |
| tinyasr-seg-lid · fa | 19.4 / 10.7 | 10.4 / 11.2 |  |  |  |  |  |  |
| tinyasr-seg-lid · tr |  |  |  |  |  |  | 10.9 / 11.2 | 13.3 / 12.4 |
| tinyasr-seg-lid · ur |  |  |  |  | 9.5 / 35.1 | 7.6 / 39.3 |  |  |
| tinyasr-seg-vad · ar |  |  | 55.9 / 10.2 | 8.5 / 9.3 |  |  |  |  |
| tinyasr-seg-vad · fa | 56.9 / 12.9 | 10.4 / 7.6 |  |  |  |  |  |  |
| tinyasr-seg-vad · tr |  |  |  |  |  |  | 53.6 / 10.1 | 12.8 / 10.7 |
| tinyasr-seg-vad · ur |  |  |  |  | 64.0 / 15.1 | 7.6 / 13.8 |  |  |
| tinyasr · ar:ar |  |  | 100.0 / 9.3 | 100.0 / 9.3 |  |  |  |  |
| tinyasr · en-es-it-pt:en | 19.9 / 100.0 | 11.4 / 100.0 | 42.7 / 100.0 | 6.6 / 100.0 | 41.7 / 100.0 | 5.7 / 100.0 | 23.2 / 100.0 | 7.6 / 100.0 |
| tinyasr · en-fa:en | 20.4 / 100.0 | 20.4 / 100.0 |  |  |  |  |  |  |
| tinyasr · en-fa:fa | 100.0 / 6.2 | 100.0 / 6.7 |  |  |  |  |  |  |
| tinyasr · fa:fa | 78.7 / 8.5 | 73.9 / 6.2 |  |  |  |  |  |  |
| tinyasr · hi-mr-ur:ur |  |  |  |  | 100.0 / 22.0 | 100.0 / 21.6 |  |  |
| tinyasr · tr-az:tr |  |  |  |  |  |  | 91.0 / 8.4 | 91.0 / 8.4 |
| whisper-base · auto | 70.6 / 88.8 | 64.5 / 92.9 | 85.8 / 50.0 | 91.0 / 48.1 | 53.6 / 67.2 | 49.8 / 87.9 | 92.4 / 35.4 | 100.0 / 33.7 |
| whisper-base · en | 20.9 / 102.7 | 23.7 / 100.0 | 47.9 / 102.8 | 28.0 / 113.0 | 13.7 / 100.0 (n=3) | 15.0 / 100.0 (n=2) |  |  |
| whisper-base · forced | 84.4 / 88.8 | 68.7 / 89.3 | 89.6 / 45.8 | 82.9 / 50.0 | 76.8 / 53.4 | 82.9 / 62.0 | 91.9 / 34.8 | 100.0 / 30.9 |
| whisper-large-v3-turbo · auto-t4 | 71.6 / 39.7 | 71.6 / 40.2 | 80.6 / 27.8 | 80.6 / 28.2 | 42.0 / 63.8 (n=4) | 42.0 / 64.6 (n=4) |  |  |
| whisper-small-ur-ft · forced |  |  |  |  | 100.0 / 24.9 | 100.0 / 28.2 |  |  |
| whisper-small · auto | 81.0 / 62.5 | 73.9 / 68.8 | 90.0 / 45.8 | 85.8 / 49.1 | 82.9 / 90.5 | 94.8 / 81.6 | 100.0 / 28.1 | 90.5 / 36.5 |
| whisper-tiny · auto | 95.3 / 92.4 | 107.6 / 91.1 | 83.9 / 54.2 | 86.3 / 55.1 | 54.5 / 88.2 | 53.6 / 91.8 | 85.3 / 47.2 | 85.3 / 49.4 |
| whisper-tiny · en | 34.1 / 100.0 | 29.9 / 106.7 | 67.3 / 110.6 | 82.0 / 104.2 | 25.1 / 100.0 | 28.4 / 101.3 | 48.8 / 108.4 | 47.9 / 107.3 |
| whisper-tiny · forced | 101.9 / 94.6 | 100.0 / 91.1 | 83.9 / 54.2 | 91.0 / 55.1 | 90.5 / 65.6 | 100.0 / 61.6 | 93.4 / 45.5 | 93.4 / 45.5 |

### Real intra-sentence code-switch (Perle-ai/ASR_Code_Switch), 20 clips each: WER all / WER non-English words / English-word recall (%)

| engine | persian_english | egyptian_arabic_english |
|---|---|---|
| dolphin-base · auto | 60.5 / 44.5 / 0.0 | 93.0 / 90.5 / 0.0 |
| dolphin-small · auto | 64.7 / 50.5 / 0.0 | 87.6 / 83.3 / 0.0 |
| omniasr-ctc-300m-v2+arabic-mask · auto | 66.7 / 53.2 / 0.0 | 65.1 / 52.9 / 0.0 |
| omniasr-ctc-300m-v2 · auto | 66.0 / 53.2 / 2.2 | 67.1 / 55.7 / 0.0 |
| qwen3-asr-0.6b-int8 · auto-t2 | 83.8 / 87.7 / 28.1 | 71.5 / 63.8 / 6.5 |
| tinyasr+hot1.5 · ar:ar |  | 16.8 / 10.9 / 67.5 |
| tinyasr+hot1.5 · en-fa:fa | 37.2 / 13.6 / 4.5 |  |
| tinyasr+hot3 · ar:ar |  | 90.9 / 98.6 / 67.5 |
| tinyasr+hot3 · en-fa:fa | 36.6 / 13.6 / 6.7 |  |
| tinyasr+hot5 · ar:ar |  | 185.9 / 156.6 / 64.9 |
| tinyasr+hot5 · en-fa:fa | 30.7 / 14.1 / 28.1 |  |
| tinyasr+hotbig1.5 · ar:ar |  | 38.6 / 19.5 / 6.5 |
| tinyasr+hotbig1.5 · en-fa:fa | 37.2 / 13.6 / 4.5 |  |
| tinyasr+hotbig1 · ar:ar |  | 38.6 / 19.5 / 6.5 |
| tinyasr+hotbig1 · en-fa:fa | 37.2 / 13.6 / 4.5 |  |
| tinyasr-seg-lid · ar |  | 61.4 / 50.7 / 7.8 |
| tinyasr-seg-lid · fa | 43.0 / 32.7 / 31.5 |  |
| tinyasr-seg-vad · ar |  | 52.3 / 36.2 / 1.3 |
| tinyasr-seg-vad · fa | 36.2 / 21.8 / 28.1 |  |
| tinyasr · ar:ar |  | 41.3 / 20.8 / 0.0 |
| tinyasr · ar:ar-EG |  | 40.3 / 19.5 / 0.0 |
| tinyasr · en-es-it-pt:en |  | 92.6 / 100.9 / 31.2 |
| tinyasr · en-fa:en | 83.2 / 100.9 / 64.0 |  |
| tinyasr · en-fa:fa | 37.2 / 13.6 / 4.5 |  |
| tinyasr · fa:fa | 34.3 / 10.9 / 7.9 |  |
| whisper-base · auto | 99.0 / 102.7 / 24.7 | 89.6 / 85.5 / 7.8 |
| whisper-base · forced | 98.1 / 100.5 / 7.9 | 87.2 / 83.7 / 7.8 |
| whisper-small · auto | 71.8 / 71.4 / 29.2 | 75.8 / 66.1 / 3.9 |
| whisper-small · en | 101.3 / 114.5 / 60.7 | 120.5 / 118.1 / 72.7 |
| whisper-small · forced | 71.8 / 71.4 / 29.2 | 74.5 / 66.1 / 1.3 |
| whisper-tiny · auto | 110.4 / 111.4 / 12.4 | 94.6 / 92.3 / 10.4 |
| whisper-tiny · en | 118.8 / 125.5 / 51.7 | 123.2 / 118.1 / 41.6 |
| whisper-tiny · forced | 102.9 / 104.1 / 0.0 | 88.6 / 85.5 / 2.6 |
