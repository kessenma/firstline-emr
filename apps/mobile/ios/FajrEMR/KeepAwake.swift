//
//  KeepAwake.swift
//  FajrEMR
//
//  Keeps the screen on while someone dictates a note (JS: src/services/keepAwake.ts, which
//  counts the holders and lets go in the background). Android: KeepAwakeModule.kt.
//

import Foundation
import UIKit

@objc(KeepAwake)
class KeepAwake: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool { false }

  @objc func setActive(_ on: Bool) {
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = on
    }
  }
}
