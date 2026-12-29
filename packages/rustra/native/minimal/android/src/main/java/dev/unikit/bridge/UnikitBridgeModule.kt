package dev.unikit.bridge

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class UnikitBridgeModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  companion object { init { System.loadLibrary("unikit_bridge") } }
  override fun getName() = "UnikitBridge"
  private external fun nativeInstall(pointer: Long): Boolean

  @ReactMethod
  fun install(promise: Promise) {
    val queue = reactApplicationContext.jsMessageQueueThread
    if (queue == null || !queue.runOnQueue {
        val pointer = reactApplicationContext.javaScriptContextHolder?.get() ?: 0L
        promise.resolve(nativeInstall(pointer))
      }) {
      promise.reject("ERR_NO_RUNTIME", "JS queue unavailable")
    }
  }
}
