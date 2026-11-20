import pytest

from features.archive import reset_cabinet


@pytest.fixture(autouse=True)
def cabinet_storage(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.setenv("CABINET_DIR", str(tmp_path))
    monkeypatch.setenv("CABINET_DATABASE_URL", f"sqlite:///{tmp_path / 'cabinet.sqlite'}")
    reset_cabinet()
    yield
    reset_cabinet()
