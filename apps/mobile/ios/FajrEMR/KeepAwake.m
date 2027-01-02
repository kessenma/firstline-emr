//
//  KeepAwake.m
//  FajrEMR
//
//  Objective-C bridge for KeepAwake (Swift → React Native). JS: src/services/keepAwake.ts.
//

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(KeepAwake, NSObject)

RCT_EXTERN_METHOD(setActive:(BOOL)on)

@end
