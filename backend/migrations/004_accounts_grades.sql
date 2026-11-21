-- Учётные записи кабинета и итоговые оценки. Не изменяет уже созданные таблицы.

BEGIN;

CREATE TABLE IF NOT EXISTS cabinet_accounts (
    account_id TEXT PRIMARY KEY,
    role       TEXT NOT NULL,
    name       TEXT NOT NULL,
    login      TEXT NOT NULL UNIQUE,
    password   TEXT NOT NULL,
    student_id TEXT NOT NULL DEFAULT '',
    class_id   TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS work_grades (
    submission_id TEXT PRIMARY KEY,
    student_id    TEXT NOT NULL DEFAULT '',
    student_name  TEXT NOT NULL DEFAULT '',
    class_name    TEXT NOT NULL DEFAULT '',
    subject       TEXT NOT NULL DEFAULT '',
    title         TEXT NOT NULL DEFAULT '',
    teacher_id    TEXT NOT NULL DEFAULT '',
    grade         INTEGER NOT NULL,
    comment       TEXT NOT NULL DEFAULT '',
    graded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE cabinet_accounts IS 'Учётные записи кабинета: учитель, ученик и родитель';
COMMENT ON TABLE work_grades IS 'Итоговые оценки проверенных работ';

COMMIT;
