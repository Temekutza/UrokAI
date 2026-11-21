import pytest

from features.accounts import ensure_accounts
from features.archive import reset_cabinet
from features.session import clear_session_secret


@pytest.fixture(autouse=True)
def cabinet_storage(monkeypatch: pytest.MonkeyPatch, tmp_path) -> None:
    monkeypatch.setenv("CABINET_DIR", str(tmp_path))
    monkeypatch.setenv("CABINET_DATABASE_URL", f"sqlite:///{tmp_path / 'cabinet.sqlite'}")
    reset_cabinet()
    clear_session_secret()
    ensure_accounts()
    yield
    reset_cabinet()
    clear_session_secret()
