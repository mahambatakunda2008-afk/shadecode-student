#pragma once

#include <atomic>
#include <cstdint>

namespace shadecode::native {

// Request-scoped cancellation state shared with llama.cpp's abort callback.
// Request IDs prevent a delayed cancellation from an older request affecting
// a newer generation.
class GenerationCancellation {
public:
    bool begin(uint64_t request_id) noexcept {
        if (request_id == 0) return false;
        cancelled_id_.store(0, std::memory_order_release);
        active_id_.store(request_id, std::memory_order_release);
        return true;
    }

    void cancel(uint64_t request_id) noexcept {
        if (request_id != 0 &&
            active_id_.load(std::memory_order_acquire) == request_id) {
            cancelled_id_.store(request_id, std::memory_order_release);
        }
    }

    void end(uint64_t request_id) noexcept {
        uint64_t expected = request_id;
        if (request_id != 0 &&
            active_id_.compare_exchange_strong(
                expected, 0, std::memory_order_acq_rel)) {
            uint64_t cancelled = request_id;
            cancelled_id_.compare_exchange_strong(
                cancelled, 0, std::memory_order_acq_rel);
        }
    }

    bool is_active(uint64_t request_id) const noexcept {
        return request_id != 0 &&
            active_id_.load(std::memory_order_acquire) == request_id;
    }

    bool is_cancelled() const noexcept {
        const uint64_t active = active_id_.load(std::memory_order_acquire);
        return active != 0 &&
            cancelled_id_.load(std::memory_order_acquire) == active;
    }

private:
    std::atomic<uint64_t> active_id_{0};
    std::atomic<uint64_t> cancelled_id_{0};
};

} // namespace shadecode::native
