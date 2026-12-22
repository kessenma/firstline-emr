//
//  SecureScreen.swift
//  FajrEMR
//
//  Screen protection while a chart, anesthesia record, message thread or the media viewer is
//  the screen in view (JS: src/services/secureScreen.ts; the organisation can switch it off in
//  the admin Privacy Settings). Android refuses screenshots there (SecureScreenModule.kt,
//  FLAG_SECURE).
//
//  iOS has no way for an app to refuse a screenshot. What it can see is the screen being
//  recorded, mirrored or shared (UIScreen.isCaptured): then a plain cover goes over the app
//  while a protected screen is in view, and leaves when the recording stops or the screen
//  closes. (Drawing the window inside a secure text field's layer would keep it out of
//  screenshots, but on the iOS 27 simulator it hid the screen from VoiceOver, let taps fall
//  through to the home screen and crashed in accessibility code, so it is not used.)
//
//  After a screenshot the module tells JS (event SecureScreenScreenshot); JS decides whether a
//  protected screen was in view and asks for the short reminder (showReminder), a small banner
//  at the top for a few seconds.
//

import Foundation
import UIKit

@objc(SecureScreen)
class SecureScreen: RCTEventEmitter {

  override static func requiresMainQueueSetup() -> Bool { false }

  static let screenshotEvent = "SecureScreenScreenshot"

  private var enabled = false
  private var cover: UIView?
  private var reminder: UIView?
  private var captureObserver: NSObjectProtocol?
  private var screenshotObserver: NSObjectProtocol?
  private var hasListeners = false

  override init() {
    super.init()
    screenshotObserver = NotificationCenter.default.addObserver(
      forName: UIApplication.userDidTakeScreenshotNotification,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      guard let self, self.hasListeners else { return }
      self.sendEvent(withName: SecureScreen.screenshotEvent, body: nil)
    }
  }

  deinit {
    if let captureObserver { NotificationCenter.default.removeObserver(captureObserver) }
    if let screenshotObserver { NotificationCenter.default.removeObserver(screenshotObserver) }
  }

  // MARK: - RCTEventEmitter

  override func supportedEvents() -> [String]! { [SecureScreen.screenshotEvent] }
  override func startObserving() { hasListeners = true }
  override func stopObserving() { hasListeners = false }

  // MARK: - JS methods

  @objc func setSecure(_ on: Bool) {
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.enabled = on
      self.observeCaptureIfNeeded()
      self.updateCover()
    }
  }

  @objc func showReminder(_ text: String) {
    DispatchQueue.main.async { [weak self] in
      self?.presentReminder(text)
    }
  }

  // MARK: - Window

  /// The window React Native draws into.
  private func appWindow() -> UIWindow? {
    if let window = (UIApplication.shared.delegate as? AppDelegate)?.window { return window }
    return UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }

  // MARK: - Recording cover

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

  // MARK: - Screenshot reminder

  private func presentReminder(_ text: String) {
    guard let window = appWindow() else { return }
    reminder?.removeFromSuperview()

    let banner = UIView()
    banner.backgroundColor = .secondarySystemBackground
    banner.layer.cornerRadius = 14
    banner.layer.borderWidth = 1
    banner.layer.borderColor = UIColor.separator.cgColor
    banner.translatesAutoresizingMaskIntoConstraints = false
    banner.isAccessibilityElement = true
    banner.accessibilityLabel = text
    banner.accessibilityIdentifier = "screenshot-reminder"
    banner.accessibilityTraits = .staticText

    let label = UILabel()
    label.text = text
    label.textColor = .label
    label.font = .preferredFont(forTextStyle: .subheadline)
    label.adjustsFontForContentSizeCategory = true
    label.numberOfLines = 0
    label.textAlignment = .center
    label.translatesAutoresizingMaskIntoConstraints = false
    banner.addSubview(label)

    window.addSubview(banner)
    NSLayoutConstraint.activate([
      label.topAnchor.constraint(equalTo: banner.topAnchor, constant: 12),
      label.bottomAnchor.constraint(equalTo: banner.bottomAnchor, constant: -12),
      label.leadingAnchor.constraint(equalTo: banner.leadingAnchor, constant: 16),
      label.trailingAnchor.constraint(equalTo: banner.trailingAnchor, constant: -16),
      banner.topAnchor.constraint(equalTo: window.safeAreaLayoutGuide.topAnchor, constant: 8),
      banner.centerXAnchor.constraint(equalTo: window.centerXAnchor),
      banner.leadingAnchor.constraint(greaterThanOrEqualTo: window.leadingAnchor, constant: 16),
      banner.widthAnchor.constraint(lessThanOrEqualToConstant: 520),
    ])
    let fill = banner.widthAnchor.constraint(equalTo: window.widthAnchor, constant: -32)
    fill.priority = .defaultHigh
    fill.isActive = true

    // A tap puts it away early.
    banner.addGestureRecognizer(
      UITapGestureRecognizer(target: self, action: #selector(dismissReminder)))

    reminder = banner
    banner.alpha = 0
    UIView.animate(withDuration: 0.2) { banner.alpha = 1 }
    UIAccessibility.post(notification: .announcement, argument: text)

    DispatchQueue.main.asyncAfter(deadline: .now() + 6) { [weak self, weak banner] in
      guard let self, let banner, self.reminder === banner else { return }
      self.dismissReminder()
    }
  }

  @objc private func dismissReminder() {
    guard let banner = reminder else { return }
    reminder = nil
    UIView.animate(
      withDuration: 0.2,
      animations: { banner.alpha = 0 },
      completion: { _ in banner.removeFromSuperview() })
  }
}
