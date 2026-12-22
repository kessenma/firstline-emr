//
//  SecureScreen.swift
//  FajrEMR
//
//  Screen protection while a chart, anesthesia record, message thread or the media viewer is
//  open (JS: src/services/secureScreen.ts; the organisation can switch it off in the admin
//  Privacy Settings). Android refuses screenshots there (SecureScreenModule.kt, FLAG_SECURE).
//
//  iOS has no way for an app to refuse a screenshot. What it can see is the screen being
//  recorded, mirrored or shared (UIScreen.isCaptured): then a plain cover goes over the app
//  while a protected screen is open, and leaves when the recording stops or the screen closes.
//  (Drawing the window inside a secure text field's layer would keep it out of screenshots,
//  but on the iOS 27 simulator it hid the screen from VoiceOver, let taps fall through to the
//  home screen and crashed in accessibility code, so it is not used.)
//

import Foundation
import UIKit

@objc(SecureScreen)
class SecureScreen: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool { false }

  private var enabled = false
  private var cover: UIView?
  private var captureObserver: NSObjectProtocol?

  deinit {
    if let captureObserver { NotificationCenter.default.removeObserver(captureObserver) }
  }

  @objc func setSecure(_ on: Bool) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.enabled = on
      self.observeCaptureIfNeeded()
      self.updateCover()
    }
  }

  /// The window React Native draws into.
  private func appWindow() -> UIWindow? {
    if let window = (UIApplication.shared.delegate as? AppDelegate)?.window { return window }
    return UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }

  private func observeCaptureIfNeeded() {
    guard captureObserver == nil else { return }
    captureObserver = NotificationCenter.default.addObserver(
      forName: UIScreen.capturedDidChangeNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      self?.updateCover()
    }
  }

  private func updateCover() {
    guard let window = appWindow() else { return }
    if enabled && window.screen.isCaptured {
      showCover(on: window)
    } else {
      cover?.removeFromSuperview()
      cover = nil
    }
  }

  private func showCover(on window: UIWindow) {
    if let cover, cover.superview === window {
      window.bringSubviewToFront(cover)
      return
    }
    let view = UIView(frame: window.bounds)
    view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.backgroundColor = .systemBackground
    view.accessibilityViewIsModal = true

    let label = UILabel()
    label.text = "Patient screens are hidden while the screen is recorded or shared."
    label.textColor = .secondaryLabel
    label.font = .preferredFont(forTextStyle: .body)
    label.adjustsFontForContentSizeCategory = true
    label.numberOfLines = 0
    label.textAlignment = .center
    label.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(label)
    NSLayoutConstraint.activate([
      label.centerYAnchor.constraint(equalTo: view.centerYAnchor),
      label.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor, constant: 16),
      label.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor, constant: -16),
    ])

    window.addSubview(view)
    cover = view
  }
}
