// SPIKE ONLY (docs/medgemma-on-device): exposes MgSpike.swift to React Native.
#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(MgSpike, NSObject)
RCT_EXTERN_METHOD(filesDir:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(load:(NSString *)modelPath backend:(NSString *)backend maxNumTokens:(nonnull NSNumber *)maxNumTokens
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(run:(NSString *)system user:(NSString *)user schema:(NSString *)schema maxOut:(nonnull NSNumber *)maxOut
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(memory:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(unload:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(exit)
@end
