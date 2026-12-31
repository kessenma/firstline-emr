//
//  MedGemmaDevice.swift
//  FajrEMR
//
//  What MedGemma on the phone needs from iOS that llama.rn doesn't give
//  (docs/features/medgemma/on-device-d1.md; JS: src/services/medgemmaOnDevice/deviceBridge.ts):
//  how much memory iOS still allows this app (os_proc_available_memory) before each load, the
//  app's footprint and the thermal state while it runs, where the model is kept (Application
//  Support, out of iCloud backups), and a streamed sha-256 of a 5.6 GB file, also while it is
//  copied in from Files, so it is read once. The Android twin is MedGemmaDeviceModule.kt.
//

import CommonCrypto
import Foundation
import os

@objc(MedGemmaDevice)
class MedGemmaDevice: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool { false }

  private let io = DispatchQueue(label: "care.firstline.medgemma-device", qos: .utility)

  /// On in debug builds and in TestFlight builds; in a simulator or other release build only with
  /// the launch argument `-FirstlineMedGemmaOnDevice YES` (internal checks). Never in App Store builds.
  @objc func constantsToExport() -> [AnyHashable: Any]! {
    var beta = false
    #if DEBUG
      beta = true
    #endif
    if Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" { beta = true }
    if UserDefaults.standard.bool(forKey: "FirstlineMedGemmaOnDevice") { beta = true }
    #if targetEnvironment(simulator)
      let sim = true
    #else
      let sim = false
    #endif
    return ["betaEnabled": beta, "isSimulator": sim]
  }

  @objc(modelDir:rejecter:)
  func modelDir(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    do {
      let base = try FileManager.default.url(
        for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      var dir = base.appendingPathComponent("medgemma", isDirectory: true)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try dir.setResourceValues(values)
      resolve(dir.path)
    } catch {
      reject("E_DIR", error.localizedDescription, error)
    }
  }

  @objc(memory:rejecter:)
  func memory(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    var out: [String: Any] = [
      "totalBytes": Double(ProcessInfo.processInfo.physicalMemory),
      "lowMemory": false,
      "source": "os_proc_available_memory",
    ]
    // 0 in the simulator, which has no per-app limit.
    let available = os_proc_available_memory()
    out["availableBytes"] = available > 0 ? Double(available) : NSNull()
    out["appBytes"] = MedGemmaDevice.footprint().map { Double($0) } ?? NSNull()
    resolve(out)
  }

  @objc(thermal:rejecter:)
  func thermal(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    switch ProcessInfo.processInfo.thermalState {
    case .nominal: resolve("nominal")
    case .fair: resolve("fair")
    case .serious: resolve("serious")
    case .critical: resolve("critical")
    @unknown default: resolve("unknown")
    }
  }

  @objc(hashFile:resolver:rejecter:)
  func hashFile(
    _ path: String, resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    io.async {
      do {
        guard let input = InputStream(fileAtPath: path) else { throw MedGemmaDevice.failure("The file could not be opened") }
        resolve(try MedGemmaDevice.digest(input, copyTo: nil))
      } catch {
        reject("E_HASH", error.localizedDescription, error)
      }
    }
  }

  /// Copies a picked file (a security-scoped file URL from the picker's "open" mode) to destPath,
  /// hashing it on the way. A partial copy is deleted on failure.
  @objc(importFile:destPath:resolver:rejecter:)
  func importFile(
    _ sourceUri: String, destPath: String, resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    io.async {
      let dest = URL(fileURLWithPath: destPath)
      let part = URL(fileURLWithPath: destPath + ".part")
      let source = URL(string: sourceUri) ?? URL(fileURLWithPath: sourceUri)
      let scoped = source.startAccessingSecurityScopedResource()
      defer { if scoped { source.stopAccessingSecurityScopedResource() } }
      do {
        try FileManager.default.createDirectory(
          at: dest.deletingLastPathComponent(), withIntermediateDirectories: true)
        guard let input = InputStream(url: source) else { throw MedGemmaDevice.failure("The file could not be opened") }
        let result = try MedGemmaDevice.digest(input, copyTo: part)
        if FileManager.default.fileExists(atPath: dest.path) { try FileManager.default.removeItem(at: dest) }
        try FileManager.default.moveItem(at: part, to: dest)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        var d = dest
        try? d.setResourceValues(values)
        resolve(result)
      } catch {
        try? FileManager.default.removeItem(at: part)
        reject("E_IMPORT", error.localizedDescription, error)
      }
    }
  }

  @objc(excludeFromBackup:resolver:rejecter:)
  func excludeFromBackup(
    _ path: String, resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    var url = URL(fileURLWithPath: path)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    do {
      try url.setResourceValues(values)
      resolve(true)
    } catch {
      reject("E_BACKUP", error.localizedDescription, error)
    }
  }

  private static func failure(_ message: String) -> NSError {
    NSError(domain: "MedGemmaDevice", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
  }

  private static func digest(_ input: InputStream, copyTo: URL?) throws -> [String: Any] {
    let started = Date()
    var ctx = CC_SHA256_CTX()
    CC_SHA256_Init(&ctx)
    var output: OutputStream?
    if let copyTo = copyTo {
      FileManager.default.createFile(atPath: copyTo.path, contents: nil)
      output = OutputStream(url: copyTo, append: false)
      output?.open()
    }
    defer { output?.close() }
    input.open()
    defer { input.close() }
    let size = 4 * 1024 * 1024
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: size)
    defer { buffer.deallocate() }
    var total: Int64 = 0
    while true {
      let n = input.read(buffer, maxLength: size)
      if n < 0 { throw input.streamError ?? failure("The file could not be read") }
      if n == 0 { break }
      CC_SHA256_Update(&ctx, buffer, CC_LONG(n))
      if let output = output {
        var written = 0
        while written < n {
          let w = output.write(buffer + written, maxLength: n - written)
          if w <= 0 { throw output.streamError ?? failure("The copy could not be written") }
          written += w
        }
      }
      total += Int64(n)
    }
    var hash = [UInt8](repeating: 0, count: Int(CC_SHA256_DIGEST_LENGTH))
    CC_SHA256_Final(&hash, &ctx)
    return [
      "sha256": hash.map { String(format: "%02x", $0) }.joined(),
      "bytes": Double(total),
      "ms": Date().timeIntervalSince(started) * 1000,
    ]
  }

  /// The app's memory footprint as iOS counts it against the app's limit.
  private static func footprint() -> UInt64? {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
    let kr = withUnsafeMutablePointer(to: &info) {
      $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
        task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
      }
    }
    return kr == KERN_SUCCESS ? info.phys_footprint : nil
  }
}
