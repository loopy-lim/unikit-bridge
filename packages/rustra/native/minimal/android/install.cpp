#include <jni.h>
#include "../StaticFrames.hpp"

extern "C" JNIEXPORT jboolean JNICALL
Java_dev_unikit_bridge_UnikitBridgeModule_nativeInstall(JNIEnv*, jobject, jlong pointer) {
  if (!pointer) return JNI_FALSE;
  try {
    unikit::minimal::install(*reinterpret_cast<facebook::jsi::Runtime*>(pointer));
    return JNI_TRUE;
  } catch (...) {
    return JNI_FALSE;
  }
}
