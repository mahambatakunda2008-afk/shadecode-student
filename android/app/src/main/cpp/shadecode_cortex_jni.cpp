#include <jni.h>
#include <algorithm>
#include <string>
#include <vector>
#include <utility>
#include <cstdlib>
#include <limits>
#include <new>
#include <exception>
#include <unistd.h>

#include "llama.h"
#include "common.h"
#include "utf8_codec.h"

namespace {
constexpr int kContext = 2048;
constexpr int kBatch = 256;
constexpr int kMaxThreads = 4;

llama_model * g_model = nullptr;
llama_context * g_context = nullptr;
llama_batch g_batch{};
llama_sampler * g_sampler = nullptr;

bool batch_has_storage() {
    return g_batch.token || g_batch.embd || g_batch.pos || g_batch.n_seq_id ||
           g_batch.seq_id || g_batch.logits;
}

void cleanup() {
    if (g_sampler) {
        llama_sampler_free(g_sampler);
        g_sampler = nullptr;
    }
    if (batch_has_storage()) {
        llama_batch_free(g_batch);
        g_batch = {};
    }
    if (g_context) {
        llama_free(g_context);
        g_context = nullptr;
    }
    if (g_model) {
        llama_model_free(g_model);
        g_model = nullptr;
    }
}

bool cleanup_noexcept() noexcept {
    try { cleanup(); return true; }
    catch (...) { return false; }
}

bool backend_free_noexcept() noexcept {
    try { llama_backend_free(); return true; }
    catch (...) { return false; }
}

bool init_batch(int32_t token_capacity, int32_t sequence_capacity) {
    // llama_batch_init() allocates several buffers without checking each
    // allocation. Under memory pressure it can dereference a null seq_id
    // array before returning. Allocate the same public batch layout safely.
    g_batch = {};
    g_batch.token = static_cast<llama_token *>(std::calloc(token_capacity, sizeof(llama_token)));
    g_batch.pos = static_cast<llama_pos *>(std::calloc(token_capacity, sizeof(llama_pos)));
    g_batch.n_seq_id = static_cast<int32_t *>(std::calloc(token_capacity, sizeof(int32_t)));
    g_batch.seq_id = static_cast<llama_seq_id **>(
        std::calloc(static_cast<size_t>(token_capacity) + 1, sizeof(llama_seq_id *)));
    g_batch.logits = static_cast<int8_t *>(std::calloc(token_capacity, sizeof(int8_t)));

    if (!g_batch.token || !g_batch.pos || !g_batch.n_seq_id ||
        !g_batch.seq_id || !g_batch.logits) {
        return false;
    }

    // calloc leaves a null sentinel at seq_id[token_capacity]. Allocate
    // entries in order so llama_batch_free() can safely release a partial batch.
    for (int32_t i = 0; i < token_capacity; ++i) {
        g_batch.seq_id[i] = static_cast<llama_seq_id *>(
            std::calloc(sequence_capacity, sizeof(llama_seq_id)));
        if (!g_batch.seq_id[i]) return false;
    }
    return true;
}

bool runtime_ready() {
    // A model/context/sampler without the batch buffers is not safe to generate with.
    return g_model && g_context && g_sampler && g_batch.token && g_batch.pos &&
           g_batch.n_seq_id && g_batch.seq_id && g_batch.logits;
}

bool jstring_to_string(JNIEnv * env, jstring value, std::string & result) {
    if (!value) return false;
    const jsize length = env->GetStringLength(value);
    const jchar * chars = env->GetStringChars(value, nullptr);
    if (!chars) return false;
    try {
        std::vector<shadecode::unicode::Utf16Unit> units;
        units.reserve(static_cast<size_t>(length));
        for (jsize i = 0; i < length; ++i) units.push_back(static_cast<uint16_t>(chars[i]));
        std::string utf8;
        shadecode::unicode::utf16_to_utf8(units, utf8);
        env->ReleaseStringChars(value, chars);
        result.swap(utf8);
        return true;
    } catch (const std::bad_alloc &) {
        env->ReleaseStringChars(value, chars);
        jclass errorClass = env->FindClass("java/lang/OutOfMemoryError");
        if (errorClass) env->ThrowNew(errorClass, "Unable to convert prompt to UTF-8");
        return false;
    }
}

bool decode(const std::vector<llama_token> & tokens) {
    if (!g_context || !runtime_ready()) return false;
    for (size_t offset = 0; offset < tokens.size(); offset += kBatch) {
        const size_t count = std::min(tokens.size() - offset, static_cast<size_t>(kBatch));
        common_batch_clear(g_batch);
        for (size_t i = 0; i < count; ++i) {
            common_batch_add(g_batch, tokens[offset + i], static_cast<llama_pos>(offset + i), {0}, i + 1 == count);
        }
        if (llama_decode(g_context, g_batch) != 0) return false;
    }
    return true;
}

jstring new_java_string_from_utf8(JNIEnv * env, const std::string & utf8) {
    try {
        std::vector<shadecode::unicode::Utf16Unit> units;
        shadecode::unicode::utf8_to_utf16(utf8, units);
        if (units.size() > static_cast<size_t>(std::numeric_limits<jsize>::max())) {
            jclass errorClass = env->FindClass("java/lang/OutOfMemoryError");
            if (errorClass) env->ThrowNew(errorClass, "Generated text exceeds Java string limits");
            return nullptr;
        }
        // Copy into actual jchar objects instead of reinterpreting uint16_t
        // storage, avoiding assumptions about typedef aliasing.
        std::vector<jchar> chars;
        chars.reserve(units.size());
        for (const auto unit : units) chars.push_back(static_cast<jchar>(unit));
        return env->NewString(chars.empty() ? nullptr : chars.data(), static_cast<jsize>(chars.size()));
    } catch (const std::bad_alloc &) {
        jclass errorClass = env->FindClass("java/lang/OutOfMemoryError");
        if (errorClass) env->ThrowNew(errorClass, "Unable to allocate generated text");
        return nullptr;
    }
}


void throw_java_runtime_exception(JNIEnv * env, const char * message) {
    // Never overwrite an exception already raised by JNI (for example OOM).
    if (env->ExceptionCheck()) return;
    jclass errorClass = env->FindClass("java/lang/RuntimeException");
    if (errorClass) env->ThrowNew(errorClass, message);
}

llama_sampler * create_sampler() {
    llama_sampler_chain_params params = llama_sampler_chain_default_params();
    llama_sampler * chain = llama_sampler_chain_init(params);
    if (!chain) return nullptr;

    // Build the complete chain before transferring ownership to it. Some
    // sampler constructors can fail under memory pressure.
    llama_sampler * top_k = llama_sampler_init_top_k(40);
    llama_sampler * top_p = llama_sampler_init_top_p(0.95f, 1);
    llama_sampler * temperature = llama_sampler_init_temp(0.25f);
    llama_sampler * distribution = llama_sampler_init_dist(0x5CADEC0u);
    if (!top_k || !top_p || !temperature || !distribution) {
        if (top_k) llama_sampler_free(top_k);
        if (top_p) llama_sampler_free(top_p);
        if (temperature) llama_sampler_free(temperature);
        if (distribution) llama_sampler_free(distribution);
        llama_sampler_free(chain);
        return nullptr;
    }

    llama_sampler_chain_add(chain, top_k);
    llama_sampler_chain_add(chain, top_p);
    llama_sampler_chain_add(chain, temperature);
    // A distribution sampler must terminate the chain. A greedy sampler here
    // would override temperature/top-p and make the configured sampling ineffective.
    llama_sampler_chain_add(chain, distribution);
    return chain;
}
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeLoad(JNIEnv * env, jobject, jstring path) {
    try {
        cleanup();
        llama_backend_init();

        std::string modelPath;
        if (!jstring_to_string(env, path, modelPath) || modelPath.empty()) {
            llama_backend_free();
            return JNI_FALSE;
        }

        llama_model_params modelParams = llama_model_default_params();
        g_model = llama_model_load_from_file(modelPath.c_str(), modelParams);
        if (!g_model) {
            llama_backend_free();
            return JNI_FALSE;
        }

        llama_context_params contextParams = llama_context_default_params();
        contextParams.n_ctx = std::min(kContext, llama_model_n_ctx_train(g_model));
        contextParams.n_batch = kBatch;
        contextParams.n_ubatch = kBatch;
        const int cores = static_cast<int>(sysconf(_SC_NPROCESSORS_ONLN));
        contextParams.n_threads = std::max(2, std::min(kMaxThreads, cores - 1));
        contextParams.n_threads_batch = contextParams.n_threads;

        g_context = llama_init_from_model(g_model, contextParams);
        if (!g_context) {
            cleanup();
            llama_backend_free();
            return JNI_FALSE;
        }

        if (!init_batch(kBatch, 1)) {
            cleanup();
            llama_backend_free();
            return JNI_FALSE;
        }

        g_sampler = create_sampler();
        if (!g_sampler) {
            cleanup();
            llama_backend_free();
            return JNI_FALSE;
        }
        return runtime_ready() ? JNI_TRUE : JNI_FALSE;
    } catch (const std::bad_alloc &) {
        cleanup_noexcept();
        backend_free_noexcept();
        throw_java_runtime_exception(env, "Not enough memory to initialise the local AI runtime");
        return JNI_FALSE;
    } catch (const std::exception &) {
        cleanup_noexcept();
        backend_free_noexcept();
        throw_java_runtime_exception(env, "The local AI runtime failed during initialisation");
        return JNI_FALSE;
    } catch (...) {
        cleanup_noexcept();
        backend_free_noexcept();
        throw_java_runtime_exception(env, "Unexpected native error during AI runtime initialisation");
        return JNI_FALSE;
    }
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeIsLoaded(JNIEnv *, jobject) {
    return runtime_ready() ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeGenerate(JNIEnv * env, jobject, jstring prompt, jint maxTokens) {
    try {
        if (!runtime_ready()) return nullptr;

        std::string text;
        if (!jstring_to_string(env, prompt, text)) return nullptr;
        auto tokens = common_tokenize(g_context, text, true, true);
        if (tokens.empty()) return nullptr;

        // Reserve context space for the requested answer. Keep the beginning
        // (tutoring instructions) and end (the student's latest question/working)
        // when an unusually long prompt must be shortened.
        const int limit = std::max(16, std::min(static_cast<int>(maxTokens), 512));
        const size_t promptBudget = static_cast<size_t>(std::max(128, kContext - limit - 16));
        if (tokens.size() > promptBudget) {
            const size_t headCount = std::min(static_cast<size_t>(384), promptBudget / 3);
            const size_t tailCount = promptBudget - headCount;
            std::vector<llama_token> bounded;
            bounded.reserve(promptBudget);
            bounded.insert(bounded.end(), tokens.begin(), tokens.begin() + headCount);
            bounded.insert(bounded.end(), tokens.end() - tailCount, tokens.end());
            tokens = std::move(bounded);
        }

        llama_memory_clear(llama_get_memory(g_context), false);
        llama_sampler_reset(g_sampler);
        if (!decode(tokens)) return nullptr;

        std::string output;
        llama_pos position = static_cast<llama_pos>(tokens.size());
        auto * vocab = llama_model_get_vocab(g_model);

        for (int i = 0; i < limit; ++i) {
            const llama_token next = llama_sampler_sample(g_sampler, g_context, -1);
            llama_sampler_accept(g_sampler, next);
            if (llama_vocab_is_eog(vocab, next)) break;

            output += common_token_to_piece(g_context, next);
            common_batch_clear(g_batch);
            common_batch_add(g_batch, next, position++, {0}, true);
            if (llama_decode(g_context, g_batch) != 0) break;
        }

        return new_java_string_from_utf8(env, output);
    } catch (const std::bad_alloc &) {
        throw_java_runtime_exception(env, "Not enough memory to generate a response");
        return nullptr;
    } catch (const std::exception &) {
        throw_java_runtime_exception(env, "The local AI runtime failed while generating a response");
        return nullptr;
    } catch (...) {
        throw_java_runtime_exception(env, "Unexpected native error while generating a response");
        return nullptr;
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeUnload(JNIEnv * env, jobject) {
    try {
        cleanup();
        llama_backend_free();
    } catch (const std::exception &) {
        cleanup_noexcept();
        backend_free_noexcept();
        throw_java_runtime_exception(env, "The local AI runtime failed while unloading");
    } catch (...) {
        cleanup_noexcept();
        backend_free_noexcept();
        throw_java_runtime_exception(env, "Unexpected native error while unloading the AI runtime");
    }
}
