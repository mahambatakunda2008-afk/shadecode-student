#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace shadecode::unicode {

using Utf16Unit = std::uint16_t;

// Decode standard UTF-8 into UTF-16. Malformed input is replaced with U+FFFD.
inline bool utf8_to_utf16(const std::string & input, std::vector<Utf16Unit> & output) {
    output.clear();
    output.reserve(input.size());
    std::size_t i = 0;
    while (i < input.size()) {
        const auto first = static_cast<std::uint8_t>(input[i]);
        std::uint32_t cp = 0;
        std::size_t length = 0;
        std::uint32_t minimum = 0;
        if (first <= 0x7F) { cp = first; length = 1; }
        else if (first >= 0xC2 && first <= 0xDF) { cp = first & 0x1F; length = 2; minimum = 0x80; }
        else if (first >= 0xE0 && first <= 0xEF) { cp = first & 0x0F; length = 3; minimum = 0x800; }
        else if (first >= 0xF0 && first <= 0xF4) { cp = first & 0x07; length = 4; minimum = 0x10000; }
        else { output.push_back(0xFFFD); ++i; continue; }

        bool valid = i + length <= input.size();
        if (valid) {
            for (std::size_t j = 1; j < length; ++j) {
                const auto next = static_cast<std::uint8_t>(input[i + j]);
                if ((next & 0xC0) != 0x80) { valid = false; break; }
                cp = (cp << 6) | (next & 0x3F);
            }
        }
        if (!valid || (length > 1 && cp < minimum) ||
            (cp >= 0xD800 && cp <= 0xDFFF) || cp > 0x10FFFF) {
            output.push_back(0xFFFD);
            ++i;
            continue;
        }
        if (cp <= 0xFFFF) output.push_back(static_cast<Utf16Unit>(cp));
        else {
            cp -= 0x10000;
            output.push_back(static_cast<Utf16Unit>(0xD800 + (cp >> 10)));
            output.push_back(static_cast<Utf16Unit>(0xDC00 + (cp & 0x3FF)));
        }
        i += length;
    }
    return true;
}

// Encode UTF-16 as standard UTF-8. Unpaired surrogates become U+FFFD.
inline bool utf16_to_utf8(const std::vector<Utf16Unit> & input, std::string & output) {
    output.clear();
    output.reserve(input.size() * 3);
    for (std::size_t i = 0; i < input.size(); ++i) {
        std::uint32_t cp = input[i];
        if (cp >= 0xD800 && cp <= 0xDBFF) {
            if (i + 1 < input.size() && input[i + 1] >= 0xDC00 && input[i + 1] <= 0xDFFF) {
                cp = 0x10000 + ((cp - 0xD800) << 10) + (input[++i] - 0xDC00);
            } else cp = 0xFFFD;
        } else if (cp >= 0xDC00 && cp <= 0xDFFF) cp = 0xFFFD;

        if (cp <= 0x7F) output.push_back(static_cast<char>(cp));
        else if (cp <= 0x7FF) {
            output.push_back(static_cast<char>(0xC0 | (cp >> 6)));
            output.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else if (cp <= 0xFFFF) {
            output.push_back(static_cast<char>(0xE0 | (cp >> 12)));
            output.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            output.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        } else {
            output.push_back(static_cast<char>(0xF0 | (cp >> 18)));
            output.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
            output.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
            output.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
        }
    }
    return true;
}

} // namespace shadecode::unicode
