#include <cmath>
#include <cstdio>
#include <exception>
#include <string>

#include "sherpa-onnx/c-api/cxx-api.h"

int main(int argc, char **argv) {
  if (argc != 5) {
    std::fprintf(stderr, "C++ API smoke: expected four arguments, got %d.\n",
                 argc - 1);
    for (int i = 0; i < argc; ++i) {
      std::fprintf(stderr, "argv[%d]=%s\n", i, argv[i]);
    }
    return 2;
  }

  using namespace sherpa_onnx::cxx;

  try {
    OfflineTtsConfig config;
    config.model.vits.model = argv[1];
    config.model.vits.tokens = argv[2];
    config.model.vits.lexicon = argv[3];
    config.model.num_threads = 1;
    config.model.debug = true;
    config.model.provider = "cpu";
    config.silence_scale = 0.2f;
    config.max_num_sentences = 1;

    auto tts = OfflineTts::Create(config);
    if (tts.Get() == nullptr) {
      std::fprintf(stderr, "C++ API OfflineTts::Create returned an empty handle.\n");
      return 3;
    }

    GenerationConfig generation;
    generation.sid = 0;
    generation.speed = 1.0f;
    generation.silence_scale = 0.2f;

    const std::string text =
        "Shadecode Student offline narration verification.";
    GeneratedAudio audio = tts.Generate(text, generation);
    if (audio.sample_rate != 22050 || audio.samples.empty()) {
      std::fprintf(stderr,
                   "C++ API returned invalid audio: sample_rate=%d samples=%zu.\n",
                   audio.sample_rate, audio.samples.size());
      return 4;
    }

    float peak = 0.0f;
    for (float sample : audio.samples) {
      if (sample > 1.0f || sample < -1.0f) {
        std::fprintf(stderr, "Generated sample is outside [-1, 1].\n");
        return 5;
      }
      const float magnitude = std::fabs(sample);
      if (magnitude > peak) peak = magnitude;
    }
    if (peak < 0.000001f) {
      std::fprintf(stderr, "C++ API generated silent audio.\n");
      return 6;
    }

    WriteWave(argv[4], {audio.samples, audio.sample_rate});
    std::printf(
        "C++ API synthesis passed: sample_rate=%d samples=%zu speakers=%d peak=%.6f\n",
        audio.sample_rate, audio.samples.size(), tts.NumSpeakers(), peak);
    std::printf("WAV output: %s\n", argv[4]);
    return 0;
  } catch (const std::exception &e) {
    std::fprintf(stderr, "C++ API exception: %s\n", e.what());
    return 7;
  } catch (...) {
    std::fprintf(stderr, "C++ API failed with a non-standard exception.\n");
    return 8;
  }
}
