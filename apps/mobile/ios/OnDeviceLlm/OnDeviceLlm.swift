// Docs: https://docs.firstline.care/clinicians/mobile-app/notifications-calls-dictation/
// On-phone language models through Google's LiteRT-LM Swift API (JS: src/native/NativeOnDeviceLlm.ts,
// src/services/onDeviceLlm/). The iOS twin of android/.../OnDeviceLlmModule.kt: load one .litertlm
// file, run one job in a fresh conversation with a JSON schema the runtime enforces, unload. Also:
// the phone's memory before a load, a streamed SHA-256 of a downloaded model, and in Debug builds
// only a test transcript read from Documents/note-model-debug.txt.
// Google's Swift sources (swift/*.swift at v0.21.0) and CLiteRTLM.xcframework are compiled into
// this pod by fetch.sh; started from the MedGemma spike's MgSpike.swift (docs/medgemma-on-device).

import CommonCrypto
import Foundation
import React
import os

@objc(OnDeviceLlm)
final class OnDeviceLlm: NSObject {
  private let queue = DispatchQueue(label: "care.firstline.ondevicellm")
  private let io = DispatchQueue(label: "care.firstline.ondevicellm.io")
  private var engine: Engine?
  private var loadedPath: String?

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc func constantsToExport() -> [AnyHashable: Any]! {
    // "debugBuild" only opens the test transcript hook in JS (see debugTranscript below).
    #if DEBUG || ONDEVICELLM_DEBUG_HOOK
      let debug = true
    #else
      let debug = false
    #endif
    #if targetEnvironment(simulator)
      let simulator = true
    #else
      let simulator = false
    #endif
    return ["supported": true, "debugBuild": debug, "isEmulator": simulator]
  }

  /// What iOS still lets this app allocate (0 in the simulator, which has no per-app limit).
  private static func availableBytes() -> Double? {
    #if targetEnvironment(simulator)
      return nil
    #else
      return Double(os_proc_available_memory())
    #endif
  }

  private static func footprintBytes() -> Double? {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
    let kr = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    return kr == KERN_SUCCESS ? Double(info.phys_footprint) : nil
  }

  @objc(memory:rejecter:)
  func memory(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve([
      "totalBytes": Double(ProcessInfo.processInfo.physicalMemory),
      "availableBytes": OnDeviceLlm.availableBytes() as Any,
      "lowMemory": false,
      "appBytes": OnDeviceLlm.footprintBytes() as Any,
    ])
  }

  /// Opens the model (options: backend "auto" | "gpu" | "cpu", maxNumTokens). "auto" tries the GPU
  /// and falls back to the CPU; the simulator goes straight to the CPU. Resolves {initMs, backend}.
  @objc(load:options:resolver:rejecter:)
  func load(
    _ modelPath: String, options: NSDictionary,
    resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    queue.async {
      if self.engine != nil && self.loadedPath == modelPath {
        resolve(["initMs": 0, "backend": "already_loaded"])
        return
      }
      self.engine = nil
      self.loadedPath = nil
      guard FileManager.default.fileExists(atPath: modelPath) else {
        reject("E_NO_FILE", "The model file is not on the phone", nil)
        return
      }
      let wanted = (options["backend"] as? String) ?? "auto"
      let maxTokens = (options["maxNumTokens"] as? NSNumber)?.intValue ?? 4096
      #if targetEnvironment(simulator)
        let order = ["cpu"]
      #else
        let order = wanted == "cpu" ? ["cpu"] : wanted == "gpu" ? ["gpu"] : ["gpu", "cpu"]
      #endif
      let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first!.path
      var lastError: Error?
      for backend in order {
        do {
          ExperimentalFlags.optIntoExperimentalAPIs()
          ExperimentalFlags.enableBenchmark = true
          let config = try EngineConfig(
            modelPath: modelPath, backend: backend == "gpu" ? .gpu : .cpu(),
            maxNumTokens: maxTokens, cacheDir: caches)
          let t0 = DispatchTime.now().uptimeNanoseconds
          let e = Engine(engineConfig: config)
          try e.initialize()
          self.engine = e
          self.loadedPath = modelPath
          resolve(["initMs": Double(DispatchTime.now().uptimeNanoseconds - t0) / 1e6, "backend": backend])
          return
        } catch {
          lastError = error
        }
      }
      reject("E_LOAD", "\(lastError.map { "\($0)" } ?? "load failed")", lastError)
    }
  }

  /// One job in a fresh conversation: an optional system message, one user message and a JSON
  /// schema the runtime enforces; greedy, thinking off.
  @objc(run:user:schema:maxOutputTokens:resolver:rejecter:)
  func run(
    _ system: String, user: String, schema: String, maxOutputTokens: NSNumber,
    resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    queue.async {
      guard let engine = self.engine else {
        reject("E_NOT_LOADED", "No model is loaded", nil)
        return
      }
      let sem = DispatchSemaphore(value: 0)
      Task {
        defer { sem.signal() }
        do {
          let noThinking = ThinkingConfig(enableThinking: false)
          let cc = ConversationConfig(
            systemMessage: system.isEmpty ? nil : Message(system, role: .system),
            samplerConfig: try SamplerConfig(topK: 1, topP: 1.0, temperature: 0.0, seed: 0),
            thinkingConfig: noThinking,
            enableResponseFormat: true)
          let t0 = DispatchTime.now().uptimeNanoseconds
          let conv = try engine.createConversation(with: cc)
          defer { conv.close() }
          var text = ""
          var firstTok: UInt64 = 0
          for try await m in conv.sendMessageStream(
            Message(user), maxOutputTokens: maxOutputTokens.intValue,
            thinkingConfig: noThinking,
            responseFormat: try ResponseFormat.json(schema: schema))
          {
            if m.finishReason != nil { continue }
            let piece = m.toString
            if !piece.isEmpty {
              if firstTok == 0 { firstTok = DispatchTime.now().uptimeNanoseconds }
              text += piece
            }
          }
          let t1 = DispatchTime.now().uptimeNanoseconds
          var out: [String: Any] = [
            "text": text,
            "totalMs": Double(t1 - t0) / 1e6,
            "firstTokenMs": firstTok > 0 ? Double(firstTok - t0) / 1e6 : -1,
          ]
          if let info = try? conv.getBenchmarkInfo() {
            out["prefillTokens"] = info.lastPrefillTokenCount
            out["decodeTokens"] = info.lastDecodeTokenCount
            out["decodeTokensPerSecond"] = info.lastDecodeTokensPerSecond
          }
          resolve(out)
        } catch {
          reject("E_RUN", "\(error)", error)
        }
      }
      sem.wait()
    }
  }

  @objc(unload:rejecter:)
  func unload(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    queue.async {
      self.engine = nil
      self.loadedPath = nil
      resolve(true)
    }
  }

  @objc(loadedModel:rejecter:)
  func loadedModel(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    queue.async { resolve(self.loadedPath as Any) }
  }

  /// SHA-256 of a file, streamed in 1 MB pieces (a 2.5 GB model never sits in memory).
  @objc(sha256File:resolver:rejecter:)
  func sha256File(
    _ path: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    io.async {
      guard let handle = FileHandle(forReadingAtPath: path) else {
        reject("E_HASH", "The file could not be opened", nil)
        return
      }
      defer { try? handle.close() }
      var ctx = CC_SHA256_CTX()
      CC_SHA256_Init(&ctx)
      while true {
        let done: Bool = autoreleasepool {
          let data = handle.readData(ofLength: 1 << 20)
          if data.isEmpty { return true }
          data.withUnsafeBytes { _ = CC_SHA256_Update(&ctx, $0.baseAddress, CC_LONG(data.count)) }
          return false
        }
        if done { break }
      }
      var digest = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
      CC_SHA256_Final(&digest, &ctx)
      resolve(digest.map { String(format: "%02x", $0) }.joined())
    }
  }

  /// Debug builds only: the text of Documents/note-model-debug.txt. Release builds resolve nil.
  /// ONDEVICELLM_DEBUG_HOOK lets a local Release simulator build (which needs no Metro) use it
  /// too; no shipped build sets it.
  @objc(debugTranscript:rejecter:)
  func debugTranscript(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    #if DEBUG || ONDEVICELLM_DEBUG_HOOK
      let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
        .appendingPathComponent("note-model-debug.txt")
      resolve(try? String(contentsOf: url, encoding: .utf8))
    #else
      resolve(nil)
    #endif
  }
}
