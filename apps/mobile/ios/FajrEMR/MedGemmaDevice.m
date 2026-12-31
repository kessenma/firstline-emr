//
//  MedGemmaDevice.m
//  FajrEMR
//
//  Objective-C bridge for MedGemmaDevice (Swift → React Native).
//  JS: src/services/medgemmaOnDevice/deviceBridge.ts.
//

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(MedGemmaDevice, NSObject)

RCT_EXTERN_METHOD(modelDir:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(memory:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(thermal:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(hashFile:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(importFile:(NSString *)sourceUri
                  destPath:(NSString *)destPath
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

RCT_EXTERN_METHOD(excludeFromBackup:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)

@end
