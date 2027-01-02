// Exposes OnDeviceLlm.swift (on-phone language models through LiteRT-LM) to React Native.
// JS: src/native/NativeOnDeviceLlm.ts.
#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(OnDeviceLlm, NSObject)
RCT_EXTERN_METHOD(memory:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(load:(NSString *)modelPath options:(NSDictionary *)options
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(run:(NSString *)system user:(NSString *)user schema:(NSString *)schema
                  maxOutputTokens:(nonnull NSNumber *)maxOutputTokens
                  resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(unload:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(loadedModel:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(sha256File:(NSString *)path resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
RCT_EXTERN_METHOD(debugTranscript:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
@end
