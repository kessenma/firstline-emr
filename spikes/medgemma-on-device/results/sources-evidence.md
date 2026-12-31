## Sources

[1] https://github.com/google-ai-edge/LiteRT-LM — LiteRT-LM README (v0.21.0)
    > "Cross-Platform Support: Android, iOS, Web, Desktop, and IoT (e.g. Raspberry Pi)."
    > "LiteRT-LM powers on-device GenAI experiences in Chrome, Chromebook Plus, Pixel Watch, and more."
    > "Swift | 🚀 Early Preview | Native iOS & macOS"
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
[4] https://developers.google.com/health-ai-developer-foundations/medgemma/get-started — Get started with MedGemma 2
    > "optimized for 12 GB+ devices, like a Pixel 11 Pro or Samsung Galaxy S26"
    > "MedGemma 2 comes in two 16-bit"
[5] https://developers.google.com/health-ai-developer-foundations/terms — HAI-DEF terms of use
    > "You must provide all third party recipients of HAI-DEF or Model Derivatives a copy of this Agreement."
    > "HAI-DEF is provided under and subject to the Health AI Developer Foundations Terms of Use"
    > "You must, when applicable, seek Health Regulatory Authorization from the"
[6] https://github.com/hung-yueh/react-native-litert-lm — react-native-litert-lm README
    > "Models over ~2 GB need Extended Virtual Addressing or iOS caps virtual memory at ~2 GB and Jetsam kills the app."
    > "Minimum platform | RN 0.81, Nitro Modules 0.37, iOS 15.1, Android API 26"
    > "An interrupted download continues where it stopped, and an optional sha256 is checked before the file is used."
    > "pod install, which expo prebuild runs for you, also downloads the engine's iOS framework (100 MB) into node_modules."
[7] https://registry.npmjs.org/react-native-litert-lm — react-native-litert-lm on npm
[8] https://github.com/mybigday/llama.rn — llama.rn README
    > "Starting with v0.10, llama.rn requires React Native's New Architecture."
    > "Qualcomm Adreno 700+ devices are currently supported & tested"
    > "GBNF and JSON schema support for structured, constrained output generation"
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
