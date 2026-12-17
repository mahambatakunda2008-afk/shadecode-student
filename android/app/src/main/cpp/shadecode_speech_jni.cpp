#include <jni.h>
#include <algorithm>
#include <mutex>
#include <string>

extern "C" {
#include "flite.h"
#include "cst_wave.h"
cst_voice *register_cmu_us_kal(const char *voxdir);
}

namespace {
std::mutex g_flite_mutex;
cst_voice *g_flite_voice = nullptr;

cst_voice *voice() {
    if (g_flite_voice) return g_flite_voice;
    flite_init();
    g_flite_voice = register_cmu_us_kal(nullptr);
    return g_flite_voice;
}
}

extern "C" JNIEXPORT jint JNICALL
Java_com_shadecode_student_NativeFliteEngine_nativeSampleRate(JNIEnv *, jobject) {
    std::lock_guard<std::mutex> guard(g_flite_mutex);
    cst_voice *v = voice();
    if (!v) return 0;
    const cst_val *rate = feat_val(v->features, "sample_rate");
    return rate ? val_int(rate) : 8000;
}

extern "C" JNIEXPORT jshortArray JNICALL
Java_com_shadecode_student_NativeFliteEngine_nativeSynthesize(
    JNIEnv *env, jobject, jstring text) {
    if (!text) return nullptr;

    const jsize byteLength = env->GetStringUTFLength(text);
    if (byteLength <= 0 || byteLength > 2000) return nullptr;

    const char *utf = env->GetStringUTFChars(text, nullptr);
    if (!utf) return nullptr;
    const std::string boundedText(utf, static_cast<size_t>(byteLength));
    env->ReleaseStringUTFChars(text, utf);

    std::lock_guard<std::mutex> guard(g_flite_mutex);
    cst_voice *v = voice();
    if (!v) return nullptr;

    cst_wave *wave = flite_text_to_wave(boundedText.c_str(), v);
    if (!wave) return nullptr;

    // The selected Kal voice is mono PCM. Refuse unexpected output rather than
    // interpreting a different layout as mono and playing corrupted audio.
    if (wave->num_channels != 1 || wave->num_samples <= 0 ||
        wave->num_samples > 800000 || !wave->samples) {
        delete_wave(wave);
        return nullptr;
    }

    jshortArray result = env->NewShortArray(static_cast<jsize>(wave->num_samples));
    if (result) {
        env->SetShortArrayRegion(
            result, 0, static_cast<jsize>(wave->num_samples),
            reinterpret_cast<const jshort *>(wave->samples));
    }
    delete_wave(wave);
    return result;
}
