#include "generation_loop.h"

#include <iostream>
#include <string>
#include <vector>

int main() {
    using shadecode::native::run_generation_loop;
    int checks = 0;

    // EOG is accepted by the sampler but is neither decoded nor returned.
    {
        int sampled = 0;
        int accepted = 0;
        int decoded = 0;
        const auto result = run_generation_loop<int>(
            8,
            [&] { ++sampled; return 99; },
            [&](int) { ++accepted; },
            [](int token) { return token == 99; },
            [&](int) { ++decoded; return true; }
        );
        if (!result.success || !result.stopped_by_eog || !result.tokens.empty() ||
            sampled != 1 || accepted != 1 || decoded != 0) {
            std::cerr << "EOG did not stop generation cleanly\n";
            return 1;
        }
        ++checks;
    }

    // A stream without EOG stops exactly at the requested token limit.
    {
        int next = 0;
        int decoded = 0;
        const auto result = run_generation_loop<int>(
            3,
            [&] { return ++next; },
            [](int) {},
            [](int) { return false; },
            [&](int) { ++decoded; return true; }
        );
        if (!result.success || result.stopped_by_eog ||
            result.tokens != std::vector<int>({1, 2, 3}) ||
            next != 3 || decoded != 2) {
            std::cerr << "generation exceeded or missed its token limit\n";
            return 1;
        }
        ++checks;
    }

    // A decode failure invalidates the whole request, including prior tokens.
    {
        int next = 0;
        int decoded = 0;
        const auto result = run_generation_loop<int>(
            5,
            [&] { return ++next; },
            [](int) {},
            [](int) { return false; },
            [&](int) { return ++decoded < 2; }
        );
        if (result.success || !result.tokens.empty() || next != 2 || decoded != 2) {
            std::cerr << "decode failure leaked a partial generation\n";
            return 1;
        }
        ++checks;
    }

    // EOG after ordinary tokens returns only the visible tokens before it.
    {
        int next = 0;
        const auto result = run_generation_loop<int>(
            8,
            [&] { return ++next; },
            [](int) {},
            [](int token) { return token == 3; },
            [](int) { return true; }
        );
        if (!result.success || !result.stopped_by_eog ||
            result.tokens != std::vector<int>({1, 2}) || next != 3) {
            std::cerr << "EOG after content returned an incorrect token sequence\n";
            return 1;
        }
        ++checks;
    }

    // A zero generation budget must not sample or decode anything.
    {
        int sampled = 0;
        const auto result = run_generation_loop<int>(
            0,
            [&] { ++sampled; return 1; },
            [](int) {},
            [](int) { return false; },
            [](int) { return true; }
        );
        if (!result.success || result.stopped_by_eog ||
            !result.tokens.empty() || sampled != 0) {
            std::cerr << "zero token budget performed generation\n";
            return 1;
        }
        ++checks;
    }


    // Cancellation discards partial output; a subsequent request starts cleanly.
    {
        int next = 0;
        bool cancelled = false;
        const auto result = run_generation_loop<int>(
            8,
            [&] { return ++next; },
            [](int) {},
            [](int) { return false; },
            [&](int) { cancelled = true; return true; },
            [&] { return cancelled; }
        );
        if (result.success || !result.cancelled || !result.tokens.empty() || next != 1) {
            std::cerr << "cancelled generation leaked partial output\\n";
            return 1;
        }
        cancelled = false;
        const auto retry = run_generation_loop<int>(
            2,
            [&] { return ++next; },
            [](int) {},
            [](int) { return false; },
            [](int) { return true; },
            [&] { return cancelled; }
        );
        if (!retry.success || retry.cancelled || retry.tokens != std::vector<int>({2, 3})) {
            std::cerr << "generation did not recover cleanly after cancellation\\n";
            return 1;
        }
        ++checks;
    }

    std::cout << "Generation loop checks passed: " << checks << "\n";
    return 0;
}
