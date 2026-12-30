/**
 * Pinned local speech assets.
 *
 * Downloads only happen after an explicit user request through
 * POST /api/transcription/setup; importing a clip never downloads a model
 * silently. Sizes and SHA-256 digests are verified before anything is used.
 */

export const DEFAULT_WHISPER_MODEL = {
  id: "tiny.en-q5_1",
  label: "Whisper tiny.en (q5_1)",
  fileName: "ggml-tiny.en-q5_1.bin",
  sizeBytes: 32_166_155,
  sha256: "c77c5766f1cef09b6b7d47f21b546cbddd4157886b3b5d6d4f709e91e66c7c2b",
  url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en-q5_1.bin",
  license: "MIT (OpenAI Whisper model, GGML conversion by ggerganov/whisper.cpp)",
  note: "English-only quantized model. About 136 MB peak RSS on a 4-core CPU in testing.",
} as const;

export const WHISPER_ENGINE = {
  version: "1.9.6",
  releaseTag: "b5907",
  label: "whisper.cpp 1.9.6 CPU engine (Linux x64)",
  archiveFileName: "whisper-bin-ubuntu-x64.tar.gz",
  archiveBytes: 10_413_708,
  archiveSha256: "a6199027fe5b4239c84171d2bca4c0ff44ec86a515494d5a39b237b212d429bd",
  unpackedDirName: "whisper-bin-ubuntu-x64",
  executable: "whisper-cli",
  url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-ubuntu-x64.tar.gz",
  license: "MIT (whisper.cpp, ggerganov/ggml-org)",
} as const;

export const DEFAULT_WHISPER_LANGUAGE = "en";
