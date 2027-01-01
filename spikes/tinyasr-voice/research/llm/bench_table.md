| model | GGUF Q4_K_M GB | run | CPU 4 threads: prefill tok/s | CPU 4 threads: decode tok/s | CPU 1 thread: prefill | CPU 1 thread: decode | peak RSS 4-thread bench GB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| llama32-1b | 0.81 | run 1 | 370 | 115 | 108 | 48 | 1.9 |
| llama32-1b | 0.81 | run 2 | 196 | 18 | 30 | 15 | 1.9 |
| gemma4-e2b | 3.18 | run 1 | 281 | 25 | 128 | 14 | 4.9 |
| gemma4-e2b | 3.18 | run 2 | 246 | 17 | 82 | 9 | 4.8 |
| qwen35-0.8b | 0.53 | run 1 | 297 | 79 | 115 | 37 | 1.3 |
| qwen35-2b | 1.28 | run 1 | 201 | 35 | 55 | 23 | 2.8 |
| qwen35-2b | 1.28 | run 2 | 94 | 25 | 35 | 5 | 2.8 |
| qwen35-4b | 2.74 | run 1 | 65 | 23 | 25 | 10 | 5.8 |
| qwen35-4b | 2.74 | run 2 | 27 | 7 | 25 | 10 | 3.6 |
| qwen3-1.7b | 1.11 | run 1 | 71 | 25 | 39 | 17 | 2.5 |
| qwen3-4b-2507 | 2.5 | run 1 | 36 | 10 | 13 | 5 | 5.3 |
| tiny-aya-global | 2.14 | run 1 | 72 | 18 | 24 | 10 | 4.5 |
| phi4-mini | 2.49 | run 1 | 64 | 19 | 16 | 5 | 5.2 |
| smollm3-3b | 1.92 | run 1 | 57 | 4 | 16 | 7 | 4.1 |
| lfm25-1.2b | 0.73 | run 1 | 167 | 49 | 54 | 19 | 1.6 |
| lfm3-1.7b | 1.1 | run 1 | 141 | 43 | 20 | 12 | 2.4 |
| gemma3-1b | 0.81 | run 1 | 265 | 25 | 61 | 12 | 1.5 |
| medgemma15-4b | 2.49 | run 1 | 33 | 12 | 19 | 6 | 3.4 |
