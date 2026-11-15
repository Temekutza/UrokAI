-- ИИ-помощник учителя: минимальная схема PostgreSQL по реляционной модели v0.4.
-- 12 таблиц. Не содержит отложенные расширения (например, homework_access).
-- Скрипт рассчитан на запуск в ПУСТОЙ базе данных.
-- Он не удаляет и не изменяет существующие таблицы.
-- Используется схема public (или текущая схема из search_path).

BEGIN;

-- Участники учебного процесса.
CREATE TABLE teachers (
    teacher_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);

CREATE TABLE students (
    student_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);

CREATE TABLE parents (
    parent_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);

-- Экземпляр класса относится к одному учебному году.
CREATE TABLE classes (
    class_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          TEXT NOT NULL,
    academic_year TEXT NOT NULL
);

-- Исторические связи с классами и родителями.
CREATE TABLE teacher_classes (
    teacher_id BIGINT NOT NULL REFERENCES teachers(teacher_id),
    class_id   BIGINT NOT NULL REFERENCES classes(class_id),
    PRIMARY KEY (teacher_id, class_id)
);

CREATE TABLE class_students (
    student_id BIGINT NOT NULL REFERENCES students(student_id),
    class_id   BIGINT NOT NULL REFERENCES classes(class_id),
    PRIMARY KEY (student_id, class_id)
);

CREATE TABLE parent_students (
    parent_id  BIGINT NOT NULL REFERENCES parents(parent_id),
    student_id BIGINT NOT NULL REFERENCES students(student_id),
    PRIMARY KEY (parent_id, student_id)
);

-- Планы уроков и их связь с классами.
CREATE TABLE lesson_plans (
    lesson_plan_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id     BIGINT NOT NULL REFERENCES teachers(teacher_id)
);

CREATE TABLE lesson_plan_classes (
    lesson_plan_id BIGINT NOT NULL REFERENCES lesson_plans(lesson_plan_id),
    class_id       BIGINT NOT NULL REFERENCES classes(class_id),
    PRIMARY KEY (lesson_plan_id, class_id)
);

-- Домашняя работа может существовать без назначения и без плана урока.
-- UNIQUE + допускаемый NULL обеспечивают не более одного ДЗ для одного плана.
CREATE TABLE homeworks (
    homework_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    teacher_id     BIGINT NOT NULL REFERENCES teachers(teacher_id),
    lesson_plan_id BIGINT UNIQUE REFERENCES lesson_plans(lesson_plan_id)
);

-- Каждая строка = отдельная выдача работы конкретному ученику.
-- Повторение пары (homework_id, student_id) допускается.
CREATE TABLE assignments (
    assignment_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    homework_id   BIGINT NOT NULL REFERENCES homeworks(homework_id),
    student_id    BIGINT NOT NULL REFERENCES students(student_id),
    teacher_id    BIGINT NOT NULL REFERENCES teachers(teacher_id)
);

-- Каждая строка = отдельная попытка по назначению.
-- answer и grade — условные поля; шкала и формат оценки пока не утверждены.
-- NULL в grade означает, что числовой результат проверки пока не записан.
CREATE TABLE solutions (
    solution_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assignment_id BIGINT NOT NULL REFERENCES assignments(assignment_id),
    answer        TEXT,
    grade         NUMERIC
);

-- Краткие описания хранятся прямо в PostgreSQL.
COMMENT ON TABLE teachers IS 'Учителя — авторы планов и ДЗ, назначающие работы';
COMMENT ON TABLE students IS 'Ученики — получатели заданий';
COMMENT ON TABLE parents IS 'Родители — могут просматривать результаты своих детей';
COMMENT ON TABLE classes IS 'Школьные классы: отдельный экземпляр для каждого учебного года';
COMMENT ON TABLE teacher_classes IS 'Связь учителей с классами (M:N)';
COMMENT ON TABLE class_students IS 'История принадлежности учеников к классам';
COMMENT ON TABLE parent_students IS 'Связь родителей с учениками (M:N)';
COMMENT ON TABLE lesson_plans IS 'Подготовленные планы и материалы уроков';
COMMENT ON TABLE lesson_plan_classes IS 'Классы, для которых используется план урока (M:N)';
COMMENT ON TABLE homeworks IS 'Домашние задания, включая заготовки без назначений';
COMMENT ON TABLE assignments IS 'Индивидуальные назначения домашних заданий ученикам';
COMMENT ON TABLE solutions IS 'Попытки выполнения ДЗ и возможный результат проверки';

COMMENT ON COLUMN homeworks.teacher_id IS 'Автор домашнего задания';
COMMENT ON COLUMN assignments.teacher_id IS 'Учитель, фактически назначивший ДЗ';
COMMENT ON COLUMN solutions.grade IS 'Условная числовая оценка; формат результата ещё не согласован';

-- Сознательно НЕ добавлены: таблица пользователей, homework_access,
-- контроль «один класс на учебный год» для ученика, обязательная непустота
-- действующего класса, права доступа, статус проверки и шкала оценок.
-- Дополнительные индексы для чтения данных выбираются позже по запросам.
-- Нет ON DELETE CASCADE: связанные исторические записи не удаляются автоматически.

COMMIT;
