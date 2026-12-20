"""Which version of each task a study's participants get.

A study keeps its tasks as they were when it was created, title included, because everyone in
a study must be asked the same thing, and nobody may be sent somewhere they did not agree to.
A later edit of a task changes how attempts are graded (app/evaluations.py), never what
participants get.
"""

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Project, StudyTask, TaskVersion
from app.projects_api import origin_of


@dataclass(frozen=True)
class AssignedTask:
    task_id: str
    title: str
    version: TaskVersion


def assigned_tasks(db: Session, study_id: str) -> list[AssignedTask]:
    """The study's tasks in order, each as participants get it."""
    rows = db.execute(
        select(StudyTask.task_id, StudyTask.title, TaskVersion)
        .join(TaskVersion, TaskVersion.id == StudyTask.task_version_id)
        .where(StudyTask.study_id == study_id)
        .order_by(StudyTask.position)
    )
    return [AssignedTask(task_id, title, version) for task_id, title, version in rows]


def starts_on_allowed_site(project: Project, version: TaskVersion) -> bool:
    """Whether a visit that begins at the task's start address would be recorded."""
    return origin_of(version.start_url) in project.allowed_origins
