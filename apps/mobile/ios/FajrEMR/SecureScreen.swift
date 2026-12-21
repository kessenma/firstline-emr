//
//  SecureScreen.swift
//  FajrEMR
//
//  Screen protection while a chart, anesthesia record, message thread or the media viewer is
//  open (JS: src/services/secureScreen.ts; the organisation can switch it off in the admin
//  Privacy Settings). iOS has no flag that refuses a screenshot, so this does the closest:
//
//  - The app's window is drawn inside the content layer of a secure text field. iOS leaves
//    secure text out of screenshots, screen recordings and mirrored screens, and that applies
//    to everything drawn inside that layer. Turning the field's isSecureTextEntry on and off
//    switches the protection; the window is moved into the field's layer once, the first time
//    a protected screen opens. If iOS changes that layer's structure, the move is skipped and
//    only the cover below remains.
//  - While the screen is being recorded or mirrored, a plain cover goes over the app.
//
//  Android's counterpart is SecureScreenModule.kt (FLAG_SECURE).
//

import Foundation
import UIKit

@objc(SecureScreen)
class SecureScreen: NSObject {

  @objc static func requiresMainQueueSetup() -> Bool { false }

  private var enabled = false
  private var secureField: UITextField?
  private weak var protectedWindow: UIWindow?
  private var cover: UIView?
  private var captureObserver: NSObjectProtocol?

  deinit {
    if let captureObserver { NotificationCenter.default.removeObserver(captureObserver) }
  }

  @objc func setSecure(_ on: Bool) {
    DispatchQueue.main.async { [weak self] in
      self?.apply(on)
    }
  }

  // MARK: - Applying

  private func apply(_ on: Bool) {
    enabled = on
    if on { attachIfNeeded() }
    secureField?.isSecureTextEntry = on
    observeCaptureIfNeeded()
    updateCover()
  }

  /// The window React Native draws into.
  private func appWindow() -> UIWindow? {
    if let window = (UIApplication.shared.delegate as? AppDelegate)?.window { return window }
    return UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }

  /// Move the window's layer into a secure text field's content layer (once per window).
  private func attachIfNeeded() {
    guard let window = appWindow() else { return }
    if protectedWindow === window, secureField != nil { return }
    guard let host = window.layer.superlayer else { return }

    let field = UITextField()
    field.isSecureTextEntry = false
    field.isUserInteractionEnabled = false
    field.isAccessibilityElement = false
    field.translatesAutoresizingMaskIntoConstraints = false
    window.addSubview(field)
    NSLayoutConstraint.activate([
      field.centerXAnchor.constraint(equalTo: window.centerXAnchor),
      field.centerYAnchor.constraint(equalTo: window.centerYAnchor),
    ])

    // The secure content layer: the last sublayer from iOS 17 on, the first before.
    let canvas: CALayer?
    if #available(iOS 17.0, *) {
      canvas = field.layer.sublayers?.last
    } else {
      canvas = field.layer.sublayers?.first
    }
    guard let canvas else {
      field.removeFromSuperview()
      NSLog("[SecureScreen] secure layer not found; only the recording cover applies")
      return
    }
    host.addSublayer(field.layer)
    canvas.addSublayer(window.layer)
    secureField = field
    protectedWindow = window
  }

  // MARK: - Recording and mirroring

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
    let captured = window.screen.isCaptured
    if enabled && captured {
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
