#pragma once

#include <utility>

namespace shadecode::native {

// Run one inference step. If it fails, reset request-local model and sampler
// state before returning failure so the next request starts from a clean slate.
template <typename Operation, typename Reset>
bool run_with_recovery(Operation operation, Reset reset) {
    if (operation()) return true;
    reset();
    return false;
}

} // namespace shadecode::native
