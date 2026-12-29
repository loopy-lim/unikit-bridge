#import <React/RCTBridge+Private.h>
#import <React/RCTBridgeModule.h>
#include "../StaticFrames.hpp"

@interface UnikitBridge : NSObject <RCTBridgeModule>
@end

@implementation UnikitBridge
RCT_EXPORT_MODULE(UnikitBridge)

- (dispatch_queue_t)methodQueue {
  return RCTJSThread;
}

RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(install) {
  auto *bridge = (RCTCxxBridge *)[RCTBridge currentBridge];
  auto *runtime = static_cast<facebook::jsi::Runtime *>(bridge.runtime);
  if (!runtime) return @(NO);
  try {
    unikit::minimal::install(*runtime);
    return @(YES);
  } catch (...) {
    return @(NO);
  }
}
@end
