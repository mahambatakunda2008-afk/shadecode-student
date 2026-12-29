#pragma once

#include <cstddef>
#include <vector>

namespace shadecode::native {

template <typename Token>
struct GenerationLoopResult {
    bool success = true;
    bool stopped_by_eog = false;
    bool cancelled = false;
    std::vector<Token> tokens;
};

template <typename Token, typename Sample, typename Accept, typename IsEog, typename Decode, typename IsCancelled>
GenerationLoopResult<Token> run_generation_loop(
    size_t maximum_tokens,
    Sample sample,
    Accept accept,
    IsEog is_eog,
    Decode decode,
    IsCancelled is_cancelled
) {
    GenerationLoopResult<Token> result;
    result.tokens.reserve(maximum_tokens);

    for (size_t i = 0; i < maximum_tokens; ++i) {
        if (is_cancelled()) {
            result.success = false;
            result.cancelled = true;
            result.tokens.clear();
            return result;
        }

        const Token token = sample();
        accept(token);
        if (is_eog(token)) {
            result.stopped_by_eog = true;
            break;
        }

        result.tokens.push_back(token);
        if (i + 1 == maximum_tokens) break;

        if (!decode(token)) {
            result.success = false;
            result.cancelled = is_cancelled();
            result.tokens.clear();
            return result;
        }
    }

    return result;
}


template <typename Token, typename Sample, typename Accept, typename IsEog, typename Decode>
GenerationLoopResult<Token> run_generation_loop(
    size_t maximum_tokens,
    Sample sample,
    Accept accept,
    IsEog is_eog,
    Decode decode
) {
    return run_generation_loop<Token>(
        maximum_tokens, sample, accept, is_eog, decode, [] { return false; });
}

} // namespace shadecode::native
