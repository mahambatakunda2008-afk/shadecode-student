#include "utf8_codec.h"
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>
using namespace shadecode::unicode;
int checks = 0;
void expect(bool ok, const char * label) { ++checks; if (!ok) { std::cerr << "FAIL: " << label << '\n'; std::exit(1); } }
void round_trip(const std::string & input, const char * label) {
    std::vector<Utf16Unit> utf16; std::string output;
    expect(utf8_to_utf16(input, utf16), label);
    expect(utf16_to_utf8(utf16, output), label);
    expect(output == input, label);
}
int main() {
    round_trip("Hello, Cortex!", "ASCII");
    round_trip(u8"Makadii, shamwari? Zvakanaka, ndatenda!", "Shona");
    round_trip(u8"Café, naïve, résumé", "accented Latin");
    round_trip(u8"🧠🚀🌍", "supplementary emoji");
    round_trip(u8"∑ ∞ √ π", "mathematical symbols");
    std::vector<Utf16Unit> out;
    utf8_to_utf16(std::string("\xC0\xAF", 2), out); expect(out[0] == 0xFFFD, "overlong sequence");
    utf8_to_utf16(std::string("\xED\xA0\x80", 3), out); expect(out[0] == 0xFFFD, "encoded surrogate");
    utf8_to_utf16(std::string("\xF4\x90\x80\x80", 4), out); expect(out[0] == 0xFFFD, "out-of-range scalar");
    utf8_to_utf16(std::string("\xE2\x28\xA1", 3), out); expect(out[0] == 0xFFFD, "bad continuation");
    utf8_to_utf16(std::string("\xF0\x9F", 2), out); expect(out[0] == 0xFFFD, "truncated sequence");
    std::string repaired;
    utf16_to_utf8({0x0041, 0xD83D, 0xDE80, 0xD800, 0x0042, 0xDC00}, repaired);
    expect(repaired == std::string("A") + u8"🚀" + u8"\uFFFD" + "B" + u8"\uFFFD", "unpaired surrogates");
    std::cout << "Unicode codec checks passed: " << checks << '\n';
}
