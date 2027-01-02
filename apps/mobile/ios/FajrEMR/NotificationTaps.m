//
//  NotificationTaps.m
//  FajrEMR
//
//  Objective-C bridge for NotificationTaps (Swift → React Native). JS: src/services/NotificationTaps.ts.
//  See NotificationTaps.swift for how taps wait for JS on a cold start.
//

#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(NotificationTaps, RCTEventEmitter)

RCT_EXTERN_METHOD(drain:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
