#pragma once

#include <utility>

namespace shadecode::native {

// Rolls back partially acquired runtime resources unless initialization commits.
template <typename Rollback>
class InitializationTransaction {
public:
    explicit InitializationTransaction(Rollback rollback)
        : rollback_(std::move(rollback)), committed_(false) {}

    InitializationTransaction(const InitializationTransaction &) = delete;
    InitializationTransaction & operator=(const InitializationTransaction &) = delete;

    ~InitializationTransaction() noexcept {
        if (!committed_) rollback_();
    }

    void commit() noexcept { committed_ = true; }

private:
    Rollback rollback_;
    bool committed_;
};

template <typename Rollback>
InitializationTransaction<Rollback> make_initialization_transaction(Rollback rollback) {
    return InitializationTransaction<Rollback>(std::move(rollback));
}

} // namespace shadecode::native
