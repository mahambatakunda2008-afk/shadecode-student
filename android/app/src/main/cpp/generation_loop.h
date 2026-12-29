#pragma once

#include <cstddef>
#include <vector>

namespace shadecode::native {

template <typename Token>
struct GenerationLoopResult {
    bool success = true;
    bool stopped_by_eog = false;
    std::vector<Token> tokens;
};

// Keep sampling policy separate from llama.cpp so stop, limit, and failure
// behaviour can be tested without loading a model or Android JNI.
template <typename Token, typename Sample, typename Accept, typename IsEog, typename Decode>
GenerationLoopResult<Token> run_generation_loop(
    size_t maximum_tokens,
    Sample sample,
    Accept accept,
    IsEog is_eog,
    Decode decode
) {
    GenerationLoopResult<Token> result;
    result.tokens.reserve(maximum_tokens);

    for (size_t i = 0; i < maximum_tokens; ++i) {
        const Token token = sample();
        accept(token);

        if (is_eog(token)) {
            result.stopped_by_eog = true;
            break;
        }

        if (!decode(token)) {
            // Discard every token from a failed request. Callers must not
            // accidentally surface a partial answer as a successful response.
            result.success = false;
            result.tokens.clear();
            return result;
        }

        result.tokens.push_back(token);
    }

    return result;
}

} // namespace shadecode::native
