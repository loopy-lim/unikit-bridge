#import <React/RCTBridgeModule.h>
#import <ReactCommon/CallInvoker.h>
#import <ReactCommon/RCTTurboModule.h>
#import <jsi/jsi.h>

#ifndef RCT_NEW_ARCH_ENABLED
#import <React/RCTBridge+Private.h>
#endif

#include <cstdlib>
#include <exception>

#import "UnikitJSIBridge.hpp"

namespace {
using facebook::jsi::Runtime;
using facebook::jsi::Value;
using facebook::react::CallInvoker;

void installUnikit(Runtime &runtime, const std::shared_ptr<CallInvoker> &invoker) {
  const char *hotCoreDir = std::getenv("UNIKIT_HOT_CORE_DIR");
  if (hotCoreDir != nullptr && hotCoreDir[0] != '\0') {
    unikit_bridge::core::configureHotCore(hotCoreDir);
    unikit_bridge::core::pollHotCoreOnce();
    unikit_bridge::core::startHotCorePolling();
  }
  unikit_bridge::installUnikitJSIWithInvoker(runtime, std::static_pointer_cast<void>(invoker));
}

#ifdef RCT_NEW_ARCH_ENABLED
class UnikitTurboModule final : public facebook::react::ObjCTurboModule {
 public:
  explicit UnikitTurboModule(const InitParams &params) : ObjCTurboModule(params) {
    methodMap_["install"] = {0, install};
  }

 private:
  static Value install(Runtime &runtime, facebook::react::TurboModule &module,
                       const Value *, size_t) {
    const auto &invoker = static_cast<UnikitTurboModule &>(module).jsInvoker_;
    if (!invoker) {
      throw facebook::jsi::JSError(runtime, "UnikitJSI requires a JS CallInvoker");
    }
    installUnikit(runtime, invoker);
    return Value(true);
  }
};
#endif
}

#ifdef RCT_NEW_ARCH_ENABLED
@interface UnikitBridge : NSObject <RCTBridgeModule, RCTTurboModule>
#else
@interface UnikitBridge : NSObject <RCTBridgeModule>
#endif
@end

@implementation UnikitBridge

RCT_EXPORT_MODULE(UnikitBridge)

- (dispatch_queue_t)methodQueue {
  return RCTJSThread;
}

- (void)invalidate {
  unikit_bridge::invalidateUnikitJSI();
}

#ifdef RCT_NEW_ARCH_ENABLED
- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params {
  return std::make_shared<UnikitTurboModule>(params);
}
#else
RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(install) {
  RCTCxxBridge *bridge = (RCTCxxBridge *)[RCTBridge currentBridge];
  if (!bridge) {
    @throw [NSException exceptionWithName:@"ERR_NO_BRIDGE"
                                  reason:@"[RCTBridge currentBridge] returned nil"
                                userInfo:nil];
  }
  auto *runtime = static_cast<Runtime *>(bridge.runtime);
  if (!runtime) {
    @throw [NSException exceptionWithName:@"ERR_NO_RUNTIME"
                                  reason:@"UnikitJSI requires the current JS Runtime"
                                userInfo:nil];
  }
  auto invoker = [bridge jsCallInvoker];
  if (!invoker) {
    @throw [NSException exceptionWithName:@"ERR_NO_CALL_INVOKER"
                                  reason:@"UnikitJSI requires a JS CallInvoker"
                                userInfo:nil];
  }
  try {
    installUnikit(*runtime, invoker);
    return @(YES);
  } catch (const std::exception &error) {
    NSString *message = [NSString stringWithUTF8String:error.what()];
    @throw [NSException exceptionWithName:@"ERR_INSTALL"
                                  reason:message ?: @"Unknown C++ error"
                                userInfo:nil];
  } catch (...) {
    @throw [NSException exceptionWithName:@"ERR_INSTALL"
                                  reason:@"Unknown native error"
                                userInfo:nil];
  }
}
#endif

@end
