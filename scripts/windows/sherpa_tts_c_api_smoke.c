#include <math.h>
#include <stdio.h>
#include <string.h>

#include "sherpa-onnx/c-api/c-api.h"

int main(int argc, char **argv) {
  if (argc != 5) {
    fprintf(stderr, "C API smoke: received argc=%d (expected 5).\\n", argc);
    for (int i = 0; i < argc; ++i) {
      fprintf(stderr, "argv[%d]=%s\\n", i, argv[i]);
    }
    return 2;
  }

  SherpaOnnxOfflineTtsConfig config;
  memset(&config, 0, sizeof(config));
  config.model.vits.model = argv[1];
  config.model.vits.tokens = argv[2];
  config.model.vits.lexicon = argv[3];
  config.model.num_threads = 1;
  config.model.debug = 0;
  config.model.provider = "cpu";
  config.model.vits.noise_scale = 0.667f;
  config.model.vits.noise_scale_w = 0.8f;
  config.model.vits.length_scale = 1.0f;
  config.max_num_sentences = 1;
  config.silence_scale = 0.2f;

  const char *library_version = SherpaOnnxGetVersionStr();
  fprintf(stderr, "C API smoke: loaded Sherpa version %s.\\n",
          library_version != NULL ? library_version : "(null)");
  fflush(stderr);
  if (library_version == NULL) {
    fprintf(stderr, "SherpaOnnxGetVersionStr returned NULL.\\n");
    return 9;
  }

  fprintf(stderr, "C API smoke: creating TTS engine (config size=%zu).\\n", sizeof(config));
  fflush(stderr);
  const SherpaOnnxOfflineTts *tts = SherpaOnnxCreateOfflineTts(&config);
  fprintf(stderr, "C API smoke: create returned %p.\\n", (const void *)tts);
  fflush(stderr);
  if (tts == NULL) {
    fprintf(stderr, "SherpaOnnxCreateOfflineTts returned NULL.\n");
    return 3;
  }

  int exit_code = 0;
  fprintf(stderr, "C API smoke: reading model metadata.\\n");
  fflush(stderr);
  const int32_t sample_rate = SherpaOnnxOfflineTtsSampleRate(tts);
  const int32_t speakers = SherpaOnnxOfflineTtsNumSpeakers(tts);
  fprintf(stderr, "C API smoke: sample_rate=%d speakers=%d.\\n", sample_rate, speakers);
  fflush(stderr);
  if (sample_rate != 22050 || speakers < 1) {
    fprintf(stderr, "Unexpected model metadata: sample_rate=%d speakers=%d\n",
            sample_rate, speakers);
    exit_code = 4;
    goto cleanup;
  }

  SherpaOnnxGenerationConfig generation;
  memset(&generation, 0, sizeof(generation));
  generation.sid = 0;
  generation.speed = 1.0f;
  generation.silence_scale = 0.2f;

  fprintf(stderr, "C API smoke: generating speech.\\n");
  fflush(stderr);
  const SherpaOnnxGeneratedAudio *audio =
      SherpaOnnxOfflineTtsGenerateWithConfig(
          tts, "Shadecode Student offline narration verification.",
          &generation, NULL, NULL);
  if (audio == NULL || audio->samples == NULL || audio->n <= 0 ||
      audio->sample_rate != sample_rate) {
    fprintf(stderr, "Sherpa C API returned invalid generated audio.\n");
    if (audio != NULL) {
      SherpaOnnxDestroyOfflineTtsGeneratedAudio(audio);
    }
    exit_code = 5;
    goto cleanup;
  }

  fprintf(stderr, "C API smoke: generation returned %d samples at %d Hz.\\n", audio->n, audio->sample_rate);
  fflush(stderr);
  float peak = 0.0f;
  for (int32_t i = 0; i < audio->n; ++i) {
    const float sample = audio->samples[i];
    if (sample > 1.0f || sample < -1.0f) {
      fprintf(stderr, "Generated PCM sample is outside [-1, 1].\n");
      exit_code = 6;
      break;
    }
    const float magnitude = fabsf(sample);
    if (magnitude > peak) {
      peak = magnitude;
    }
  }

  if (exit_code == 0 && peak < 0.000001f) {
    fprintf(stderr, "Sherpa C API generated silent audio.\n");
    exit_code = 7;
  }

  if (exit_code == 0 &&
      SherpaOnnxWriteWave(audio->samples, audio->n, audio->sample_rate,
                          argv[4]) != 1) {
    fprintf(stderr, "SherpaOnnxWriteWave failed.\n");
    exit_code = 8;
  }

  if (exit_code == 0) {
    printf("C API synthesis passed: sample_rate=%d samples=%d speakers=%d peak=%.6f\n",
           sample_rate, audio->n, speakers, peak);
    printf("WAV output: %s\n", argv[4]);
  }

  SherpaOnnxDestroyOfflineTtsGeneratedAudio(audio);

cleanup:
  SherpaOnnxDestroyOfflineTts(tts);
  return exit_code;
}
