// Apple SpeechTranscriber (SpeechAnalyzer, on-device) on the same files, for a head-to-head.
// usage: apple_stt locales | apple_stt <locale> <wav> [hotwords.txt]
import AVFoundation
import Foundation
import Speech

@main
struct AppleSTT {
  static func main() async {
    let a = CommandLine.arguments
    if a.count >= 2 && a[1] == "locales" {
      let sup = await SpeechTranscriber.supportedLocales.map { $0.identifier(.bcp47) }
      let inst = await SpeechTranscriber.installedLocales.map { $0.identifier(.bcp47) }
      for l in ["en-US", "ar-SA", "ar-EG", "fa-IR", "ur-PK", "ps-AF", "tr-TR", "es-MX", "fr-FR", "de-DE"] {
        let eq = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: l))
        print("\(l): \(eq.map { $0.identifier(.bcp47) } ?? "NOT SUPPORTED")")
      }
      print("supported count \(sup.count): \(sup.sorted().joined(separator: ","))")
      print("installed: \(inst.sorted().joined(separator: ","))")
      // old API too
      let old = SFSpeechRecognizer.supportedLocales().map { $0.identifier }.sorted()
      print("SFSpeechRecognizer supported \(old.count): \(old.joined(separator: ","))")
      return
    }
    do {
      guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: a[1])) else {
        print("UNSUPPORTED"); return
      }
      let tr = SpeechTranscriber(locale: locale, preset: .transcription)
      if await AssetInventory.status(forModules: [tr]) != .installed {
        _ = try? await AssetInventory.reserve(locale: locale)
        if let req = try await AssetInventory.assetInstallationRequest(supporting: [tr]) {
          FileHandle.standardError.write("downloading assets for \(locale.identifier)\n".data(using: .utf8)!)
          try await req.downloadAndInstall()
        }
      }
      let analyzer = SpeechAnalyzer(modules: [tr])
      if a.count > 3 {
        let ctx = AnalysisContext()
        ctx.contextualStrings[.general] = try String(contentsOfFile: a[3], encoding: .utf8)
          .split(separator: "\n").map(String.init).filter { !$0.isEmpty }
        try await analyzer.setContext(ctx)
      }
      let file = try AVAudioFile(forReading: URL(fileURLWithPath: a[2]))
      let t0 = Date()
      let collector = Task { () -> String in
        var out: [String] = []
        for try await r in tr.results where r.isFinal { out.append(String(r.text.characters)) }
        return out.joined(separator: " ")
      }
      try await analyzer.start(inputAudioFile: file, finishAfterFile: true)
      try await analyzer.finalizeAndFinishThroughEndOfInput()
      let text = try await collector.value
      print(text.trimmingCharacters(in: .whitespacesAndNewlines))
      FileHandle.standardError.write(String(format: "apple decode=%.2fs\n", Date().timeIntervalSince(t0)).data(using: .utf8)!)
    } catch {
      print("ERROR: \(error)")
    }
  }
}
