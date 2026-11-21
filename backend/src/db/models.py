from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, DateTime, ForeignKey, Identity, Integer, Numeric, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db.base import Base


def _identity() -> Identity:
    return Identity(always=True)


class Teacher(Base):
    __tablename__ = "teachers"
    __table_args__ = {"comment": "Учителя — авторы планов и ДЗ, назначающие работы"}

    teacher_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)

    class_links: Mapped[list[TeacherClass]] = relationship(back_populates="teacher")
    classes: Mapped[list[Class]] = relationship(
        secondary="teacher_classes",
        back_populates="teachers",
        viewonly=True,
    )
    lesson_plans: Mapped[list[LessonPlan]] = relationship(back_populates="teacher")
    homeworks: Mapped[list[Homework]] = relationship(back_populates="teacher")
    assignments: Mapped[list[Assignment]] = relationship(back_populates="teacher")


class Student(Base):
    __tablename__ = "students"
    __table_args__ = {"comment": "Ученики — получатели заданий"}

    student_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)

    class_links: Mapped[list[ClassStudent]] = relationship(back_populates="student")
    classes: Mapped[list[Class]] = relationship(
        secondary="class_students",
        back_populates="students",
        viewonly=True,
    )
    parent_links: Mapped[list[ParentStudent]] = relationship(back_populates="student")
    parents: Mapped[list[Parent]] = relationship(
        secondary="parent_students",
        back_populates="students",
        viewonly=True,
    )
    assignments: Mapped[list[Assignment]] = relationship(back_populates="student")


class Parent(Base):
    __tablename__ = "parents"
    __table_args__ = {"comment": "Родители — могут просматривать результаты своих детей"}

    parent_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)

    student_links: Mapped[list[ParentStudent]] = relationship(back_populates="parent")
    students: Mapped[list[Student]] = relationship(
        secondary="parent_students",
        back_populates="parents",
        viewonly=True,
    )


class Class(Base):
    __tablename__ = "classes"
    __table_args__ = {
        "comment": "Школьные классы: отдельный экземпляр для каждого учебного года"
    }

    class_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    academic_year: Mapped[str] = mapped_column(Text)

    teacher_links: Mapped[list[TeacherClass]] = relationship(back_populates="school_class")
    teachers: Mapped[list[Teacher]] = relationship(
        secondary="teacher_classes",
        back_populates="classes",
        viewonly=True,
    )
    student_links: Mapped[list[ClassStudent]] = relationship(back_populates="school_class")
    students: Mapped[list[Student]] = relationship(
        secondary="class_students",
        back_populates="classes",
        viewonly=True,
    )
    lesson_plan_links: Mapped[list[LessonPlanClass]] = relationship(
        back_populates="school_class"
    )
    lesson_plans: Mapped[list[LessonPlan]] = relationship(
        secondary="lesson_plan_classes",
        back_populates="classes",
        viewonly=True,
    )


class TeacherClass(Base):
    __tablename__ = "teacher_classes"
    __table_args__ = {"comment": "Связь учителей с классами (M:N)"}

    teacher_id: Mapped[int] = mapped_column(
        ForeignKey("teachers.teacher_id"), primary_key=True
    )
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.class_id"), primary_key=True)

    teacher: Mapped[Teacher] = relationship(back_populates="class_links")
    school_class: Mapped[Class] = relationship(back_populates="teacher_links")


class ClassStudent(Base):
    __tablename__ = "class_students"
    __table_args__ = {"comment": "История принадлежности учеников к классам"}

    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.student_id"), primary_key=True
    )
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.class_id"), primary_key=True)

    student: Mapped[Student] = relationship(back_populates="class_links")
    school_class: Mapped[Class] = relationship(back_populates="student_links")


class ParentStudent(Base):
    __tablename__ = "parent_students"
    __table_args__ = {"comment": "Связь родителей с учениками (M:N)"}

    parent_id: Mapped[int] = mapped_column(ForeignKey("parents.parent_id"), primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.student_id"), primary_key=True
    )

    parent: Mapped[Parent] = relationship(back_populates="student_links")
    student: Mapped[Student] = relationship(back_populates="parent_links")


class LessonPlan(Base):
    __tablename__ = "lesson_plans"
    __table_args__ = {"comment": "Подготовленные планы и материалы уроков"}

    lesson_plan_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)
    teacher_id: Mapped[int] = mapped_column(ForeignKey("teachers.teacher_id"))

    teacher: Mapped[Teacher] = relationship(back_populates="lesson_plans")
    class_links: Mapped[list[LessonPlanClass]] = relationship(back_populates="lesson_plan")
    classes: Mapped[list[Class]] = relationship(
        secondary="lesson_plan_classes",
        back_populates="lesson_plans",
        viewonly=True,
    )
    homework: Mapped[Homework | None] = relationship(
        back_populates="lesson_plan",
        uselist=False,
    )


class LessonPlanClass(Base):
    __tablename__ = "lesson_plan_classes"
    __table_args__ = {"comment": "Классы, для которых используется план урока (M:N)"}

    lesson_plan_id: Mapped[int] = mapped_column(
        ForeignKey("lesson_plans.lesson_plan_id"), primary_key=True
    )
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.class_id"), primary_key=True)

    lesson_plan: Mapped[LessonPlan] = relationship(back_populates="class_links")
    school_class: Mapped[Class] = relationship(back_populates="lesson_plan_links")


class Homework(Base):
    __tablename__ = "homeworks"
    __table_args__ = {"comment": "Домашние задания, включая заготовки без назначений"}

    homework_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)
    teacher_id: Mapped[int] = mapped_column(
        ForeignKey("teachers.teacher_id"),
        comment="Автор домашнего задания",
    )
    lesson_plan_id: Mapped[int | None] = mapped_column(
        ForeignKey("lesson_plans.lesson_plan_id"),
        unique=True,
    )

    teacher: Mapped[Teacher] = relationship(back_populates="homeworks")
    lesson_plan: Mapped[LessonPlan | None] = relationship(back_populates="homework")
    assignments: Mapped[list[Assignment]] = relationship(back_populates="homework")


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = {"comment": "Индивидуальные назначения домашних заданий ученикам"}

    assignment_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)
    homework_id: Mapped[int] = mapped_column(ForeignKey("homeworks.homework_id"))
    student_id: Mapped[int] = mapped_column(ForeignKey("students.student_id"))
    teacher_id: Mapped[int] = mapped_column(
        ForeignKey("teachers.teacher_id"),
        comment="Учитель, фактически назначивший ДЗ",
    )

    homework: Mapped[Homework] = relationship(back_populates="assignments")
    student: Mapped[Student] = relationship(back_populates="assignments")
    teacher: Mapped[Teacher] = relationship(back_populates="assignments")
    solutions: Mapped[list[Solution]] = relationship(back_populates="assignment")


class Solution(Base):
    __tablename__ = "solutions"
    __table_args__ = {"comment": "Попытки выполнения ДЗ и возможный результат проверки"}

    solution_id: Mapped[int] = mapped_column(BigInteger, _identity(), primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("assignments.assignment_id"))
    answer: Mapped[str | None] = mapped_column(Text)
    grade: Mapped[Decimal | None] = mapped_column(
        Numeric,
        comment="Условная числовая оценка; формат результата ещё не согласован",
    )

    assignment: Mapped[Assignment] = relationship(back_populates="solutions")


class CabinetFile(Base):
    __tablename__ = "cabinet_files"
    __table_args__ = {"comment": "Прикреплённые материалы и собранные презентации"}

    file_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[str] = mapped_column(Text, default="teacher-demo", index=True)
    original_name: Mapped[str] = mapped_column(Text)
    stored_name: Mapped[str] = mapped_column(Text)
    media_type: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    kind: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LibraryMaterial(Base):
    __tablename__ = "library_materials"
    __table_args__ = {"comment": "Учебные материалы, импортированные в библиотеку кабинета"}

    material_key: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[str] = mapped_column(Text, default="teacher-demo", index=True)
    batch_id: Mapped[str] = mapped_column(Text)
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, default="")
    class_name: Mapped[str] = mapped_column(Text, default="")
    subject: Mapped[str] = mapped_column(Text, default="")
    topic: Mapped[str] = mapped_column(Text, default="")
    material_type: Mapped[str] = mapped_column(Text)
    pedagogical_type: Mapped[str] = mapped_column(Text, default="")
    format: Mapped[str] = mapped_column(Text)
    use: Mapped[str] = mapped_column(Text, default="")
    source_text: Mapped[str] = mapped_column(Text, default="")
    text_status: Mapped[str] = mapped_column(Text, default="none")
    confidence_json: Mapped[str] = mapped_column(Text, default="{}")
    source_archive: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(Text, default="imported")
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    assets: Mapped[list[LibraryAsset]] = relationship(back_populates="material", cascade="all, delete-orphan")


class LibraryAsset(Base):
    __tablename__ = "library_assets"
    __table_args__ = {"comment": "Файлы учебного материала в хранилище кабинета"}

    asset_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    material_key: Mapped[str] = mapped_column(ForeignKey("library_materials.material_key"))
    entry_id: Mapped[str] = mapped_column(Text, unique=True)
    role: Mapped[str] = mapped_column(Text)
    original_name: Mapped[str] = mapped_column(Text)
    archive_path: Mapped[str] = mapped_column(Text)
    stored_name: Mapped[str] = mapped_column(Text)
    media_type: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    sha256: Mapped[str] = mapped_column(Text)
    width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)

    material: Mapped[LibraryMaterial] = relationship(back_populates="assets")


class WorkGrade(Base):
    __tablename__ = "work_grades"
    __table_args__ = {"comment": "Итоговые оценки проверенных работ"}

    submission_id: Mapped[str] = mapped_column(Text, primary_key=True)
    student_id: Mapped[str] = mapped_column(Text, default="")
    student_name: Mapped[str] = mapped_column(Text, default="")
    class_name: Mapped[str] = mapped_column(Text, default="")
    subject: Mapped[str] = mapped_column(Text, default="")
    title: Mapped[str] = mapped_column(Text, default="")
    teacher_id: Mapped[str] = mapped_column(Text, default="")
    grade: Mapped[int] = mapped_column(Integer)
    comment: Mapped[str] = mapped_column(Text, default="")
    graded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CabinetNote(Base):
    __tablename__ = "cabinet_notes"
    __table_args__ = {"comment": "Запросы помощника и ответы, которые нужно сохранить"}

    note_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    kind: Mapped[str] = mapped_column(Text)
    prompt: Mapped[str] = mapped_column(Text)
    answer: Mapped[str | None] = mapped_column(Text)
    provider: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChatThread(Base):
    __tablename__ = "chat_threads"
    __table_args__ = {"comment": "Диалоги аккаунта с помощником"}

    thread_id: Mapped[str] = mapped_column(Text, primary_key=True)
    owner_id: Mapped[str] = mapped_column(Text, index=True)
    title: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = {"comment": "Сообщения диалога с помощником"}

    message_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    thread_id: Mapped[str] = mapped_column(ForeignKey("chat_threads.thread_id"), index=True)
    payload: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CabinetAccount(Base):
    __tablename__ = "cabinet_accounts"
    __table_args__ = {"comment": "Учётные записи кабинета: учитель, ученик и родитель"}

    account_id: Mapped[str] = mapped_column(Text, primary_key=True)
    role: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    login: Mapped[str] = mapped_column(Text, unique=True)
    password: Mapped[str] = mapped_column(Text)
    student_id: Mapped[str] = mapped_column(Text, default="")
    class_id: Mapped[str] = mapped_column(Text, default="")
