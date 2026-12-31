// SPIKE ONLY (branch docs/medgemma-on-device, never shipped): the Swift twin of
// android/.../mgspike/MgSpikeModule.kt. A thin React Native module over LiteRT-LM's Swift API
// (Google's swift/ sources, pinned to v0.21.0, over CLiteRTLM.xcframework), so the dev-only screen
// src/mgspike/MgSpikeScreen.tsx runs MedGemma 2 E4B in the Firstline iOS app.
// See spikes/medgemma-on-device/README.md and ios/README.md there.

import Foundation
import os
import React

@objc(MgSpike)
final class MgSpike: NSObject {
  private let queue = DispatchQueue(label: "care.firstline.mgspike")
  private var engine: Engine?

  @objc static func requiresMainQueueSetup() -> Bool { false }

  /// The app's Documents folder (Files app visible in the simulator's container).
  @objc(filesDir:rejecter:)
  func filesDir(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?.path)
  }

  /// Bytes the app may still allocate before iOS ends it (Apple: os_proc_available_memory).
  /// 0 in the simulator, which has no per-app limit.
  static func availableMb() -> Double {
    Double(os_proc_available_memory()) / 1_048_576
  }

  /// Loads the model once. Refuses when the app can't get 5 GB more (on a device). Resolves {initMs}.
  @objc(load:backend:maxNumTokens:resolver:rejecter:)
  func load(
    _ modelPath: String, backend: String, maxNumTokens: NSNumber,
    resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    queue.async {
      do {
        #if !targetEnvironment(simulator)
          let avail = MgSpike.availableMb()
          if avail < 5_000 {
            reject("not_enough_memory", "Only \(Int(avail)) MB available to the app; MedGemma needs about 5,000", nil)
            return
          }
        #endif
        self.engine = nil
        ExperimentalFlags.optIntoExperimentalAPIs()
        ExperimentalFlags.enableBenchmark = true
        let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first!.path
        let config = try EngineConfig(
          modelPath: modelPath, backend: backend == "gpu" ? .gpu : .cpu(),
          maxNumTokens: maxNumTokens.intValue, cacheDir: caches)
        let t0 = DispatchTime.now().uptimeNanoseconds
        let e = Engine(engineConfig: config)
        try e.initialize()
        self.engine = e
        let ms = Double(DispatchTime.now().uptimeNanoseconds - t0) / 1e6
        resolve(["initMs": ms, "availableMb": MgSpike.availableMb()])
      } catch {
        reject("load_failed", "\(error)", error)
      }
    }
  }

  /// One job in a fresh conversation: system + user + JSON schema, greedy, thinking off.
  @objc(run:user:schema:maxOut:resolver:rejecter:)
  func run(
    _ system: String, user: String, schema: String, maxOut: NSNumber,
    resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    queue.async {
      guard let engine = self.engine else {
        reject("not_loaded", "load first", nil)
        return
      }
      let sem = DispatchSemaphore(value: 0)
      Task {
        defer { sem.signal() }
        do {
          let cc = ConversationConfig(
            systemMessage: Message(system, role: .system),
            samplerConfig: try SamplerConfig(topK: 1, topP: 1.0, temperature: 0.0, seed: 0),
            thinkingConfig: ThinkingConfig(enableThinking: false),
            enableResponseFormat: true)
          let t0 = DispatchTime.now().uptimeNanoseconds
          let conv = try engine.createConversation(with: cc)
          defer { conv.close() }
          var text = ""
          var firstTok: UInt64 = 0
          var finish: String?
          let tSend = DispatchTime.now().uptimeNanoseconds
          for try await m in conv.sendMessageStream(
            Message(user), maxOutputTokens: maxOut.intValue,
            thinkingConfig: ThinkingConfig(enableThinking: false),
            responseFormat: try ResponseFormat.json(schema: schema))
          {
            if let f = m.finishReason { finish = f; continue }
            let piece = m.toString
            if !piece.isEmpty {
              if firstTok == 0 { firstTok = DispatchTime.now().uptimeNanoseconds }
              text += piece
            }
          }
          let t1 = DispatchTime.now().uptimeNanoseconds
          var out: [String: Any] = [
            "text": text,
            "nativeMs": Double(t1 - t0) / 1e6,
            "ttftMs": firstTok > 0 ? Double(firstTok - tSend) / 1e6 : -1,
            "finishReason": finish as Any,
          ]
          if let info = try? conv.getBenchmarkInfo() {
            out["prefillTokens"] = info.lastPrefillTokenCount
            out["decodeTokens"] = info.lastDecodeTokenCount
            out["prefillTps"] = info.lastPrefillTokensPerSecond
            out["decodeTps"] = info.lastDecodeTokensPerSecond
          }
          resolve(out)
        } catch {
          reject("run_failed", "\(error)", error)
        }
      }
      sem.wait()
    }
  }

  /// Resident and peak memory of the app in MB, and what iOS still lets it allocate.
  @objc(memory:rejecter:)
  func memory(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
    let kr = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    var out: [String: Any] = ["availableMb": MgSpike.availableMb()]
    if kr == KERN_SUCCESS {
      out["rssMb"] = Double(info.phys_footprint) / 1_048_576
      out["hwmMb"] = Double(info.ledger_phys_footprint_peak) / 1_048_576
    }
    resolve(out)
  }

  @objc(unload:rejecter:)
  func unload(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    queue.async {
      self.engine = nil
      resolve(true)
    }
  }

  /// The spike's config file name when the app was launched with `-mgspike <name>`, else nil.
  @objc func constantsToExport() -> [AnyHashable: Any]! {
    ["launchConfig": UserDefaults.standard.string(forKey: "mgspike") as Any]
  }

  @objc func exit() {
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { Darwin.exit(0) }
  }
}
