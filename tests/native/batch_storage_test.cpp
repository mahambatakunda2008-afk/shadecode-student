#include "batch_storage.h"
#include <cstdlib>
#include <iostream>
#include <new>
#include <unordered_set>

struct FakeBatch {
    int * token = nullptr;
    int * pos = nullptr;
    int * n_seq_id = nullptr;
    int ** seq_id = nullptr;
    signed char * logits = nullptr;
};

struct FailureAllocator {
    explicit FailureAllocator(int failure_index) : fail_at(failure_index) {}
    int fail_at;
    int calls = 0;
    std::unordered_set<void *> live;

    void * allocate(size_t count, size_t size) {
        ++calls;
        if (calls == fail_at) return nullptr;
        void * ptr = std::calloc(count, size);
        if (ptr) live.insert(ptr);
        return ptr;
    }

    void release(FakeBatch & batch) {
        std::free(batch.token); if (batch.token) live.erase(batch.token);
        std::free(batch.pos); if (batch.pos) live.erase(batch.pos);
        std::free(batch.n_seq_id); if (batch.n_seq_id) live.erase(batch.n_seq_id);
        if (batch.seq_id) {
            // Same null-sentinel traversal contract as the pinned llama_batch_free.
            for (int i = 0; batch.seq_id[i] != nullptr; ++i) {
                live.erase(batch.seq_id[i]);
                std::free(batch.seq_id[i]);
            }
            live.erase(batch.seq_id);
            std::free(batch.seq_id);
        }
        std::free(batch.logits); if (batch.logits) live.erase(batch.logits);
    }
};

int main() {
    constexpr int token_capacity = 8;
    constexpr int sequence_capacity = 2;
    constexpr int allocation_count = 5 + token_capacity;

    int checks = 0;
    for (int fail_at = 1; fail_at <= allocation_count; ++fail_at) {
        FakeBatch batch{};
        FailureAllocator allocator{fail_at};
        const bool ok = shadecode::native::allocate_batch_storage(
            batch, token_capacity, sequence_capacity,
            [&](size_t count, size_t size) { return allocator.allocate(count, size); },
            [&](FakeBatch & partial) { allocator.release(partial); });

        if (ok || !allocator.live.empty() || batch.token || batch.pos ||
            batch.n_seq_id || batch.seq_id || batch.logits) {
            std::cerr << "partial allocation cleanup failed at allocation " << fail_at << '\n';
            return 1;
        }
        ++checks;
    }

    FakeBatch batch{};
    FailureAllocator allocator{allocation_count + 1};
    const bool ok = shadecode::native::allocate_batch_storage(
        batch, token_capacity, sequence_capacity,
        [&](size_t count, size_t size) { return allocator.allocate(count, size); },
        [&](FakeBatch & partial) { allocator.release(partial); });
    if (!ok || allocator.live.size() != static_cast<size_t>(allocation_count)) {
        std::cerr << "successful allocation did not retain expected buffers\n";
        return 1;
    }
    allocator.release(batch);
    if (!allocator.live.empty()) {
        std::cerr << "successful batch cleanup leaked allocations\n";
        return 1;
    }
    ++checks;

    std::cout << "Batch allocation failure checks passed: " << checks << '\n';
}
