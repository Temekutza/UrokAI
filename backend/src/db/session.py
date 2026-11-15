import os
from collections.abc import Iterator
from contextlib import contextmanager
from urllib.parse import quote_plus

from dotenv import load_dotenv
from pgvector.psycopg import register_vector
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

_ENV_KEYS = (
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_HOST",
    "POSTGRES_PORT",
    "POSTGRES_DB",
)

_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def _load_env() -> None:
    if all(key in os.environ for key in _ENV_KEYS):
        return
    load_dotenv()


def database_url(database: str | None = None) -> str:
    _load_env()
    user = os.environ["POSTGRES_USER"]
    if user == "postgres":
        raise RuntimeError("Приложение подключается только как urokai")
    user = quote_plus(user)
    password = quote_plus(os.environ["POSTGRES_PASSWORD"])
    host = os.environ["POSTGRES_HOST"]
    port = os.environ["POSTGRES_PORT"]
    name = database if database is not None else os.environ["POSTGRES_DB"]
    return f"postgresql+psycopg://{user}:{password}@{host}:{port}/{name}"


def make_engine(database: str | None = None) -> Engine:
    engine = create_engine(database_url(database), pool_pre_ping=True)

    @event.listens_for(engine, "connect")
    def _register_pgvector(dbapi_connection, _connection_record) -> None:
        register_vector(dbapi_connection)

    return engine


def make_session_factory(database: str | None = None) -> sessionmaker[Session]:
    return sessionmaker(make_engine(database))


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = make_engine()
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(get_engine())
    return _session_factory


def get_db() -> Iterator[Session]:
    session = get_session_factory()()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


@contextmanager
def session_scope(database: str | None = None) -> Iterator[Session]:
    if database is None:
        session = get_session_factory()()
    else:
        session = make_session_factory(database)()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
