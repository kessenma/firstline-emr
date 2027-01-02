# On-phone language models through Google's LiteRT-LM (the dictation's note model, Gemma 4 E2B;
# later MedGemma). OnDeviceLlm.swift is the React Native module; Google's CLiteRTLM.xcframework
# (v0.21.0 release, SHA-256 as in LiteRT-LM's Package.swift) and Google's Swift wrapper (swift/*.swift
# at v0.21.0) are fetched by fetch.sh into vendor/ (gitignored, too big to commit); the Podfile runs
# fetch.sh before installing. Apache 2.0.
Pod::Spec.new do |s|
  s.name         = "OnDeviceLlm"
  s.version      = "0.21.0"
  s.summary      = "On-phone language models through LiteRT-LM for Firstline"
  s.homepage     = "https://github.com/google-ai-edge/LiteRT-LM"
  s.license      = { :type => "Apache-2.0" }
  s.author       = "Google (LiteRT-LM); React Native module by Firstline"
  s.platform     = :ios, "16.0"
  s.source       = { :path => "." }
  s.swift_version = "5.9"

  s.source_files = "OnDeviceLlm.swift", "OnDeviceLlm.m", "vendor/swift/*.swift"
  s.vendored_frameworks = "vendor/CLiteRTLM.xcframework"
  s.preserve_paths = "fetch.sh", "vendor/LICENSE-litertlm"
  s.frameworks = "Metal", "MetalPerformanceShaders", "Accelerate", "CoreML", "CoreGraphics"
  s.libraries = "c++"
  s.dependency "React-Core"
  s.pod_target_xcconfig = {
    "EXCLUDED_ARCHS[sdk=iphonesimulator*]" => "x86_64",
    "OTHER_LDFLAGS" => "$(inherited) -ObjC",
  }
end
