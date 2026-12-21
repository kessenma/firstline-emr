//
//  SecureScreen.m
//  FajrEMR
//
//  Objective-C bridge for SecureScreen (Swift → React Native). JS: src/services/secureScreen.ts.
//

#import <React/RCTBridgeModule.h>

@interface RCT_EXTERN_MODULE(SecureScreen, NSObject)

RCT_EXTERN_METHOD(setSecure:(BOOL)on)

@end
