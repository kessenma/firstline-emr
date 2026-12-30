//
//  NotificationTaps.swift
//  FajrEMR
//
//  Taps on server pushes, handed to JS (docs/features/notification-taps/plan.md, D8).
//  JS: src/services/NotificationTaps.ts.
//
//  Notifee wraps AppDelegate as the notification delegate after launch. It reports a PRESS
//  only for alerts it drew itself (local alerts); a server push's tap goes on to
//  AppDelegate.userNotificationCenter(_:didReceive:), which hands it to the store here.
//
//  Cold start: when the tap launches the app, it arrives before React Native has started.
//  The store keeps it (as StaffCallManager does for calls) until JS asks for what is waiting
//  (`drain`). Taps after that go to JS at once as `notificationTap` events. The same tap can
//  come twice (the scene's connection options and the delegate): the request id is kept, so
//  JS hears it once.
//
//  Split in two, like StaffCallKit: the store is a plain singleton AppDelegate can reach
//  from launch; NotificationTaps is the RCTEventEmitter React Native makes on its own time.
//

import Foundation
import React
import UserNotifications

// MARK: - Store (reachable from launch)

@objc(NotificationTapStore)
public final class NotificationTapStore: NSObject {

  @objc public static let shared = NotificationTapStore()

  /// Taps kept until JS asks. A person taps a few at most before the app is up.
  private static let maxPending = 20
  /// Request ids already handed on, so a tap reported twice goes to JS once.
  private static let maxRecentIds = 50
  /// Notifee's own alerts carry this key; notifee reports their taps itself.
  private static let notifeeKey = "__notifee_notification"

  private let lock = NSLock()
  private var pending: [[String: Any]] = []
  private var recentIds: [String] = []
  private weak var emitter: NotificationTaps?

  /// A person answered a notification. Ignored: a dismiss, a notifee alert, a tap already
  /// reported. Returns whether the tap was taken.
  @discardableResult
  @objc public func receive(_ response: UNNotificationResponse) -> Bool {
    if response.actionIdentifier == UNNotificationDismissActionIdentifier { return false }
    let request = response.notification.request
    let content = request.content
    if content.userInfo[NotificationTapStore.notifeeKey] != nil { return false }

    // Push data: every top-level key but `aps`, as strings (the gateway sends strings only).
    var data: [String: String] = [:]
    for (key, value) in content.userInfo {
      guard let key = key as? String, key != "aps" else { continue }
      if let text = value as? String {
        data[key] = text
      } else if let number = value as? NSNumber {
        data[key] = number.stringValue
      }
    }

    let id = request.identifier
    let tap: [String: Any] = [
      "id": id,
      "title": content.title,
      "body": content.body,
      "data": data,
      "action": response.actionIdentifier,
      // When the tap happened, in ms: JS keeps the newest of the taps that waited.
      "at": Date().timeIntervalSince1970 * 1000,
    ]

    lock.lock()
    if !id.isEmpty {
      if recentIds.contains(id) {
        lock.unlock()
        return false
      }
      recentIds.append(id)
      if recentIds.count > NotificationTapStore.maxRecentIds { recentIds.removeFirst() }
    }
    let target = emitter
    if target == nil {
      pending.append(tap)
      if pending.count > NotificationTapStore.maxPending { pending.removeFirst() }
    }
    lock.unlock()

    NSLog("[NotificationTaps] tap taken (%@)", target == nil ? "kept for JS" : "sent to JS")
    target?.dispatch(tap)
    return true
  }

  fileprivate func attach(_ emitter: NotificationTaps) {
    lock.lock()
    self.emitter = emitter
    lock.unlock()
  }

  fileprivate func detach(_ emitter: NotificationTaps) {
    lock.lock()
    if self.emitter === emitter { self.emitter = nil }
    lock.unlock()
  }

  /// The taps that waited, oldest first; the store keeps none after.
  fileprivate func drain() -> [[String: Any]] {
    lock.lock()
    let taps = pending
    pending.removeAll()
    lock.unlock()
    return taps
  }
}

// MARK: - React Native module

@objc(NotificationTaps)
final class NotificationTaps: RCTEventEmitter {

  static let tapEvent = "notificationTap"

  override static func requiresMainQueueSetup() -> Bool { false }

  override func supportedEvents() -> [String]! { [NotificationTaps.tapEvent] }

  /// JS listens: taps from now on go to it as events. What waited comes through `drain`.
  override func startObserving() {
    NotificationTapStore.shared.attach(self)
  }

  override func stopObserving() {
    NotificationTapStore.shared.detach(self)
  }

  func dispatch(_ tap: [String: Any]) {
    sendEvent(withName: NotificationTaps.tapEvent, body: tap)
  }

  /// The taps that arrived before JS listened (a cold start from a tap), oldest first.
  @objc(drain:rejecter:)
  func drain(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    resolve(NotificationTapStore.shared.drain())
  }
}
