cmake_minimum_required(VERSION 3.22.1)
project("shadecode_cortex_native" LANGUAGES C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include(FetchContent)

# Pin to a full immutable commit so CI and local Android builds use the same API surface.
FetchContent_Declare(
    llama_cpp
    GIT_REPOSITORY https://github.com/ggml-org/llama.cpp.git
    GIT_TAG 4bc272fd729bd094c0422e4b8353da8d2fec91f8
    GIT_SHALLOW FALSE
)

set(LLAMA_BUILD_COMMON ON CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TOOLS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_APP OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_UI OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_LLAMAFILE OFF CACHE BOOL "" FORCE)
set(BUILD_SHARED_LIBS ON CACHE BOOL "" FORCE)

if(ANDROID_ABI STREQUAL "arm64-v8a")
    set(GGML_CPU_KLEIDIAI ON CACHE BOOL "" FORCE)
elseif(ANDROID_ABI STREQUAL "armeabi-v7a")
    # Cortex-A7 devices (including itel A56) are 32-bit ARMv7 with NEON.
    # Keep the baseline at ARMv7-A; do not enable ARMv8-only kernels.
    set(GGML_CPU_KLEIDIAI OFF CACHE BOOL "" FORCE)
    set(GGML_CPU_ARM_ARCH "armv7-a" CACHE STRING "" FORCE)
elseif(ANDROID_ABI STREQUAL "x86_64")
    set(GGML_CPU_KLEIDIAI OFF CACHE BOOL "" FORCE)
else()
    message(FATAL_ERROR "Unsupported Shadecode Cortex Android ABI: ${ANDROID_ABI}")
endif()

FetchContent_MakeAvailable(llama_cpp)

# Build a minimal, pinned Flite runtime as part of this ABI's native build.
# The upstream project uses Autoconf/Make, so keep it in an isolated
# ExternalProject and expose only its installed static libraries to JNI.
include(ExternalProject)
find_program(FLITE_MAKE_EXECUTABLE make REQUIRED)

if(ANDROID_ABI STREQUAL "arm64-v8a")
    set(FLITE_HOST "aarch64-linux-android")
    set(FLITE_CLANG_TARGET "aarch64-linux-android")
elseif(ANDROID_ABI STREQUAL "armeabi-v7a")
    set(FLITE_HOST "armv7a-linux-androideabi")
    set(FLITE_CLANG_TARGET "armv7a-linux-androideabi")
elseif(ANDROID_ABI STREQUAL "x86_64")
    set(FLITE_HOST "x86_64-linux-android")
    set(FLITE_CLANG_TARGET "x86_64-linux-android")
else()
    message(FATAL_ERROR "Flite is not configured for ABI: ${ANDROID_ABI}")
endif()

set(FLITE_INSTALL_DIR "${CMAKE_CURRENT_BINARY_DIR}/flite-install")
set(FLITE_SOURCE_DIR "${CMAKE_CURRENT_BINARY_DIR}/flite-src")
# Compile Flite against the app minimum API. The parent Android toolchain may target a newer compile SDK that the installed NDK does not expose as an Android platform API.
set(FLITE_ANDROID_API 26)
set(FLITE_CFLAGS "-O2 -fPIC --target=${FLITE_CLANG_TARGET}${FLITE_ANDROID_API} --sysroot=${CMAKE_SYSROOT}")

ExternalProject_Add(flitetts_external
    GIT_REPOSITORY https://github.com/grammatek/Flite.git
    GIT_TAG f794935bb1134fbdea5e21064448ec17cb5ee316
    GIT_SHALLOW FALSE
    SOURCE_DIR "${FLITE_SOURCE_DIR}"
    UPDATE_COMMAND ""
    PATCH_COMMAND ${CMAKE_COMMAND} -E copy
        "${CMAKE_CURRENT_SOURCE_DIR}/flite/scstudent.lv"
        "${FLITE_SOURCE_DIR}/config/scstudent.lv"
    CONFIGURE_COMMAND ${CMAKE_COMMAND} -E env
        CC=${CMAKE_C_COMPILER}
        AR=${CMAKE_AR}
        RANLIB=${CMAKE_RANLIB}
        "CFLAGS=${FLITE_CFLAGS}"
        "${FLITE_SOURCE_DIR}/configure"
        --host=${FLITE_HOST}
        --prefix=${FLITE_INSTALL_DIR}
        --with-audio=none
        --with-langvox=scstudent
        --disable-shared
    BUILD_IN_SOURCE TRUE
    # Flite generates flite_voice_list.c as a side effect of its main
    # executable target. Its legacy Makefile also lists that generated file
    # as a top-level goal, so parallel make can race and report no rule for it.
    # Keep this small runtime build serial; the parent Android build still
    # parallelizes independent native targets and ABIs.
    BUILD_COMMAND ${FLITE_MAKE_EXECUTABLE} -j1
    # Upstream make install also installs optional command-line utilities.
    # Cross-compiling for Android does not produce every host utility (for
    # example flite_time), so install only the headers and static libraries
    # that the app links. The helper fails loudly if any required archive is
    # missing rather than producing a partially usable native runtime.
    INSTALL_COMMAND ${CMAKE_COMMAND}
        -DFLITE_SOURCE_DIR=${FLITE_SOURCE_DIR}
        -DFLITE_INSTALL_DIR=${FLITE_INSTALL_DIR}
        -DFLITE_HOST=${FLITE_HOST}
        -P ${CMAKE_CURRENT_SOURCE_DIR}/flite/install.cmake
    BUILD_BYPRODUCTS
        "${FLITE_INSTALL_DIR}/lib/libflite_cmu_us_kal.a"
        "${FLITE_INSTALL_DIR}/lib/libflite_usenglish.a"
        "${FLITE_INSTALL_DIR}/lib/libflite_cmulex.a"
        "${FLITE_INSTALL_DIR}/lib/libflite.a"
)

add_library(shadecode_cortex_native SHARED
    shadecode_cortex_jni.cpp
    shadecode_speech_jni.cpp
)
add_dependencies(shadecode_cortex_native flitetts_external)

target_include_directories(shadecode_cortex_native PRIVATE
    ${llama_cpp_SOURCE_DIR}
    ${llama_cpp_SOURCE_DIR}/include
    ${llama_cpp_SOURCE_DIR}/common
    ${llama_cpp_SOURCE_DIR}/ggml/include
    ${llama_cpp_SOURCE_DIR}/ggml/src
    "${FLITE_INSTALL_DIR}/include/flite"
)

target_link_libraries(shadecode_cortex_native PRIVATE
    llama
    llama-common
    "${FLITE_INSTALL_DIR}/lib/libflite_cmu_us_kal.a"
    "${FLITE_INSTALL_DIR}/lib/libflite_usenglish.a"
    "${FLITE_INSTALL_DIR}/lib/libflite_cmulex.a"
    "${FLITE_INSTALL_DIR}/lib/libflite.a"
    m
    android
    log
)

target_compile_options(shadecode_cortex_native PRIVATE -ffunction-sections -fdata-sections)
target_link_options(shadecode_cortex_native PRIVATE -Wl,--gc-sections)
