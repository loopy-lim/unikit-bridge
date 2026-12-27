cmake_minimum_required(VERSION 3.18.1)
project(unikit_bridge)
find_package(ReactAndroid REQUIRED CONFIG)
add_library(unikit_bridge SHARED install.cpp)
target_compile_features(unikit_bridge PRIVATE cxx_std_20)
target_compile_options(unikit_bridge PRIVATE -Oz -fvisibility=hidden -fvisibility-inlines-hidden)
if(ANDROID_ABI STREQUAL "arm64-v8a")
  target_compile_options(unikit_bridge PRIVATE -mno-outline-atomics)
endif()
set(exports ${CMAKE_CURRENT_SOURCE_DIR}/exports.map)
set_property(TARGET unikit_bridge APPEND PROPERTY LINK_DEPENDS ${exports})
target_link_options(unikit_bridge PRIVATE -Wl,--gc-sections -Wl,--icf=safe -Wl,--as-needed
  -Wl,--version-script=${exports} -Wl,--no-undefined-version)
target_link_libraries(unikit_bridge PRIVATE
  ${CMAKE_CURRENT_SOURCE_DIR}/src/main/cpp/libs/${ANDROID_ABI}/libunikit_rn_minimal.a
  ReactAndroid::jsi)
