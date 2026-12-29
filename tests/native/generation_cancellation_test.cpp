#include "generation_cancellation.h"

#include <cstdlib>
#include <iostream>

namespace {

int checks = 0;

void expect(bool condition, const char *message) {
    ++checks;
    if (!condition) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

} // namespace

int main() {
    shadecode::native::GenerationCancellation cancellation;

    expect(!cancellation.begin(0), "zero request ID must be rejected");
    expect(!cancellation.is_cancelled(), "idle state must not be cancelled");
    expect(!cancellation.is_active(0), "zero ID must never be active");

    expect(cancellation.begin(41), "first request should begin");
    expect(cancellation.is_active(41), "first request should be active");
    expect(!cancellation.is_cancelled(), "new request starts uncancelled");

    cancellation.cancel(99);
    expect(!cancellation.is_cancelled(), "unrelated request cannot cancel active work");

    cancellation.cancel(41);
    expect(cancellation.is_cancelled(), "matching request cancellation is observed");

    expect(cancellation.begin(42), "next request should begin");
    expect(cancellation.is_active(42), "next request becomes active");
    expect(!cancellation.is_cancelled(), "new request clears prior cancellation");

    cancellation.cancel(41);
    expect(!cancellation.is_cancelled(), "stale cancellation cannot cancel newer request");

    cancellation.end(41);
    expect(cancellation.is_active(42), "stale end cannot end newer request");
    expect(!cancellation.is_cancelled(), "stale end cannot poison newer request");

    cancellation.cancel(42);
    expect(cancellation.is_cancelled(), "new request can be cancelled normally");
    cancellation.end(42);
    expect(!cancellation.is_active(42), "matching end clears active request");
    expect(!cancellation.is_cancelled(), "end clears matching cancellation");

    cancellation.cancel(42);
    expect(!cancellation.is_cancelled(), "cancellation after end is ignored");

    expect(cancellation.begin(43), "runtime can begin another request after cleanup");
    expect(!cancellation.is_cancelled(), "subsequent request starts clean");
    cancellation.end(43);

    std::cout << "PASS: " << checks << " generation cancellation checks\n";
    return 0;
}
