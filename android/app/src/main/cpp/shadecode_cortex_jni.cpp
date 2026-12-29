#include <jni.h>
#include <algorithm>
#include <string>
#include <vector>
#include <utility>
#include <cstdlib>
#include <limits>
#include <new>
#include <exception>
#include <atomic>
#include <cstdint>
#include <unistd.h>

#include "llama.h"
#include "common.h"
#include "utf8_codec.h"
#include "batch_storage.h"
#include "runtime_init_transaction.h"
#include "inference_recovery.h"
#include "generation_budget.h"
#include "generation_loop.h"

namespace {
constexpr int kContext = 2048;
constexpr int kBatch = 256;
constexpr int kMaxThreads = 4;

llama_model * g_model = nullptr;
llama_context * g_context = nullptr;
llama_batch g_batch{};
llama_sampler * g_sampler = nullptr;
std::atomic<uint64_t> g_active_generation_id{0};
std::atomic<uint64_t> g_cancelled_generation_id{0};

// Called by llama.cpp's CPU graph executor. It reads atomics only and never
// touches JNI or mutable llama state, so it is safe from worker threads.
bool generation_cancelled(void *) {
    const uint64_t active = g_active_generation_id.load(std::memory_order_acquire);
    return active != 0 &&
        g_cancelled_generation_id.load(std::memory_order_acquire) == active;
}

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

bool init_batch(int32_t token_capacity, int32_t sequence_capacity) {
    // llama_batch_init() does not check each allocation. Use the shared,
    // failure-injectable allocator and preserve llama_batch_free's null-sentinel contract.
    return shadecode::native::allocate_batch_storage(
        g_batch, token_capacity, sequence_capacity,
        [](size_t count, size_t size) { return std::calloc(count, size); },
        [](llama_batch & partial) { llama_batch_free(partial); });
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

void reset_generation_state();

bool decode(const std::vector<llama_token> & tokens) {
    if (!g_context || !runtime_ready()) return false;
    for (size_t offset = 0; offset < tokens.size(); offset += kBatch) {
        const size_t count = std::min(tokens.size() - offset, static_cast<size_t>(kBatch));
        common_batch_clear(g_batch);
        for (size_t i = 0; i < count; ++i) {
            common_batch_add(g_batch, tokens[offset + i], static_cast<llama_pos>(offset + i), {0}, i + 1 == count);
        }
        if (!shadecode::native::run_with_recovery(
                [] { return llama_decode(g_context, g_batch) == 0; },
                [] { reset_generation_state(); })) return false;
    }
    return true;
}

void reset_generation_state() {
    // A failed decode may leave partially populated sequence metadata. Clear it
    // before the next request and reset sampler history so a retry starts clean.
    if (g_context) llama_memory_clear(llama_get_memory(g_context), false);
    if (g_sampler) llama_sampler_reset(g_sampler);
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
        auto transaction = shadecode::native::make_initialization_transaction([] {
            cleanup();
            llama_backend_free();
        });

        std::string modelPath;
        if (!jstring_to_string(env, path, modelPath) || modelPath.empty()) {
            return JNI_FALSE;
        }

        llama_model_params modelParams = llama_model_default_params();
        g_model = llama_model_load_from_file(modelPath.c_str(), modelParams);
        if (!g_model) {
            return JNI_FALSE;
        }

        llama_context_params contextParams = llama_context_default_params();
        contextParams.n_ctx = std::min(kContext, llama_model_n_ctx_train(g_model));
        contextParams.n_batch = kBatch;
        contextParams.n_ubatch = kBatch;
        const int cores = static_cast<int>(sysconf(_SC_NPROCESSORS_ONLN));
        contextParams.n_threads = std::max(2, std::min(kMaxThreads, cores - 1));
        contextParams.n_threads_batch = contextParams.n_threads;
        contextParams.abort_callback = generation_cancelled;
        contextParams.abort_callback_data = nullptr;

        g_context = llama_init_from_model(g_model, contextParams);
        if (!g_context) {
            return JNI_FALSE;
        }

        if (!init_batch(kBatch, 1)) {
            return JNI_FALSE;
        }

        g_sampler = create_sampler();
        if (!g_sampler) {
            return JNI_FALSE;
        }
        if (!runtime_ready()) return JNI_FALSE;

        transaction.commit();
        return JNI_TRUE;
    } catch (const std::bad_alloc &) {
        throw_java_runtime_exception(env, "Not enough memory to initialise the local AI runtime");
        return JNI_FALSE;
    } catch (const std::exception &) {
        throw_java_runtime_exception(env, "The local AI runtime failed during initialisation");
        return JNI_FALSE;
    } catch (...) {
        throw_java_runtime_exception(env, "Unexpected native error during AI runtime initialisation");
        return JNI_FALSE;
    }
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeIsLoaded(JNIEnv *, jobject) {
    return runtime_ready() ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeGenerate(JNIEnv * env, jobject, jstring prompt, jint maxTokens, jlong generationId) {
    try {
        const uint64_t requestId = static_cast<uint64_t>(generationId);
        if (requestId == 0 || g_active_generation_id.load(std::memory_order_acquire) != requestId ||
            generation_cancelled(nullptr)) return nullptr;
        if (!runtime_ready()) return nullptr;

        std::string text;
        if (!jstring_to_string(env, prompt, text)) return nullptr;
        auto tokens = common_tokenize(g_context, text, true, true);
        if (generation_cancelled(nullptr) || tokens.empty()) {
            reset_generation_state();
            return nullptr;
        }

        // Budget against llama.cpp's actual context. Keep at least one prompt
        // token and one spare position, even for unusually small model contexts.
        const auto budget = shadecode::native::make_generation_budget(
            static_cast<size_t>(llama_n_ctx(g_context)), static_cast<int>(maxTokens));
        if (!budget.valid) return nullptr;
        const size_t limit = budget.generation_tokens;
        const size_t promptBudget = budget.prompt_tokens;
        if (tokens.size() > promptBudget) {
            const size_t headCount = std::min(static_cast<size_t>(384), promptBudget / 3);
            const size_t tailCount = promptBudget - headCount;
            std::vector<llama_token> bounded;
            bounded.reserve(promptBudget);
            bounded.insert(bounded.end(), tokens.begin(), tokens.begin() + headCount);
            bounded.insert(bounded.end(), tokens.end() - tailCount, tokens.end());
            tokens = std::move(bounded);
        }

        reset_generation_state();
        if (!decode(tokens) || generation_cancelled(nullptr)) {
            reset_generation_state();
            return nullptr;
        }

        std::string output;
        llama_pos position = static_cast<llama_pos>(tokens.size());
        auto * vocab = llama_model_get_vocab(g_model);

        const auto generation = shadecode::native::run_generation_loop<llama_token>(
            limit,
            [] { return llama_sampler_sample(g_sampler, g_context, -1); },
            [](llama_token token) { llama_sampler_accept(g_sampler, token); },
            [vocab](llama_token token) { return llama_vocab_is_eog(vocab, token); },
            [&position](llama_token token) {
                common_batch_clear(g_batch);
                common_batch_add(g_batch, token, position++, {0}, true);
                return shadecode::native::run_with_recovery(
                    [] { return llama_decode(g_context, g_batch) == 0; },
                    [] { reset_generation_state(); });
            },
            [] { return generation_cancelled(nullptr); });

        if (generation.cancelled || generation_cancelled(nullptr)) {
            reset_generation_state();
            return nullptr;
        }

        // The loop discards all collected tokens on a decode failure. Only
        // materialise text after a fully successful generation request.
        if (!generation.success) return nullptr;
        for (const llama_token token : generation.tokens) {
            output += common_token_to_piece(g_context, token);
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

extern "C" JNIEXPORT jboolean JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeBeginGeneration(JNIEnv *, jobject, jlong generationId) {
    const uint64_t requestId = static_cast<uint64_t>(generationId);
    if (requestId == 0) return JNI_FALSE;
    g_cancelled_generation_id.store(0, std::memory_order_release);
    g_active_generation_id.store(requestId, std::memory_order_release);
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeCancelGeneration(JNIEnv *, jobject, jlong generationId) {
    const uint64_t requestId = static_cast<uint64_t>(generationId);
    if (requestId != 0 && g_active_generation_id.load(std::memory_order_acquire) == requestId) {
        g_cancelled_generation_id.store(requestId, std::memory_order_release);
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeEndGeneration(JNIEnv *, jobject, jlong generationId) {
    const uint64_t requestId = static_cast<uint64_t>(generationId);
    uint64_t expected = requestId;
    if (requestId != 0 && g_active_generation_id.compare_exchange_strong(
            expected, 0, std::memory_order_acq_rel)) {
        uint64_t cancelled = requestId;
        g_cancelled_generation_id.compare_exchange_strong(
            cancelled, 0, std::memory_order_acq_rel);
    }
}

extern "C" JNIEXPORT void JNICALL
Java_com_shadecode_student_LlamaCppRuntime_nativeUnload(JNIEnv * env, jobject) {
    try {
        cleanup();
        llama_backend_free();
    } catch (const std::exception &) {
        throw_java_runtime_exception(env, "The local AI runtime failed while unloading");
    } catch (...) {
        throw_java_runtime_exception(env, "Unexpected native error while unloading the AI runtime");
    }
}
