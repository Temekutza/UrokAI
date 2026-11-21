import struct
import zlib
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from db.models import CabinetAccount
from features.accounts import hash_password
from features.archive import engine
from features.edu_import.classify import classify_path
from features.edu_import.encoding import recover_name
from features.edu_import.safety import UnsafePath, normalize_relative, safe_destination
from features.edu_import.store import list_materials, rollback_batch, upsert_material
from features.edu_import.zipwalk import read_member, walk_local
from main import app
from tests.support import auth_headers

client = TestClient(app)


def test_cp866_names_are_recovered_without_touching_bytes() -> None:
    text = "история и обществознание/5А класс Финикия 08.10/1.pdf"
    raw = text.encode("cp866")
    decision = recover_name(raw, False)
    assert decision.proposed == text
    assert decision.hypothesis == "cp866"
    assert decision.confidence == "high"
    assert decision.action == "use_proposed"
    assert raw == text.encode("cp866")


def test_low_confidence_name_is_not_replaced() -> None:
    decision = recover_name(b"\xff\xfe", True)
    assert decision.action == "keep_original"
    assert decision.confidence == "low"


def test_grade_folder_is_not_turned_into_another_class() -> None:
    mixed = classify_path("история и обществознание/5А класс Финикия 08.10/1.pdf", "pdf")
    assert mixed.class_name == "5А"
    assert mixed.subject == ""
    assert mixed.topic == "Финикия"
    assert mixed.ui_type == "scan"
    society = classify_path("история и обществознание/9А обществознание тест + письм вопрос/1.pdf", "pdf")
    assert society.subject == "Обществознание"
    assert society.class_name == "9А"
    assert society.ui_type == "test"
    worksheet = classify_path("начальная школа 1/Математика 2 Б. Числовые выражения/СР + и - в 100.docx", "docx")
    assert worksheet.class_name == "2Б"
    assert worksheet.subject == "Математика"
    assert worksheet.ui_type == "worksheet"
    assert worksheet.use == "independent"


def test_unsafe_archive_paths_are_rejected(tmp_path: Path) -> None:
    for name in ("../secret.txt", "..\\secret.txt", "/tmp/secret.txt", "C:/secret.txt", "//server/share/a.txt"):
        try:
            safe_destination(tmp_path, name)
        except UnsafePath:
            continue
        raise AssertionError(name)
    assert normalize_relative("папка/файл.pdf") == "папка/файл.pdf"


def _stream_zip(path: Path, name: str, data: bytes) -> None:
    raw_name = name.encode("utf-8")
    compressed = zlib.compress(data)[2:-4]
    header = struct.pack("<IHHHHHIIIHH", 0x04034B50, 20, 0x8, 8, 0, 0, 0, 0, 0, len(raw_name), 0)
    descriptor = struct.pack("<4sIII", b"PK\x07\x08", zlib.crc32(data) & 0xFFFFFFFF, len(compressed), len(data))
    path.write_bytes(header + raw_name + compressed + descriptor)


def test_streaming_zip_round_trip(tmp_path: Path) -> None:
    target = tmp_path / "piece.zip"
    payload = "Финикия".encode() * 20
    _stream_zip(target, "Образование/Кейс.pdf", payload)
    entries = walk_local(target)
    assert len(entries) == 1 and entries[0].complete
    assert read_member(target, entries[0], 1000) == payload


def test_truncated_descriptor_is_not_extracted(tmp_path: Path) -> None:
    name = "Обрыв.zip".encode()
    header = struct.pack("<IHHHHHIIIHH", 0x04034B50, 20, 0x8, 8, 0, 0, 0, 0, 0, len(name), 0)
    (tmp_path / "cut.zip").write_bytes(header + name + b"not-a-zip")
    entries = walk_local(tmp_path / "cut.zip")
    assert entries[0].complete is False
    try:
        read_member(tmp_path / "cut.zip", entries[0], 1000)
    except ValueError:
        return
    raise AssertionError("truncated entry was read")


def test_high_compression_ratio_is_refused(tmp_path: Path) -> None:
    data = b"\0" * 1_200_000
    target = tmp_path / "bomb.zip"
    _stream_zip(target, "zero.bin", data)
    entry = walk_local(target)[0]
    try:
        read_member(target, entry, 2_000_000)
    except ValueError as error:
        assert "ratio" in str(error)
        return
    raise AssertionError("zip bomb was accepted")


def _material(key: str = "lib-test") -> tuple[dict[str, object], list[dict[str, object]]]:
    body = b"%PDF-1.4 pilot"
    return {
        "material_key": key,
        "batch_id": "pilot-1",
        "title": "Финикия",
        "description": "Скан",
        "class_name": "5А",
        "subject": "",
        "topic": "Финикия",
        "material_type": "scan",
        "pedagogical_type": "scan",
        "format": "pdf",
        "text_status": "scanned",
        "source_archive": "Образование.zip",
    }, [{
        "entry_id": "entry-1",
        "role": "primary_document",
        "original_name": "1.pdf",
        "archive_path": "история/1.pdf",
        "content": body,
        "sha256": __import__("hashlib").sha256(body).hexdigest(),
        "media_type": "application/pdf",
    }]


def test_import_is_idempotent_and_rolls_back() -> None:
    material, assets = _material()
    headers = auth_headers(client)
    assert upsert_material(material, assets) == "imported"
    assert upsert_material(material, assets) == "unchanged"
    listed = client.get("/library", headers=headers).json()["items"]
    assert [item["title"] for item in listed] == ["Финикия"]
    assert listed[0]["className"] == "5А"
    asset = client.get(listed[0]["assets"][0]["url"], headers=headers)
    assert asset.status_code == 200
    assert asset.content == assets[0]["content"]
    session = Session(bind=engine())
    try:
        session.add(CabinetAccount(
            account_id="teacher-library-other",
            role="teacher",
            name="Другой учитель",
            login="library-other",
            password=hash_password("library-other"),
            student_id="",
            class_id="grade-7",
        ))
        session.commit()
    finally:
        session.close()
    other = TestClient(app)
    other_headers = auth_headers(other, "teacher", "library-other", "library-other")
    assert other.get("/library", headers=other_headers).json()["items"] == []
    assert other.get(listed[0]["assets"][0]["url"], headers=other_headers).status_code == 404
    assert client.get("/files", headers=headers).json()["items"] == []
    assert rollback_batch("pilot-1") == 1
    assert list_materials() == []
    assert client.get("/library/assets/1", headers=headers).status_code == 404


def test_interrupted_save_does_not_keep_a_file(monkeypatch, tmp_path: Path) -> None:
    def stop(self: Session) -> None:
        raise RuntimeError("interrupted")

    monkeypatch.setattr(Session, "commit", stop)
    material, assets = _material("lib-broken")
    try:
        upsert_material(material, assets)
    except RuntimeError:
        pass
    else:
        raise AssertionError("import continued after interruption")
    files = list((tmp_path / "files").glob("*")) if (tmp_path / "files").exists() else []
    assert files == []
