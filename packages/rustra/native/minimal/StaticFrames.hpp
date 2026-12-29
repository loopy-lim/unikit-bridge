#pragma once

#include <cstdint>
#include <jsi/jsi.h>
#include <memory>
#include <vector>

namespace unikit::minimal {
namespace jsi = facebook::jsi;

struct Frame {
  uint8_t* data;
  size_t len;
};

extern "C" Frame unikit_static_contract();
extern "C" Frame unikit_static_invoke(const uint8_t*, size_t);
extern "C" void unikit_static_free(Frame);
extern "C"
#if defined(__APPLE__)
__attribute__((weak_import))
#else
__attribute__((weak))
#endif
Frame unikit_static_invoke_batch(Frame*, size_t);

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

inline jsi::ArrayBuffer request(jsi::Runtime& rt, const jsi::Value& value) {
  auto object = value.asObject(rt);
  if (!object.isArrayBuffer(rt)) throw jsi::JSError(rt, "Expected ArrayBuffer");
  return std::move(object).getArrayBuffer(rt);
}

inline jsi::Value batch(jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, size_t count) {
  if (count != 1) throw jsi::JSError(rt, "Expected one ArrayBuffer array");
  auto inputs = args[0].asObject(rt).asArray(rt);
  const auto size = inputs.size(rt);
  if (size > 64) throw jsi::JSError(rt, "Expected at most 64 frames");
  jsi::Array responses(rt, size);
  if (!size) return responses;
  auto view = rt.global().getPropertyAsFunction(rt, "Uint8Array");
  std::vector<jsi::ArrayBuffer> buffers;
  buffers.reserve(size);
  for (size_t i = 0; i < size; ++i) {
    buffers.push_back(request(rt, inputs.getValueAtIndex(rt, i)));
  }
  Frame frames[64];
  for (size_t i = 0; i < size; ++i) {
    frames[i] = {buffers[i].data(rt), buffers[i].size(rt)};
  }
  auto result = std::make_shared<Response>();
  result->frame = unikit_static_invoke_batch(frames, size);
  jsi::ArrayBuffer buffer(rt, std::move(result));
  size_t offset = 0;
  for (size_t i = 0; i < size; ++i) {
    responses.setValueAtIndex(rt, i, view.callAsConstructor(
        rt, buffer, static_cast<double>(offset), static_cast<double>(frames[i].len)));
    offset += frames[i].len;
  }
  return responses;
}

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
        if (count != 1) throw jsi::JSError(rt, "Expected one ArrayBuffer");
        auto buffer = request(rt, args[0]);
        auto result = std::make_shared<Response>();
        result->frame = unikit_static_invoke(buffer.data(rt), buffer.size(rt));
        return jsi::ArrayBuffer(rt, std::move(result));
      }));
  if (unikit_static_invoke_batch) {
    native.setProperty(rt, "invokeFrameBatch", jsi::Function::createFromHostFunction(
        rt, jsi::PropNameID::forAscii(rt, "invokeFrameBatch"), 1, batch));
  }
  rt.global().setProperty(rt, "__unikitNative", std::move(native));
}
}
