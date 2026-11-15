from pgvector.sqlalchemy import Vector

from db.base import Base
from db.models import (
    Assignment,
    Class,
    ClassStudent,
    Homework,
    LessonPlan,
    LessonPlanClass,
    Parent,
    ParentStudent,
    Solution,
    Student,
    Teacher,
    TeacherClass,
)
from db.session import (
    database_url,
    get_db,
    get_engine,
    get_session_factory,
    make_engine,
    make_session_factory,
    session_scope,
)

__all__ = [
    "Assignment",
    "Base",
    "Class",
    "ClassStudent",
    "Homework",
    "LessonPlan",
    "LessonPlanClass",
    "Parent",
    "ParentStudent",
    "Solution",
    "Student",
    "Teacher",
    "TeacherClass",
    "Vector",
    "database_url",
    "get_db",
    "get_engine",
    "get_session_factory",
    "make_engine",
    "make_session_factory",
    "session_scope",
]
