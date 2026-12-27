#pragma once

#include <jsi/jsi.h>
#include <cstdint>
#include <memory>

namespace unikit::minimal {
namespace jsi = facebook::jsi;

struct Frame {
  uint8_t* data;
  size_t len;
};

extern "C" Frame unikit_static_contract();
extern "C" Frame unikit_static_invoke(const uint8_t*, size_t);
extern "C" void unikit_static_free(Frame);

class Response final : public jsi::MutableBuffer {
 public:
  Response() = default;
  Response(const Response&) = delete;
  Response& operator=(const Response&) = delete;
  ~Response() override { unikit_static_free(frame); }
  size_t size() const override { return frame.len; }
  uint8_t* data() override { return frame.data; }
  Frame frame{};
};

inline void install(jsi::Runtime& rt) {
  jsi::Object native(rt);
  native.setProperty(rt, "getContractHash", jsi::Function::createFromHostFunction(
      rt, jsi::PropNameID::forAscii(rt, "getContractHash"), 0,
      [](jsi::Runtime& rt, const jsi::Value&, const jsi::Value*, size_t) {
        auto result = std::make_shared<Response>();
        result->frame = unikit_static_contract();
        return jsi::ArrayBuffer(rt, std::move(result));
      }));
  native.setProperty(rt, "invokeFrame", jsi::Function::createFromHostFunction(
      rt, jsi::PropNameID::forAscii(rt, "invokeFrame"), 1,
      [](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
        if (count != 1 || !args[0].isObject() || !args[0].asObject(rt).isArrayBuffer(rt)) {
          throw jsi::JSError(rt, "Expected one ArrayBuffer");
        }
        auto buffer = args[0].asObject(rt).getArrayBuffer(rt);
        auto result = std::make_shared<Response>();
        result->frame = unikit_static_invoke(buffer.data(rt), buffer.size(rt));
        return jsi::ArrayBuffer(rt, std::move(result));
      }));
  rt.global().setProperty(rt, "__unikitNative", std::move(native));
}
}
