#pragma once

#include <algorithm>
#include <cstddef>

namespace shadecode::native {

struct GenerationBudget {
    size_t prompt_tokens;
    size_t generation_tokens;
    bool valid;
};

// Keep one position in reserve and guarantee at least one prompt token.
// The cap prevents a caller from requesting an unbounded generation window.
inline GenerationBudget make_generation_budget(
    size_t context_limit,
    int requested_generation_tokens,
    size_t maximum_generation_tokens = 512
) {
    if (context_limit <= 2 || maximum_generation_tokens == 0) {
        return {0, 0, false};
    }

    const size_t available_for_generation = context_limit - 2;
    const size_t requested = static_cast<size_t>(
        std::max(1, requested_generation_tokens)
    );
    const size_t capped_request = std::min(requested, maximum_generation_tokens);
    const size_t generation_tokens = std::min(capped_request, available_for_generation);
    const size_t prompt_tokens = context_limit - generation_tokens - 1;

    return {prompt_tokens, generation_tokens, prompt_tokens >= 1};
}

} // namespace shadecode::native
