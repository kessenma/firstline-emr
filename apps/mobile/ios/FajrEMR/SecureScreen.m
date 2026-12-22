//
//  SecureScreen.m
//  FajrEMR
//
//  Objective-C bridge for SecureScreen (Swift → React Native). JS: src/services/secureScreen.ts.
//

#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(SecureScreen, RCTEventEmitter)

RCT_EXTERN_METHOD(setSecure:(BOOL)on)

RCT_EXTERN_METHOD(showReminder:(NSString *)text)

@end
