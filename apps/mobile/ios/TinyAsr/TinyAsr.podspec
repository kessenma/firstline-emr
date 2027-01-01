Pod::Spec.new do |s|
  s.name         = "TinyAsr"
  s.version      = "0.1.0"
  s.summary      = "tinyasr on-device speech recognition (C API) for voice dictation"
  s.homepage     = "https://github.com/dkaraush/tinyasr"
  s.license      = { :type => "Apache-2.0", :file => "LICENSE-tinyasr" }
  s.author       = "Dmytro Karaush (tinyasr); built for Firstline by scripts/build-tinyasr.sh"
  s.platform     = :ios, "15.1"
  s.source       = { :path => "." }

  # Built from kessenma/tinyasr at the commit pinned in apps/mobile/scripts/build-tinyasr.sh.
  s.vendored_frameworks = "frameworks/libtinyasr.xcframework"
  s.preserve_paths = "include/**/*", "LICENSE-tinyasr"
  # zlib: the app's NativeTinyAsr.mm unpacks the downloaded .tzf.gz model files.
  s.libraries = "z"

  s.pod_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => "$(PODS_TARGET_SRCROOT)/include",
    "EXCLUDED_ARCHS[sdk=iphonesimulator*]" => "i386 x86_64",
  }

  s.user_target_xcconfig = {
    "HEADER_SEARCH_PATHS" => "$(PODS_ROOT)/../TinyAsr/include",
  }
end
