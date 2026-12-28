#include "utf8_codec.h"

#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

using shadecode::unicode::Utf16Unit;
using shadecode::unicode::utf16_to_utf8;
using shadecode::unicode::utf8_to_utf16;

namespace {
int checks = 0;
void expect(bool condition, const char * name) {
    ++checks;
    if (!condition) {
        std::cerr << "FAIL: " << name << '\n';
        std::exit(1);
    }
}
void round_trip(const std::string & input, const char * name) {
    std::vector<Utf16Unit> utf16;
    std::string output;
    expect(utf8_to_utf16(input, utf16), name);
    expect(utf16_to_utf8(utf16, output), name);
    expect(output == input, name);
}
}

int main() {
    round_trip("Hello, Cortex!", "ASCII round-trip");
    round_trip(u8"Makadii, shamwari? Zvakanaka, ndatenda!", "Shona round-trip");
    round_trip(u8"Café, naïve, résumé", "BMP accents round-trip");
    round_trip(u8"🧠🚀🌍", "supplementary emoji round-trip");
    round_trip(u8"∑ ∞ √ π", "mathematical symbols round-trip");

    std::vector<Utf16Unit> decoded;
    utf8_to_utf16(std::string("\xC0\xAF", 2), decoded);
    expect(!decoded.empty() && decoded[0] == 0xFFFD, "overlong UTF-8 rejected");
    utf8_to_utf16(std::string("\xED\xA0\x80", 3), decoded);
    expect(!decoded.empty() && decoded[0] == 0xFFFD, "UTF-8 surrogate rejected");
    utf8_to_utf16(std::string("\xF4\x90\x80\x80", 4), decoded);
    expect(!decoded.empty() && decoded[0] == 0xFFFD, "out-of-range code point rejected");
    utf8_to_utf16(std::string("\xE2\x28\xA1", 3), decoded);
    expect(!decoded.empty() && decoded[0] == 0xFFFD, "invalid continuation rejected");
    utf8_to_utf16(std::string("\xF0\x9F", 2), decoded);
    expect(!decoded.empty() && decoded[0] == 0xFFFD, "truncated sequence rejected");

    std::string repaired;
    utf16_to_utf8({0x0041, 0xD83D, 0xDE80, 0xD800, 0x0042, 0xDC00}, repaired);
    expect(repaired == std::string("A") + u8"🚀" + u8"\uFFFD" + "B" + u8"\uFFFD",
           "unpaired UTF-16 surrogates replaced");

    std::cout << "Unicode codec checks passed: " << checks << '\n';
    return 0;
}
