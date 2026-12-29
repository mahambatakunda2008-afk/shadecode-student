#include "inference_recovery.h"

#include <iostream>

struct FakeInference {
    int kv_tokens = 0;
    int sampler_history = 0;
    bool fail_next_decode = true;
    int resets = 0;

    bool decode_request() {
        kv_tokens += 3;
        sampler_history += 2;
        if (fail_next_decode) {
            fail_next_decode = false;
            return false;
        }
        return true;
    }

    void reset() {
        kv_tokens = 0;
        sampler_history = 0;
        ++resets;
    }
};

int main() {
    FakeInference runtime;

    const bool first = shadecode::native::run_with_recovery(
        [&runtime] { return runtime.decode_request(); },
        [&runtime] { runtime.reset(); });

    if (first || runtime.kv_tokens != 0 || runtime.sampler_history != 0 || runtime.resets != 1) {
        std::cerr << "failed request did not reset inference state\n";
        return 1;
    }

    const bool retry = shadecode::native::run_with_recovery(
        [&runtime] { return runtime.decode_request(); },
        [&runtime] { runtime.reset(); });

    if (!retry || runtime.kv_tokens != 3 || runtime.sampler_history != 2 || runtime.resets != 1) {
        std::cerr << "retry did not run cleanly after recovery\n";
        return 1;
    }

    std::cout << "Inference recovery checks passed: 2\n";
}
