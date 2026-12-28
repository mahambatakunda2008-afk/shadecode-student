#pragma once
#include <cstddef>
#include <cstdint>
#include <type_traits>
#include <type_traits>

namespace shadecode::native {

// Allocate the public llama_batch storage layout with an injectable allocator.
// release_partial must safely release a zero-initialised, partially populated batch.
template <typename Batch, typename Allocate, typename Release>
bool allocate_batch_storage(
        Batch & batch,
        int32_t token_capacity,
        int32_t sequence_capacity,
        Allocate allocate_zeroed,
        Release release_partial) {
    batch = {};
    if (token_capacity <= 0 || sequence_capacity <= 0) return false;

    batch.token = static_cast<decltype(batch.token)>(
        allocate_zeroed(static_cast<size_t>(token_capacity), sizeof(*batch.token)));
    if (!batch.token) { release_partial(batch); batch = {}; return false; }

    batch.pos = static_cast<decltype(batch.pos)>(
        allocate_zeroed(static_cast<size_t>(token_capacity), sizeof(*batch.pos)));
    if (!batch.pos) { release_partial(batch); batch = {}; return false; }

    batch.n_seq_id = static_cast<decltype(batch.n_seq_id)>(
        allocate_zeroed(static_cast<size_t>(token_capacity), sizeof(*batch.n_seq_id)));
    if (!batch.n_seq_id) { release_partial(batch); batch = {}; return false; }

    batch.seq_id = static_cast<decltype(batch.seq_id)>(
        allocate_zeroed(static_cast<size_t>(token_capacity) + 1, sizeof(*batch.seq_id)));
    if (!batch.seq_id) { release_partial(batch); batch = {}; return false; }

    batch.logits = static_cast<decltype(batch.logits)>(
        allocate_zeroed(static_cast<size_t>(token_capacity), sizeof(*batch.logits)));
    if (!batch.logits) { release_partial(batch); batch = {}; return false; }

    // The outer array is zeroed, so seq_id[token_capacity] remains a null
    // sentinel even when an inner allocation fails. This matches llama_batch_free.
    for (int32_t i = 0; i < token_capacity; ++i) {
        batch.seq_id[i] = static_cast<std::remove_reference_t<decltype(batch.seq_id[i])>>(
            allocate_zeroed(static_cast<size_t>(sequence_capacity), sizeof(*batch.seq_id[i])));
        if (!batch.seq_id[i]) {
            release_partial(batch);
            batch = {};
            return false;
        }
    }
    return true;
}

} // namespace shadecode::native
