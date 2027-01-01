//
//  NativeTinyAsr.mm
//  FajrEMR
//
//  Offline dictation with TinyASR (tinyasr C library, ios/TinyAsr pod): the same contract and
//  events as NativeSpeechRecognition (onPartialResult, onAudioLevel, onError, onSessionEnded),
//  so the dictation hooks don't know which engine heard them. docs/features/voice-tinyasr-plan.md
//  D2 (live mode, beam 4), D3 (native mic capture), D4 (checked, gunzipped model files).
//
//  - The mic is captured here (AVAudioEngine at the input rate, converted to 16 kHz mono float);
//    no audio crosses the bridge, and nothing leaves the phone.
//  - Every tinyasr call runs on one serial queue at user-initiated QoS.
//  - Text shown = committed words + the partial's open and tail words; partial results are sent
//    at most every 100 ms. Silence ends the session after 3 s (7 s before the first word).
//  - The model stays loaded for 2 minutes after a session, then is freed (spike: up to 120 MB).
//
//  Development only: in a DEBUG build, a file Documents/tinyasr-debug.wav (16 kHz mono 16-bit)
//  is played into the session instead of the mic, at real-time pace. Simulators on the build Mac
//  have no audio input; Release builds never compile this path.
//

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <AVFoundation/AVFoundation.h>
#import <CommonCrypto/CommonDigest.h>

#include <sys/sysctl.h>
#include <zlib.h>
#include "tinyasr.h"

static const uint32_t kTinyAsrVersion = 10;
static const double kSampleRate = 16000.0;
static const double kSilenceTimeout = 3.0;
static const double kNoSpeechTimeout = 7.0;
static const double kIdleFreeAfter = 120.0;
static const double kTickSeconds = 0.1;
static const float kContextScore = 3.0f;

@interface NativeTinyAsr : RCTEventEmitter <RCTBridgeModule>
@end

@implementation NativeTinyAsr {
  dispatch_queue_t _queue;
  tinyasr_models *_models;
  NSString *_modelKey;
  tinyasr_session *_session;

  AVAudioEngine *_engine;
  AVAudioConverter *_converter;
  AVAudioFormat *_targetFormat;

  NSMutableArray<NSDictionary *> *_committed;
  NSArray<NSDictionary *> *_open;
  NSArray<NSDictionary *> *_tail;
  NSString *_shownText;
  NSString *_sentText;

  CFAbsoluteTime _startedAt;
  CFAbsoluteTime _lastChange;
  BOOL _heardWords;
  BOOL _listening;
  BOOL _hasListeners;
  volatile float _level;
  dispatch_source_t _ticker;
  NSUInteger _idleGeneration;

#if DEBUG
  NSData *_debugPcm;
  NSUInteger _debugOffset;
#endif
}

RCT_EXPORT_MODULE(NativeTinyAsr);

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (instancetype)init {
  if ((self = [super init])) {
    dispatch_queue_attr_t attr = dispatch_queue_attr_make_with_qos_class(
        DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0);
    _queue = dispatch_queue_create("care.firstline.tinyasr", attr);
    _committed = [NSMutableArray new];
    _open = @[];
    _tail = @[];
    _shownText = @"";
    _sentText = @"";
    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(audioInterrupted:)
                                                 name:AVAudioSessionInterruptionNotification
                                               object:nil];
  }
  return self;
}

- (void)dealloc {
  [[NSNotificationCenter defaultCenter] removeObserver:self];
  if (_session) tinyasr_session_free(_session);
  if (_models) tinyasr_free(_models);
}

- (NSArray<NSString *> *)supportedEvents {
  return @[ @"onPartialResult", @"onAudioLevel", @"onError", @"onSessionEnded" ];
}

- (void)startObserving { _hasListeners = YES; }
- (void)stopObserving { _hasListeners = NO; }

- (void)emit:(NSString *)name body:(id)body {
  if (_hasListeners) [self sendEventWithName:name body:body];
}

#pragma mark - Availability and permission

RCT_EXPORT_METHOD(isAvailable:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  resolve(@(tinyasr_version() == kTinyAsrVersion));
}

RCT_EXPORT_METHOD(requestPermission:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  [[AVAudioSession sharedInstance] requestRecordPermission:^(BOOL granted) {
    resolve(granted ? @"authorized" : @"mic_denied");
  }];
}

#pragma mark - Model files

static NSString *sha256OfFile(NSString *path) {
  FILE *f = fopen(path.fileSystemRepresentation, "rb");
  if (!f) return nil;
  CC_SHA256_CTX ctx;
  CC_SHA256_Init(&ctx);
  const size_t chunk = 1 << 20;
  unsigned char *buf = (unsigned char *)malloc(chunk);
  size_t n;
  while ((n = fread(buf, 1, chunk, f)) > 0) CC_SHA256_Update(&ctx, buf, (CC_LONG)n);
  free(buf);
  fclose(f);
  unsigned char digest[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256_Final(digest, &ctx);
  NSMutableString *hex = [NSMutableString stringWithCapacity:64];
  for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) [hex appendFormat:@"%02x", digest[i]];
  return hex;
}

static BOOL gunzipFile(NSString *from, NSString *to) {
  gzFile in = gzopen(from.fileSystemRepresentation, "rb");
  if (!in) return NO;
  FILE *out = fopen(to.fileSystemRepresentation, "wb");
  if (!out) { gzclose(in); return NO; }
  const unsigned chunk = 1 << 20;
  char *buf = (char *)malloc(chunk);
  int n;
  BOOL ok = YES;
  while ((n = gzread(in, buf, chunk)) > 0) {
    if (fwrite(buf, 1, (size_t)n, out) != (size_t)n) { ok = NO; break; }
  }
  if (n < 0) ok = NO;
  free(buf);
  gzclose(in);
  if (fclose(out) != 0) ok = NO;
  return ok;
}

/// Checks the downloaded .gz against its pinned SHA-256, then unpacks it to `outPath`. A file
/// that fails the check is deleted; nothing unchecked is ever unpacked or loaded.
RCT_EXPORT_METHOD(prepareModel:(NSString *)gzPath
                  sha256:(NSString *)sha256
                  outPath:(NSString *)outPath
                  resolve:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
    NSFileManager *fm = [NSFileManager defaultManager];
    NSString *actual = sha256OfFile(gzPath);
    if (actual == nil) {
      reject(@"NOT_FOUND", @"The downloaded file is missing.", nil);
      return;
    }
    if (![actual isEqualToString:sha256.lowercaseString]) {
      [fm removeItemAtPath:gzPath error:nil];
      reject(@"CHECKSUM_MISMATCH", @"The download was damaged or changed (checksum mismatch). It was deleted.", nil);
      return;
    }
    NSString *part = [outPath stringByAppendingString:@".part"];
    [fm removeItemAtPath:part error:nil];
    if (!gunzipFile(gzPath, part)) {
      [fm removeItemAtPath:part error:nil];
      reject(@"UNPACK_FAILED", @"The model could not be unpacked (is the phone full?).", nil);
      return;
    }
    [fm removeItemAtPath:outPath error:nil];
    NSError *err = nil;
    if (![fm moveItemAtPath:part toPath:outPath error:&err]) {
      reject(@"UNPACK_FAILED", err.localizedDescription ?: @"Could not move the model into place.", err);
      return;
    }
    [fm removeItemAtPath:gzPath error:nil];
    // Downloaded again when needed: keep it out of iCloud backups.
    [[NSURL fileURLWithPath:outPath] setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
    resolve(outPath);
  });
}

/// Frees a loaded model (before its files are deleted).
RCT_EXPORT_METHOD(releaseModel:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  dispatch_async(_queue, ^{
    if (!self->_listening) [self freeModels];
    resolve(nil);
  });
}

- (void)freeModels {
  if (_models) {
    tinyasr_free(_models);
    _models = NULL;
    _modelKey = nil;
  }
}

static uint32_t performanceCores(void) {
  int cores = 0;
  size_t size = sizeof(cores);
  if (sysctlbyname("hw.perflevel0.physicalcpu", &cores, &size, NULL, 0) != 0 || cores <= 0) cores = 2;
  return (uint32_t)MIN(cores, 4);
}

- (BOOL)loadModel:(NSString *)modelPath vad:(NSString *)vadPath error:(NSString **)error {
  NSString *key = [NSString stringWithFormat:@"%@|%@", modelPath, vadPath];
  if (_models && [_modelKey isEqualToString:key]) return YES;
  [self freeModels];
  char err[512] = {0};
  _models = tinyasr_load_file(modelPath.fileSystemRepresentation, vadPath.fileSystemRepresentation,
                              err, sizeof err);
  if (!_models) {
    *error = [NSString stringWithUTF8String:err] ?: @"The speech model could not be loaded.";
    return NO;
  }
  tinyasr_set_threads(_models, performanceCores());
  _modelKey = key;
  return YES;
}

#pragma mark - Transcript

- (void)applyEvents:(const char *)json {
  if (json == NULL || json[0] == '\0') return;
  NSData *data = [NSData dataWithBytesNoCopy:(void *)json length:strlen(json) freeWhenDone:NO];
  NSArray *events = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
  if (![events isKindOfClass:[NSArray class]]) return;
  for (NSDictionary *event in events) {
    if (![event isKindOfClass:[NSDictionary class]]) continue;
    NSString *type = event[@"type"];
    if ([type isEqualToString:@"commit"]) {
      NSArray *words = event[@"words"];
      if ([words isKindOfClass:[NSArray class]]) [_committed addObjectsFromArray:words];
      _open = @[];
      _tail = @[];
    } else if ([type isEqualToString:@"replace"]) {
      NSArray *words = event[@"words"];
      _committed = [([words isKindOfClass:[NSArray class]] ? words : @[]) mutableCopy];
      _open = @[];
      _tail = @[];
    } else if ([type isEqualToString:@"partial"]) {
      NSArray *open = event[@"open"];
      NSArray *tail = event[@"tail"];
      _open = [open isKindOfClass:[NSArray class]] ? open : @[];
      _tail = [tail isKindOfClass:[NSArray class]] ? tail : @[];
    }
  }
  NSString *text = [self assembleText];
  if (![text isEqualToString:_shownText]) {
    _shownText = text;
    _lastChange = CFAbsoluteTimeGetCurrent();
    if (text.length > 0) _heardWords = YES;
  }
}

- (NSString *)assembleText {
  NSMutableString *out = [NSMutableString new];
  for (NSArray *list in @[ _committed, _open, _tail ]) {
    for (NSDictionary *word in list) {
      NSString *t = [word isKindOfClass:[NSDictionary class]] ? word[@"text"] : nil;
      if (![t isKindOfClass:[NSString class]] || t.length == 0) continue;
      BOOL join = [word[@"join"] boolValue];
      if (out.length > 0 && !join) [out appendString:@" "];
      [out appendString:t];
    }
  }
  return [out stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
}

#pragma mark - Session

RCT_EXPORT_METHOD(startListening:(NSDictionary *)options
                  resolve:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  NSString *language = [options[@"language"] isKindOfClass:[NSString class]] ? options[@"language"] : @"en";
  NSString *modelPath = options[@"modelPath"];
  NSString *vadPath = options[@"vadPath"];
  NSArray *hotwords = [options[@"contextualStrings"] isKindOfClass:[NSArray class]] ? options[@"contextualStrings"] : @[];
  if (![modelPath isKindOfClass:[NSString class]] || ![vadPath isKindOfClass:[NSString class]]) {
    reject(@"NO_MODEL", @"No speech model is downloaded for this language.", nil);
    return;
  }

  dispatch_async(_queue, ^{
    if (self->_listening) {
      reject(@"ALREADY_LISTENING", @"Dictation is already running.", nil);
      return;
    }
    NSString *loadError = nil;
    if (![self loadModel:modelPath vad:vadPath error:&loadError]) {
      reject(@"LOAD_FAILED", loadError, nil);
      return;
    }
    char err[512] = {0};
    tinyasr_session *session = tinyasr_session_new(self->_models, language.UTF8String, NULL, 0, 0, err, sizeof err);
    if (!session) {
      reject(@"SESSION_FAILED", [NSString stringWithUTF8String:err] ?: @"Could not start the recognizer.", nil);
      return;
    }
    if (hotwords.count > 0) {
      NSString *joined = [hotwords componentsJoinedByString:@", "];
      tinyasr_session_set_context(session, NULL, joined.UTF8String, NULL, kContextScore);
    }
    self->_session = session;
    [self->_committed removeAllObjects];
    self->_open = @[];
    self->_tail = @[];
    self->_shownText = @"";
    self->_sentText = @"";
    self->_heardWords = NO;
    self->_level = 0;
    self->_startedAt = CFAbsoluteTimeGetCurrent();
    self->_lastChange = self->_startedAt;
    self->_idleGeneration++;

    NSString *audioError = nil;
    if (![self startAudio:&audioError]) {
      tinyasr_session_free(self->_session);
      self->_session = NULL;
      reject(@"START_FAILED", audioError, nil);
      return;
    }
    self->_listening = YES;
    [self startTicker];
    resolve(nil);
  });
}

RCT_EXPORT_METHOD(stopListening:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  dispatch_async(_queue, ^{
    if (!self->_listening) {
      resolve(self->_shownText ?: @"");
      return;
    }
    resolve([self finishWithReason:@"stopped"]);
  });
}

RCT_EXPORT_METHOD(cancelListening:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject) {
  dispatch_async(_queue, ^{
    if (self->_listening) {
      [self stopAudioAndTicker];
      if (self->_session) {
        tinyasr_session_free(self->_session);
        self->_session = NULL;
      }
      self->_listening = NO;
      [self emit:@"onSessionEnded" body:@{ @"reason" : @"cancelled" }];
      [self scheduleIdleFree];
    }
    [self->_committed removeAllObjects];
    self->_open = @[];
    self->_tail = @[];
    self->_shownText = @"";
    resolve(nil);
  });
}

/// On _queue: ends the session, sends the final text, then onSessionEnded. Returns the text.
- (NSString *)finishWithReason:(NSString *)reason {
  [self stopAudioAndTicker];
  if (_session) {
    [self applyEvents:tinyasr_session_finish(_session)];
    // The partial's "..." for an unfinished thought is display only: the transcript is the words.
    _open = @[];
    _tail = @[];
    _shownText = [self assembleText];
    tinyasr_session_free(_session);
    _session = NULL;
  }
  _listening = NO;
  NSString *text = _shownText ?: @"";
  [self emit:@"onPartialResult" body:@{ @"text" : text, @"isFinal" : @YES }];
  [self emit:@"onSessionEnded" body:@{ @"reason" : reason }];
  [self scheduleIdleFree];
  return text;
}

- (void)scheduleIdleFree {
  NSUInteger generation = ++_idleGeneration;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kIdleFreeAfter * NSEC_PER_SEC)), _queue, ^{
    if (!self->_listening && self->_idleGeneration == generation) [self freeModels];
  });
}

- (void)pushSamples:(const float *)pcm count:(size_t)n {
  if (!_listening || !_session || n == 0) return;
  [self applyEvents:tinyasr_session_push(_session, pcm, n)];
}

#pragma mark - Ticker (partials, level, silence)

- (void)startTicker {
  _ticker = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, _queue);
  dispatch_source_set_timer(_ticker, dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kTickSeconds * NSEC_PER_SEC)),
                            (uint64_t)(kTickSeconds * NSEC_PER_SEC), (uint64_t)(0.01 * NSEC_PER_SEC));
  __weak NativeTinyAsr *weakSelf = self;
  dispatch_source_set_event_handler(_ticker, ^{ [weakSelf tick]; });
  dispatch_resume(_ticker);
}

- (void)tick {
  if (!_listening) return;
#if DEBUG
  if (_debugPcm) [self feedDebugChunk];
  if (!_listening) return;
#endif
  if (![_shownText isEqualToString:_sentText]) {
    _sentText = _shownText;
    [self emit:@"onPartialResult" body:@{ @"text" : _shownText, @"isFinal" : @NO }];
  }
  [self emit:@"onAudioLevel" body:@{ @"level" : @(_level) }];
  CFAbsoluteTime now = CFAbsoluteTimeGetCurrent();
  double quiet = now - _lastChange;
  if ((_heardWords && quiet >= kSilenceTimeout) || (!_heardWords && quiet >= kNoSpeechTimeout)) {
    [self finishWithReason:@"silence"];
  }
}

- (void)stopAudioAndTicker {
  if (_ticker) {
    dispatch_source_cancel(_ticker);
    _ticker = nil;
  }
#if DEBUG
  _debugPcm = nil;
#endif
  if (_engine) {
    [_engine.inputNode removeTapOnBus:0];
    [_engine stop];
    _engine = nil;
    _converter = nil;
    [[AVAudioSession sharedInstance] setActive:NO
                                   withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation
                                         error:nil];
  }
}

- (void)updateLevel:(const float *)pcm count:(size_t)n {
  if (n == 0) return;
  float sum = 0;
  for (size_t i = 0; i < n; i++) sum += pcm[i] * pcm[i];
  float normalized = fminf(sqrtf(sum / (float)n) * 5.0f, 1.0f);
  _level = _level * 0.7f + normalized * 0.3f;
}

#pragma mark - Audio

- (BOOL)startAudio:(NSString **)error {
#if DEBUG
  if ([self startDebugFeed]) return YES;
#endif
  AVAudioSession *audioSession = [AVAudioSession sharedInstance];
  NSError *err = nil;
  if (![audioSession setCategory:AVAudioSessionCategoryPlayAndRecord
                            mode:AVAudioSessionModeMeasurement
                         options:AVAudioSessionCategoryOptionDefaultToSpeaker | AVAudioSessionCategoryOptionAllowBluetoothHFP
                           error:&err] ||
      ![audioSession setActive:YES withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:&err]) {
    *error = err.localizedDescription ?: @"The microphone could not be opened.";
    return NO;
  }
  if (audioSession.availableInputs.count == 0) {
    *error = @"No microphone is available.";
    return NO;
  }
  AVAudioEngine *engine = [AVAudioEngine new];
  AVAudioInputNode *input = engine.inputNode;
  AVAudioFormat *inFormat = [input outputFormatForBus:0];
  if (inFormat.sampleRate <= 0 || inFormat.channelCount == 0) {
    *error = @"The microphone gives no audio (sample rate 0).";
    return NO;
  }
  _targetFormat = [[AVAudioFormat alloc] initWithCommonFormat:AVAudioPCMFormatFloat32
                                                   sampleRate:kSampleRate
                                                     channels:1
                                                  interleaved:NO];
  _converter = [[AVAudioConverter alloc] initFromFormat:inFormat toFormat:_targetFormat];
  if (!_converter) {
    *error = @"The microphone's audio format is not supported.";
    return NO;
  }
  AVAudioConverter *converter = _converter;
  AVAudioFormat *target = _targetFormat;
  __weak NativeTinyAsr *weakSelf = self;
  [input installTapOnBus:0 bufferSize:4096 format:inFormat block:^(AVAudioPCMBuffer *buffer, AVAudioTime *when) {
    AVAudioFrameCount capacity = (AVAudioFrameCount)(buffer.frameLength * kSampleRate / inFormat.sampleRate) + 64;
    AVAudioPCMBuffer *out = [[AVAudioPCMBuffer alloc] initWithPCMFormat:target frameCapacity:capacity];
    __block BOOL given = NO;
    NSError *convertError = nil;
    [converter convertToBuffer:out error:&convertError withInputFromBlock:^AVAudioBuffer *(AVAudioPacketCount count, AVAudioConverterInputStatus *status) {
      if (given) {
        *status = AVAudioConverterInputStatus_NoDataNow;
        return nil;
      }
      given = YES;
      *status = AVAudioConverterInputStatus_HaveData;
      return buffer;
    }];
    if (convertError || out.frameLength == 0) return;
    NSData *pcm = [NSData dataWithBytes:out.floatChannelData[0] length:out.frameLength * sizeof(float)];
    NativeTinyAsr *strongSelf = weakSelf;
    if (!strongSelf) return;
    dispatch_async(strongSelf->_queue, ^{
      [strongSelf updateLevel:(const float *)pcm.bytes count:pcm.length / sizeof(float)];
      [strongSelf pushSamples:(const float *)pcm.bytes count:pcm.length / sizeof(float)];
    });
  }];
  [engine prepare];
  if (![engine startAndReturnError:&err]) {
    [input removeTapOnBus:0];
    *error = err.localizedDescription ?: @"The microphone could not be started.";
    return NO;
  }
  _engine = engine;
  return YES;
}

/// A phone call or another app took the audio: end the session, keep what was heard.
- (void)audioInterrupted:(NSNotification *)note {
  NSInteger type = [note.userInfo[AVAudioSessionInterruptionTypeKey] integerValue];
  if (type != AVAudioSessionInterruptionTypeBegan) return;
  dispatch_async(_queue, ^{
    if (!self->_listening) return;
    [self emit:@"onError" body:@{ @"code" : @"INTERRUPTED", @"message" : @"The microphone was taken by another app or a call." }];
    [self finishWithReason:@"error"];
  });
}

#if DEBUG
#pragma mark - Development feed (DEBUG builds only)

- (BOOL)startDebugFeed {
  NSString *docs = NSSearchPathForDirectoriesInDomains(NSDocumentDirectory, NSUserDomainMask, YES).firstObject;
  NSString *path = [docs stringByAppendingPathComponent:@"tinyasr-debug.wav"];
  NSData *wav = [NSData dataWithContentsOfFile:path];
  if (wav.length < 44) return NO;
  const uint8_t *b = (const uint8_t *)wav.bytes;
  NSUInteger size = wav.length, i = 12;
  while (i + 8 <= size) {
    uint32_t chunk = b[i + 4] | b[i + 5] << 8 | b[i + 6] << 16 | (uint32_t)b[i + 7] << 24;
    if (memcmp(b + i, "data", 4) == 0) {
      NSUInteger samples = MIN((NSUInteger)chunk, size - i - 8) / 2;
      NSMutableData *pcm = [NSMutableData dataWithLength:samples * sizeof(float)];
      float *f = (float *)pcm.mutableBytes;
      for (NSUInteger k = 0; k < samples; k++) {
        f[k] = (int16_t)(b[i + 8 + 2 * k] | b[i + 9 + 2 * k] << 8) / 32768.0f;
      }
      _debugPcm = pcm;
      _debugOffset = 0;
      NSLog(@"[NativeTinyAsr] DEBUG: feeding %@ (%lu samples) instead of the mic", path, (unsigned long)samples);
      return YES;
    }
    i += 8 + chunk + (chunk & 1);
  }
  return NO;
}

- (void)feedDebugChunk {
  const NSUInteger n = (NSUInteger)(kSampleRate * kTickSeconds);
  NSUInteger total = _debugPcm.length / sizeof(float);
  if (_debugOffset < total) {
    NSUInteger count = MIN(n, total - _debugOffset);
    const float *pcm = (const float *)_debugPcm.bytes + _debugOffset;
    _debugOffset += count;
    [self updateLevel:pcm count:count];
    [self pushSamples:pcm count:count];
  } else {
    float silence[1600] = {0};
    _level = _level * 0.7f;
    [self pushSamples:silence count:n];
  }
}
#endif

@end
