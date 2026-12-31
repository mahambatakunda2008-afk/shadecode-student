#include "generation_budget.h"

#include <iostream>

static bool expect(
    const char *name,
    shadecode::native::GenerationBudget budget,
    size_t prompt,
    size_t generation,
    bool valid
) {
    if (budget.prompt_tokens != prompt ||
        budget.generation_tokens != generation ||
        budget.valid != valid) {
        std::cerr << name << ": unexpected budget (prompt="
                  << budget.prompt_tokens << ", generation="
                  << budget.generation_tokens << ", valid="
                  << budget.valid << ")\n";
        return false;
    }
    return true;
}

int main() {
    using shadecode::native::make_generation_budget;

    int checks = 0;
    if (!expect("normal context", make_generation_budget(2048, 100), 1947, 100, true)) return 1;
    ++checks;
    if (!expect("generation cap", make_generation_budget(2048, 900), 1535, 512, true)) return 1;
    ++checks;
    if (!expect("small context", make_generation_budget(3, 512), 1, 1, true)) return 1;
    ++checks;
    if (!expect("too-small context", make_generation_budget(2, 16), 0, 0, false)) return 1;
    ++checks;
    if (!expect("zero request", make_generation_budget(1024, 0), 1022, 1, true)) return 1;
    ++checks;
    if (!expect("negative request", make_generation_budget(1024, -7), 1022, 1, true)) return 1;
    ++checks;

    for (size_t context = 3; context < 4096; ++context) {
        for (int requested : {-10, 1, 16, 512, 2048}) {
            const auto budget = make_generation_budget(context, requested);
            if (!budget.valid || budget.prompt_tokens < 1 ||
                budget.prompt_tokens + budget.generation_tokens + 1 > context) {
                std::cerr << "budget invariant failed at context " << context
                          << " and request " << requested << "\n";
                return 1;
            }
            ++checks;
        }
    }

    std::cout << "Generation budget checks passed: " << checks << "\n";
    return 0;
}
