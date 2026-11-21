from fastapi.testclient import TestClient

from features.speech import pcm_to_wav
from main import app

client = TestClient(app)


def test_pcm_becomes_wav() -> None:
    wav = pcm_to_wav(b"\x00\x00\x01\x00")
    assert wav.startswith(b"RIFF")
    assert wav[8:12] == b"WAVE"
    assert wav.endswith(b"\x00\x00\x01\x00")


def test_speech_returns_text(monkeypatch) -> None:
    monkeypatch.setattr("api.speech.transcribe", lambda payload: "сравнение дробей")
    response = client.post("/speech", content=b"\x00\x00" * 400, headers={"Content-Type": "application/octet-stream"})
    assert response.status_code == 200
    assert response.json()["text"] == "сравнение дробей"
