#!/bin/bash
# Fetches Google's LiteRT-LM v0.21.0 for the iOS app into ios/OnDeviceLlm/vendor/ (gitignored):
# CLiteRTLM.xcframework (the release zip, checked against the SHA-256 in LiteRT-LM's own
# Package.swift for that tag) and Google's Swift wrapper (swift/*.swift at the tag). The Podfile
# runs this before `pod install`; it does nothing when the files are already there.
# Too big to commit (the xcframework is ~100 MB zipped, ~50 MB per device slice). Apache 2.0.
# Same files as the MedGemma spike (branch docs/medgemma-on-device, ios/MgSpike/fetch.sh).
set -euo pipefail
cd "$(dirname "$0")"
TAG=v0.21.0
SHA=1bc82b9f478bd4dff4435adf8c23ebf499aa1891c44240a79476b916c7fa5ec5
mkdir -p vendor/swift
if [ ! -d vendor/CLiteRTLM.xcframework ]; then
  curl -fsSL -o vendor/CLiteRTLM.xcframework.zip \
    "https://github.com/google-ai-edge/LiteRT-LM/releases/download/$TAG/CLiteRTLM.xcframework.zip"
  echo "$SHA  vendor/CLiteRTLM.xcframework.zip" | shasum -a 256 -c -
  (cd vendor && unzip -q CLiteRTLM.xcframework.zip && rm CLiteRTLM.xcframework.zip)
fi
for f in Benchmark Config Conversation Engine ExecutorStats ExperimentalFlags LiteRTLMError Message \
  ModelInfo ModelSync ResponseFormat Session Tool ToolChoice ToolManager EmbeddingEngine EmbeddingEngineConfig; do
  [ -f "vendor/swift/$f.swift" ] || curl -fsSL -o "vendor/swift/$f.swift" \
    "https://raw.githubusercontent.com/google-ai-edge/LiteRT-LM/$TAG/swift/$f.swift"
done
[ -f vendor/LICENSE-litertlm ] || curl -fsSL -o vendor/LICENSE-litertlm \
  "https://raw.githubusercontent.com/google-ai-edge/LiteRT-LM/$TAG/LICENSE"
echo "LiteRT-LM $TAG ready in $(pwd)/vendor"
