"""Рисует одну картинку системным PyTorch. Запускается отдельно от сервиса AI."""

from __future__ import annotations

import base64
import json
import os
import subprocess
import sys
import time
import urllib.request
from io import BytesIO

import torch
from diffusers import AutoPipelineForText2Image
from diffusers.utils.logging import disable_progress_bar


def _gpu_used_mib() -> int | None:
    try:
        completed = subprocess.run(
            ["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except OSError:
        return None
    if completed.returncode != 0 or not completed.stdout.strip():
        return None
    try:
        return int(completed.stdout.strip().splitlines()[0].split()[0])
    except ValueError:
        return None


def _free_gpu() -> None:
    base = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11435").rstrip("/")
    model = os.environ.get("OLLAMA_MODEL", "intime-qwen3-32b:latest")
    payload = json.dumps({"model": model, "keep_alive": 0}).encode()
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        try:
            urllib.request.urlopen(
                urllib.request.Request(
                    f"{base}/api/generate",
                    data=payload,
                    headers={"Content-Type": "application/json"},
                ),
                timeout=20,
            ).close()
        except OSError:
            pass
        used = _gpu_used_mib()
        if used is None or used < 6000:
            return
        time.sleep(0.4)
    print("out of memory", file=sys.stderr)
    raise SystemExit(1)


def _jpeg(pipe: AutoPipelineForText2Image, prompt: str) -> bytes:
    image = pipe(prompt, num_inference_steps=2, guidance_scale=0.0, width=512, height=512).images[0]
    output = BytesIO()
    image.convert("RGB").save(output, format="JPEG", quality=85)
    return output.getvalue()


def main() -> int:
    raw = sys.stdin.buffer.read()
    batch = raw.lstrip().startswith(b"[")
    if batch:
        parsed = json.loads(raw)
        prompts = [str(item).strip() for item in parsed] if isinstance(parsed, list) else []
    else:
        prompts = [raw.decode().strip()]
    if not any(prompts):
        print("пустой запрос", file=sys.stderr)
        return 2
    disable_progress_bar()
    _free_gpu()
    model = os.environ.get("LOCAL_IMAGE_MODEL", "stabilityai/sd-turbo")
    pipe = AutoPipelineForText2Image.from_pretrained(model, torch_dtype=torch.float16, variant="fp16")
    pipe.to("cuda")
    if not batch:
        sys.stdout.buffer.write(_jpeg(pipe, prompts[0]))
        return 0
    encoded: list[str] = []
    for prompt in prompts:
        if not prompt:
            encoded.append("")
            continue
        try:
            encoded.append(base64.b64encode(_jpeg(pipe, prompt)).decode("ascii"))
        except Exception as error:
            print(f"{type(error).__name__}: {error}", file=sys.stderr)
            encoded.append("")
    sys.stdout.buffer.write(json.dumps(encoded).encode())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
