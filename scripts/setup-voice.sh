#!/usr/bin/env bash
# Downloads the local voice stack (whisper.cpp for speech-to-text, Piper for
# text-to-speech) into server/vendor/. Both fully local — no cloud API keys,
# no audio ever leaves this machine. Windows x64 prebuilt binaries only;
# adjust the asset names below for other platforms.
set -euo pipefail

cd "$(dirname "$0")/.."
VENDOR_DIR="server/vendor"

echo "==> whisper.cpp"
mkdir -p "$VENDOR_DIR/whisper/models" "$VENDOR_DIR/whisper/bin"
if [ ! -f "$VENDOR_DIR/whisper/bin/Release/whisper-server.exe" ]; then
  curl -sL -o /tmp/whisper-bin-x64.zip \
    https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.1/whisper-bin-x64.zip
  powershell -Command "Expand-Archive -Path '/tmp/whisper-bin-x64.zip' -DestinationPath '$VENDOR_DIR/whisper/bin' -Force"
fi
if [ ! -f "$VENDOR_DIR/whisper/models/ggml-base.en.bin" ]; then
  curl -sL -o "$VENDOR_DIR/whisper/models/ggml-base.en.bin" \
    https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin
fi

echo "==> Piper TTS"
mkdir -p "$VENDOR_DIR/piper/voices"
if [ ! -f "$VENDOR_DIR/piper/bin/piper/piper.exe" ]; then
  curl -sL -o /tmp/piper_windows_amd64.zip \
    https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip
  powershell -Command "Expand-Archive -Path '/tmp/piper_windows_amd64.zip' -DestinationPath '$VENDOR_DIR/piper/bin' -Force"
fi
if [ ! -f "$VENDOR_DIR/piper/voices/en_US-lessac-medium.onnx" ]; then
  curl -sL -o "$VENDOR_DIR/piper/voices/en_US-lessac-medium.onnx" \
    https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx
  curl -sL -o "$VENDOR_DIR/piper/voices/en_US-lessac-medium.onnx.json" \
    https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json
fi

echo "==> Done. whisper-server starts automatically with 'npm run dev:server'."
