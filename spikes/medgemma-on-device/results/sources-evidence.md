## Sources

[1] https://github.com/google-ai-edge/LiteRT-LM — LiteRT-LM README (v0.21.0)
    > "Cross-Platform Support: Android, iOS, Web, Desktop, and IoT (e.g. Raspberry Pi)."
    > "LiteRT-LM powers on-device GenAI experiences in Chrome, Chromebook Plus, Pixel Watch, and more."
    > "Swift | 🚀 Early Preview | Native iOS & macOS"
    > "Differential Model Updates & Constrained Decoding"
[2] https://developers.google.com/edge/litert-lm/models/medgemma-2 — MedGemma 2 on LiteRT-LM (Google AI Edge)
    > "deploy MedGemma 2 E4B directly on client devices across mobile, desktop, and web within ~4-5 GB of active RAM"
    > "12 GB+ of total RAM (leaving headroom for the OS and host app)"
    > "packages the quantized Gemma 4 E4B language backbone, vision and audio encoders, tokenizer, and Jinja chat/tool-calling template into a single portable artifact"
    > "Requires LiteRT-LM >= 0.20.1"
    > "Base Architecture Gemma 4 E4B"
    > "Download Size 4.69 GB"
    > "Hardware-Accelerated Edge Footprint: Mixed-precision INT4/INT8"
[3] https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm — MedGemma 2 E4B LiteRT-LM model card
    > "iPhone 17 Pro | GPU | 1,433 | 21.7"
    > "S26 Ultra | GPU | 1,138 | 17.2"
    > "These fields primarily record CPU memory only."
    > "To access MedGemma 2 E4B on Hugging Face, you're required to review and agree"
    > "LiteRT-LM provides developer building blocks for both prototyping with pre-converted checkpoints and custom domain adaptation for health AI developers"
[4] https://developers.google.com/health-ai-developer-foundations/medgemma/get-started — Get started with MedGemma 2
    > "optimized for 12 GB+ devices, like a Pixel 11 Pro or Samsung Galaxy S26"
    > "MedGemma 2 comes in two 16-bit"
[5] https://developers.google.com/health-ai-developer-foundations/terms — HAI-DEF terms of use
    > "You must provide all third party recipients of HAI-DEF or Model Derivatives a copy of this Agreement."
    > "HAI-DEF is provided under and subject to the Health AI Developer Foundations Terms of Use"
    > "You must, when applicable, seek Health Regulatory Authorization from the"
    > "All Distributions (other than through a Hosted Service) must be accompanied"
    > "You must include the use restrictions in Section 3.2 as an enforceable"
    > "You may reproduce or Distribute copies of HAI-DEF or Model Derivatives if you"
    > "for the restricted uses described in the Health AI Developer Foundations"
    > "Model Derivatives " means (i) all modifications to HAI-DEF, (ii) all works based on HAI-DEF"
    > "You may reproduce or Distribute copies of HAI-DEF or Model Derivatives if you meet all of the following conditions"
    > "You must cause any modified files to carry prominent notices stating that you modified the files."
    > "Nothing in this Agreement grants you any rights to use Google's trademarks, trade names, logos or to otherwise suggest endorsement or misrepresent the relationship between you and Google."
    > "regardless of the source that you obtained it from"
    > "You may add your own intellectual property statement to your modifications"
    > "Outputs are not deemed Model Derivatives."
[6] https://github.com/hung-yueh/react-native-litert-lm — react-native-litert-lm README
    > "Models over ~2 GB need Extended Virtual Addressing or iOS caps virtual memory at ~2 GB and Jetsam kills the app."
    > "Minimum platform | RN 0.81, Nitro Modules 0.37, iOS 15.1, Android API 26"
    > "An interrupted download continues where it stopped, and an optional sha256 is checked before the file is used."
    > "pod install, which expo prebuild runs for you, also downloads the engine's iOS framework (100 MB) into node_modules."
    > "Bare React Native — on iOS, run cd ios && pod install."
[7] https://registry.npmjs.org/react-native-litert-lm — react-native-litert-lm on npm
    > "{"expo": {"optional": true}, "react": {"optional": true}"
[8] https://github.com/mybigday/llama.rn — llama.rn README
    > "Starting with v0.10, llama.rn requires React Native's New Architecture."
    > "Qualcomm Adreno 700+ devices are currently supported & tested"
    > "GBNF and JSON schema support for structured, constrained output generation"
    > "Metal (iOS), Hexagon NPU (Android, Experimental) for on-device inference"
[9] https://docs.swmansion.com/react-native-executorch/docs/fundamentals/supported-models — React Native ExecuTorch supported models
    > "Google Gemma 4 E2B generative language model."
    > "Every model below ships pre-exported in the models registry and downloads on first use."
[10] https://github.com/mlc-ai/mlc-llm — MLC LLM README
    > "OpenCL on Adreno GPU"
[11] https://huggingface.co/api/models?search=mlc%20medgemma&limit=8 — Hugging Face search: mlc medgemma
[12] https://huggingface.co/api/models?search=medgemma%20executorch&limit=8 — Hugging Face search: medgemma executorch
[13] https://ai.google.dev/edge/mediapipe/solutions/genai/llm_inference — MediaPipe LLM Inference (now forwards to LiteRT-LM)
[14] https://huggingface.co/ggml-org/medgemma-2-E4B-it-GGUF — ggml-org MedGemma 2 E4B GGUF
[15] https://developers.google.com/edge/litert-lm/swift — LiteRT-LM Swift API
    > "GPU acceleration (via Metal) are fully supported"
[16] https://developers.google.com/edge/litert-lm/android — LiteRT-LM Kotlin API
    > "implementation ( "com.google.ai.edge.litertlm:litertlm-android:latest.release" )"
    > "The Kotlin API of LiteRT-LM for Android and JVM"
[17] https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.kernel.increased-memory-limit — Apple: increased memory limit entitlement
    > "If you use this entitlement, make sure your app still behaves correctly if additional memory isn’t available."
    > "An increased memory limit is only available on some device models."
[18] https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.kernel.extended-virtual-addressing — Apple: extended virtual addressing entitlement
    > "Use this entitlement if your app has specific needs that require a larger addressable space."
[19] https://developer.apple.com/documentation/os/os_proc_available_memory — Apple: os_proc_available_memory
    > "The returned value corresponds to the current memory limit minus the memory footprint of your app at the time of the function call."
[20] https://en.wikipedia.org/wiki/List_of_iPhone_models — Wikipedia: List of iPhone models
    > "iPhone 17 Pro / 17 Pro Max"
[21] https://store.google.com/product/pixel_9a_specs — Pixel 9a tech specs
    > "128 GB / 8 GB RAM"
    > "Typical 5100 mAh (minimum 5000 mAh)"
[22] https://ai.google.dev/gemma/docs/core/model_card_4 — Gemma 4 model card
    > "maintains multilingual support in over 140 languages"
    > "Vocabulary Size 262K"
[23] https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work — WorkManager: define work requests
    > "setRequiresCharging ( true )"
[24] https://developer.apple.com/documentation/backgroundtasks/bgprocessingtaskrequest/requiresexternalpower — Apple: BGProcessingTaskRequest.requiresExternalPower
    > "A Boolean specifying if the processing task requires a device connected to power."
[25] https://developer.android.com/reference/android/os/PowerManager — Android PowerManager
    > "Thermal status code: Moderate throttling where UX is not largely impacted."
[26] https://github.com/kesha-antonov/react-native-background-downloader — react-native-background-downloader README
    > "Full pause and resume support on both iOS and Android"
[27] https://github.com/google-ai-edge/LiteRT-LM/blob/main/LICENSE — LiteRT-LM licence (Apache 2.0)
    > "Apache License Version 2.0, January 2004"
[28] https://registry.npmjs.org/llama.rn — llama.rn on npm
[29] https://registry.npmjs.org/react-native-executorch — react-native-executorch on npm
[30] https://developer.apple.com/help/app-store-connect/reference/app-uploads/maximum-build-file-sizes — Apple: maximum build file sizes
    > "you can use Background Assets to host larger assets that are managed separately from your build"
    > "Maximum uncompressed app size"
[31] https://developer.apple.com/help/app-store-connect/manage-asset-packs/overview-of-apple-hosted-asset-packs — Apple: overview of Apple-hosted asset packs
    > "Apps targeting iOS 26, iPadOS 26, macOS 26, tvOS 26, and visionOS 26 and later can use Managed Background Assets."
    > "apps distributed through TestFlight and the App Store can use Apple-Hosted Background Assets, and Apple will host the content on your behalf"
[32] https://developer.apple.com/help/app-store-connect/reference/app-uploads/apple-hosted-asset-pack-size-limits — Apple: Apple-hosted asset pack size limits
    > "There are limits on the amount of storage used by Apple-hosted asset packs"
[33] https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview — Apple: TestFlight overview
    > "internal testers (up to 100 App Store Connect users with access to your content)"
    > "If you invite external testers, your beta build may require review."
    > "You can test a build for up to 90 days."
[34] https://developer.apple.com/help/account/reference/supported-capabilities-ios — Apple: supported capabilities (iOS)
    > "Extended Virtual Addressing"
[35] https://developer.android.com/google/play/on-device-ai — Android: Play for On-device AI (beta)
    > "Individual AI packs can be up to 1.5GB, based on their compressed download"
    > "The maximum cumulative app size of any version of your app generated"
[36] https://github.com/google-ai-edge/LiteRT-LM/releases/tag/v0.21.0 — LiteRT-LM v0.21.0 release assets
    > "CLiteRTLM.xcframework.zip size 100604215 bytes"
    > "CLiteRTLM.xcframework.zip 100604215 https://github.com/google-ai-edge/LiteRT-LM/releases/download/v0.21.0/CLiteRTLM.xcframework.zip"
[37] https://github.com/google-ai-edge/LiteRT-LM/blob/v0.21.0/Package.swift — LiteRT-LM Package.swift (v0.21.0)
    > "The Prebuilt Binary Target for iOS (Official Stable Release)"
[38] https://github.com/google-ai-edge/LiteRT-LM/blob/v0.21.0/swift/Config.swift — LiteRT-LM swift/Config.swift (v0.21.0)
    > "the engine chooses its default backend: CPU on"
[39] https://api.github.com/repos/hung-yueh/react-native-litert-lm — GitHub API: react-native-litert-lm repository
    > "stargazers_count 68 forks_count 19 pushed_at 2026-12-31T08:21:43Z license MIT"
[40] https://api.github.com/repos/hung-yueh/react-native-litert-lm/contributors — GitHub API: react-native-litert-lm contributors
    > "hung-yueh 162 contributions ; john-rocky 13 contributions"
[41] https://api.npmjs.org/downloads/point/last-month/react-native-litert-lm — npm downloads: react-native-litert-lm (Dec 2026)
    > "downloads 10029 start 2026-12-01 end 2026-12-30"
[42] https://api.npmjs.org/downloads/point/last-month/llama.rn — npm downloads: llama.rn (Dec 2026)
    > "downloads 368949 start 2026-12-01 end 2026-12-30"
[43] https://api.github.com/repos/mybigday/llama.rn — GitHub API: llama.rn repository
    > "stargazers_count 1095 forks_count 143 pushed_at 2026-12-31T10:01:34Z license MIT"
[44] https://unpkg.com/llama.rn@0.13.1/vendor/VERSIONS — llama.rn 0.13.1 vendor/VERSIONS
    > "llama.rn 0.13.1 vendors llama.cpp: LLAMA_CPP_REF=b13679"
[45] https://github.com/ml-explore/mlx-swift/blob/main/Source/MLX/Documentation.docc/troubleshooting.md — mlx-swift troubleshooting
    > "It isn't possible to use the iOS simulator for developing MLX applications"
[46] https://github.com/ml-explore/mlx-swift-lm/blob/main/Libraries/MLXLLM/LLMModelFactory.swift — mlx-swift-lm LLMModelFactory.swift
    > ""gemma4": create(Gemma4Configuration.self, Gemma4Model.init),"
[47] https://api.github.com/repos/ml-explore/mlx-swift-lm — GitHub API: mlx-swift-lm repository
    > "stargazers_count 917 pushed_at 2026-12-23T12:37:38Z license MIT"
[48] https://huggingface.co/nativ-community/medgemma-2-E4B-it-4bit — nativ-community MedGemma 2 E4B MLX 4-bit
    > "| Weight storage | **5.16 GB** |"
    > "for developing health AI applications locally on Apple silicon"
    > "See [NOTICE](NOTICE) and the [modification notice](MODIFICATIONS.txt) for attribution and conversion provenance."
[49] https://huggingface.co/Xylolabs/medgemma-2-E4B-it-MLX-4bit/blob/main/BENCHMARKS.md — Xylolabs MedGemma 2 E4B MLX benchmarks
    > "| **Xylolabs MLX 4-bit** | 5.14 GB | 5138503188 | 0.0358 | 0.0356 | 0.0360 | 94.39% |"
    > "| nativ-community MLX 4-bit | 5.16 GB | 5155278977 | 0.1874 | 0.1623 | 0.2100 | 87.74% |"
[50] https://github.com/john-rocky/apple-silicon-llm-bench — apple-silicon-llm-bench README
    > "It compares MLX Swift, llama.cpp, LiteRT-LM, Cactus, Core ML and Apple Core AI"
    > "LiteRT-LM fell from 57.1 tok/s to 35.4 and MLX's 4-bit PTQ build from 45.7 to 25.1"
    > "Session 7/27, llama.cpp, Q4_K_M: 38.8 tok/s, 191 MB mmap, GSM8K 76%"
    > "Session 7/28, LiteRT-LM, wNa8o8 QAT: 61.1 tok/s, 497 MB, GSM8K 86%"
    > "Session 7/28, MLX Swift, PTQ 4-bit: 49.1 tok/s, 3,010 MB, GSM8K 84%"
[51] https://github.com/john-rocky/apple-silicon-llm-bench/blob/main/docs/results-iphone.md — apple-silicon-llm-bench iPhone 17 Pro results
    > "uses ~6× less memory (497 vs 3,010 MB median footprint"
    > "it pulls ~2× any other build's average power (9.8 W), hits the thermal ceiling hardest, and keeps the least of its burst rate under sustained load"
    > "on it **LiteRT leads iPhone"
    > "so these J/tok figures don't rank the runtimes"
    > "(LiteRT 0.147 vs MLX 0.182)"
[52] https://developers.googleblog.com/bringing-health-ai-to-the-edge-with-medgemma-2 — Google: Bringing health AI to the edge with MedGemma 2
    > "explore a technical developer demonstration of MedGemma 2 E4B right away on your mobile device through Google AI Edge Gallery"
    > "you can deploy across Android (Kotlin), iOS (Swift), Desktop (Python and C++ on macOS, Windows, and Linux), and Web (WASM)"
[53] https://github.com/google-ai-edge/gallery — Google AI Edge Gallery README
    > "Check OS Requirement**: Android 12 and up, and iOS 17 and up."
[54] https://www.hetzner.com/cloud/cost-optimized — Hetzner Cloud cost-optimized servers
    > "Cloud servers located in the EU include at least 20 TB of included traffic."
    > "CAX11 not available 2 Ampere® 4 GB 40 GB NVMe"
[55] https://www.hetzner.com/storage/object-storage — Hetzner Object Storage
    > "This base price includes 1 TB of storage (up to 744 TB-hours) and 1 TB of egress traffic."
    > "Egress traffic: € 1.0000 per hour, excl. VAT per TB."
    > "We charge a base price of € 6.49 per month, excl. VAT per month for using Object Storage."
[56] https://www.hetzner.com/storage/storage-box — Hetzner Storage Box
    > "Concurrent connections 10 10 10 10"
    > "Traffic Unlimited Free Internal Traffic"
    > "BX11 Type max/mo. € 3.20 per month"
[57] https://developers.cloudflare.com/r2/pricing — Cloudflare R2 pricing
    > "There are no charges for egress for any storage class."
    > "New pay-as-you-go subscriptions: If you subscribe or re-subscribe on or after January 1, 2027, you pay $0.0185 / GB-month from the start."
    > "Storage 10 GB-month / month Class A Operations 1 million requests / month Class B Operations 10 million requests / month"
[58] https://developers.cloudflare.com/r2/api/s3/presigned-urls — Cloudflare R2 presigned URLs
    > "Expiry : Timeout from 1 second to 7 days (604,800 seconds)"
[59] https://developers.cloudflare.com/r2/buckets/public-buckets — Cloudflare R2 public buckets
    > "This endpoint is intended for non-production traffic."
[60] https://huggingface.co/unsloth/medgemma-2-E4B-it-GGUF — unsloth MedGemma 2 E4B GGUF
    > "Not for clinical use. This model is not intended to be used for clinical diagnosis"
    > "Use is subject to the Health AI Developer Foundations terms of use"
[61] https://huggingface.co/nativ-community/medgemma-2-E4B-it-4bit/blob/main/MODIFICATIONS.txt — nativ-community MODIFICATIONS.txt
    > "Changes: MLX tensor naming and layout; BF16 storage and MLX sharding. affine weight quantization, 4 bits, group size 64"
[62] https://huggingface.co/Xylolabs/medgemma-2-E4B-it-MLX-4bit — Xylolabs MedGemma 2 E4B MLX 4-bit
    > "The use restrictions in Section 3.2 of the terms, including the [Prohibited Use Policy](PROHIBITED_USE_POLICY.md), apply to everyone who uses or redistributes them."
    > "Vision and audio encoder weights remain in BF16."
[63] https://huggingface.co/docs/hub/rate-limits — Hugging Face Hub rate limits
    > "Anonymous user (per IP address) | 500 * | 3,000 * | 100 *"
    > "All values are defined over 5-minute windows"
    > "Resolve requests are heavily used by the community, and since we optimize our infrastructure to serve them with maximum efficiency, the rate limits for Resolvers are the highest."
[64] https://huggingface.co/docs/hub/storage-limits — Hugging Face storage limits
    > "significant volumes of **free storage space for public repositories**"
    > "Beyond the first few gigabytes, please use this resource responsibly by uploading content that offers genuine value to other users."
    > "| Free user or org | Best-effort* | 100GB |"
[65] https://huggingface.co/docs/hub/models-gated — Hugging Face gated models
    > "As a user, if you want to use a gated model, you will need to request access to it. This means that you must be logged in to a Hugging Face user account."
    > "By default, access to the model is automatically granted to the user when requesting it."
    > "To download files from a gated model you’ll need to be authenticated."
[66] https://huggingface.co/google/medgemma-2-E4B-it — google/medgemma-2-E4B-it
    > "You need to agree to share your Hugging Face information to access this model"
[67] https://github.com/petrukha-ivan/mlx-swift-structured — mlx-swift-structured README
    > "Structured is a Swift library for structured output generation using constrained decoding. It's built on top of the"
    > "You can use JSON Schema to describe the desired output"
[68] https://www.hetzner.com/cloud/block-storage — Hetzner Cloud Volumes (block storage) pricing
    > "Expand your cloud instance with high-availability SSD block storage for"
    > "€ 0.0572, excl. VAT"
[69] https://docs.hetzner.com/cloud/volumes/overview — Hetzner Docs: Volumes overview
    > "They can have a storage capacity of 10 GB to 10 TB and you can select the desired size in 1 GB increments."
    > "every block of data is stored on three different physical servers"
[70] https://github.com/kessenma/rag-mobile/commits/main — kessenma/rag-mobile commit history
    > "c0bfbdb 2025-09-22 get off expo, add in re animated, try to setup babylon"
    > "787bdb8 2025-11-06 fix the llm loading error via loading the ios 18.6 emulator instead of 17.3"
    > "01ec956 2025-11-28 got safe tensor formats to work"
    > "get executorch chatting working, getting ET RAG working, got ET document embedding working"
    > "3243806 2026-03-04 add in model + ai provider logos + lots of UX updates"
[71] https://github.com/cactus-compute/cactus — Cactus README (main)
    > "The earlier general inference SDK is now"
    > "including the prebuilt runtime binaries"
    > "The current adapter supports Nemotron-H CQ checkpoints."
[72] https://github.com/cactus-compute/cactus-react-native — cactus-react-native repository (GitHub API)
    > "archived: True pushed_at: 2026-04-19T03:05:37Z"
[73] https://github.com/cactus-compute/jacobi — Jacobi README (formerly the Cactus engine)
    > "This repository has transitioned from the Cactus inference engine to full machine learning training in Rust"
[74] https://huggingface.co/Cactus-Compute/gemma-4-E4B-it — Cactus-Compute gemma-4-E4B-it
    > "gemma-4-e4b-it-int4-apple.zip weights/gemma-4-e4b-it-int4.zip lastModified 2026-04-18"
[75] https://github.com/pytorch/executorch/blob/main/examples/models/gemma4/README.md — ExecuTorch: Gemma 4 on ExecuTorch
    > "Variants: E2B (2B params) and E4B (4B params)."
    > "| `gemma4.pte` | 6.1 GB | 4-bit, audio-only | Default — fastest |"
    > "Default context length: 1024 tokens"
[76] https://github.com/pytorch/executorch/blob/main/examples/models/gemma4/export_gemma4.py — ExecuTorch export_gemma4.py
    > "config=config, checkpoint_path=checkpoint_path, dtype=torch.float32"
[77] https://huggingface.co/software-mansion/gemma-4-E2B-it-text-ExecuTorch — software-mansion gemma-4-E2B-it-text-ExecuTorch
    > "These files are published for the **ExecuTorch v1.4.1** runtime. ExecuTorch"
    > "gives no forward compatibility guarantee, so an older runtime may fail to load"
[78] https://github.com/software-mansion/react-native-executorch/blob/main/docs/docs/04-benchmarks/measured.json — React Native ExecuTorch measured benchmarks
    > ""model": "gemma4-e2-b", "backend": "mlx", "precision": "int4", "device": "iphone17", "medianMs": 1834.95, "meanMs": 1851.91, "tokensPerSecond": 34.9, "ttftMs": 111, "peakMb": 534"
    > ""model": "gemma4-e2-b", "backend": "xnnpack", "precision": "8da4w", "device": "iphone17", "medianMs": 6377.98, "meanMs": 6280.15, "tokensPerSecond": 10, "ttftMs": 256, "peakMb": 1934"
[79] https://github.com/software-mansion/react-native-executorch/blob/main/docs/docs/02-extensions/natural-language/02-llm-chat-and-generation.md — React Native ExecuTorch: LLM chat and generation
    > "to restrict which tokens the model can generate. To generate JSON with the structure your app expects, use"
[80] https://github.com/software-mansion-labs/executorch-export-recipes/blob/main/exporter_models/gemma4/NOTES.md — executorch-export-recipes gemma4 notes
    > "Without it E2B (~5B params) materializes in fp32"
    > "the PyPI wheel produces an MLX payload the"
    > "This model has **no Core ML export and is not expected to get one.**"
[81] https://github.com/software-mansion/react-native-executorch — React Native ExecuTorch README
    > "React Native 0.83+"
[82] https://github.com/pytorch/executorch/blob/main/backends/mlx/examples/llm/README.md — ExecuTorch MLX delegate LLM example
    > "Gemma 4 support is currently validated for the text-only path using"
[83] https://github.com/cactus-compute/jacobi/blob/v2.2.2/bindings/swift/README.md — Cactus engine v2.2.2 Swift bindings
    > "C module map import of `cactus_engine.h`. Works on iOS and macOS."
[84] https://cactuscompute.com/blog/mirage — Cactus: Mirage, a small vision model
    > "Mirage has 51.3 million parameters and fits in about 22 MB using our 2-bit Cactus Quants."
    > "taking 74 ms end to end on a Samsung Galaxy S26 NPU or 107 ms on its CPU"
[85] https://huggingface.co/Cactus-Compute/mirage — Cactus-Compute/mirage model card
    > "pipeline_tag: image-text-to-text
license: apache-2.0"
[86] https://challenge.isic-archive.com/data — ISIC Challenge datasets
[87] https://huggingface.co/datasets/alkzar90/NIH-Chest-X-ray-dataset — NIH ChestX-ray14 (Hugging Face copy, dataset card)
    > "There are no restrictions on the use of the NIH chest x-ray images."
[88] https://huggingface.co/datasets/BoKelvin/SLAKE — SLAKE dataset card
    > "license: cc-by-4.0
task_categories:
- visual-question-answering"
[89] https://github.com/cactus-compute/cactus/blob/main/llms.txt — Cactus llms.txt (Mirage fine-tuning)
    > "Boxes, scores, masks, points and the strings read from text boxes come from the frozen heads and reader."
