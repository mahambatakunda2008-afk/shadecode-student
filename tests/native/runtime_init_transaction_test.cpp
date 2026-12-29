#include "runtime_init_transaction.h"

#include <iostream>
#include <vector>

struct FakeRuntime {
    bool backend = false;
    bool model = false;
    bool context = false;
    bool batch = false;
    bool sampler = false;

    bool ready() const {
        return backend && model && context && batch && sampler;
    }

    void cleanup() {
        sampler = false;
        batch = false;
        context = false;
        model = false;
        backend = false;
    }
};

int main() {
    constexpr int stages = 5;
    int checks = 0;

    for (int fail_stage = 0; fail_stage < stages; ++fail_stage) {
        FakeRuntime runtime;
        runtime.backend = true;

        {
            auto transaction = shadecode::native::make_initialization_transaction(
                [&runtime] { runtime.cleanup(); });

            bool * resources[] = {
                &runtime.model, &runtime.context, &runtime.batch, &runtime.sampler
            };
            for (int stage = 0; stage < 4; ++stage) {
                if (stage == fail_stage) break;
                *resources[stage] = true;
            }
            // Simulate a failure at each acquisition boundary, including the
            // final readiness check after all resources have been acquired.
            if (fail_stage == 4) {
                runtime.model = true;
                runtime.context = true;
                runtime.batch = true;
                runtime.sampler = true;
            }
        }

        if (runtime.ready() || runtime.backend || runtime.model ||
            runtime.context || runtime.batch || runtime.sampler) {
            std::cerr << "rollback left resources active after stage " << fail_stage << '\n';
            return 1;
        }
        ++checks;

        // A clean second attempt must succeed after the failed transaction.
        runtime.backend = true;
        {
            auto transaction = shadecode::native::make_initialization_transaction(
                [&runtime] { runtime.cleanup(); });
            runtime.model = true;
            runtime.context = true;
            runtime.batch = true;
            runtime.sampler = true;
            if (!runtime.ready()) {
                std::cerr << "retry did not reach ready state\n";
                return 1;
            }
            transaction.commit();
        }
        if (!runtime.ready()) {
            std::cerr << "committed retry was unexpectedly rolled back\n";
            return 1;
        }
        ++checks;
    }

    std::cout << "Runtime rollback and retry checks passed: " << checks << '\n';
}
