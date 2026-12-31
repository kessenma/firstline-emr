# SPIKE ONLY (branch docs/medgemma-on-device, never shipped): LiteRT-LM for the iOS app.
# CLiteRTLM.xcframework (Google's v0.21.0 release, 100 MB zip) and Google's Swift wrapper
# (swift/*.swift at v0.21.0) are fetched by fetch.sh into vendor/ (gitignored), checksum checked.
Pod::Spec.new do |s|
  s.name         = "MgSpike"
  s.version      = "0.0.1"
  s.summary      = "Spike: MedGemma 2 E4B through LiteRT-LM in the Firstline app"
  s.homepage     = "https://github.com/google-ai-edge/LiteRT-LM"
  s.license      = { :type => "Apache-2.0" }
  s.author       = "Firstline"
  s.platform     = :ios, "16.0"
  s.source       = { :path => "." }
  s.swift_version = "5.9"

  s.source_files = "MgSpike.swift", "MgSpike.m", "vendor/swift/*.swift"
  s.vendored_frameworks = "vendor/CLiteRTLM.xcframework"
  s.frameworks = "Metal", "MetalPerformanceShaders", "Accelerate", "CoreML", "CoreGraphics"
  s.libraries = "c++"
  s.dependency "React-Core"
  s.pod_target_xcconfig = {
    "EXCLUDED_ARCHS[sdk=iphonesimulator*]" => "x86_64",
    "OTHER_LDFLAGS" => "$(inherited) -ObjC",
  }
end
