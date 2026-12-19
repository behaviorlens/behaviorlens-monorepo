"""Which version of each task a study's participants get.

Until someone takes part, a study follows its tasks: an edit shows in the study. The first
participant fixes them, title included, because everyone in a study must be asked the same
thing, and nobody may be sent somewhere they did not agree to. A later edit of the task
then changes how attempts are graded (app/evaluations.py), never what participants get.
"""

from dataclasses import dataclass

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.models import Project, StudyTask, Task, TaskVersion
from app.projects_api import origin_of


@dataclass(frozen=True)
class AssignedTask:
    task_id: str
    title: str
    version: TaskVersion


def assigned_tasks(db: Session, study_id: str) -> list[AssignedTask]:
    """The study's tasks in order, each as participants get it."""
    rows = db.execute(
        select(Task.id, func.coalesce(StudyTask.title, Task.title), TaskVersion)
        .select_from(StudyTask)
        .join(Task, Task.id == StudyTask.task_id)
        .join(
            TaskVersion,
            or_(
                TaskVersion.id == StudyTask.task_version_id,
                and_(
                    StudyTask.task_version_id.is_(None),
                    TaskVersion.task_id == Task.id,
                    TaskVersion.version == Task.current_version,
                ),
            ),
        )
        .where(StudyTask.study_id == study_id)
        .order_by(StudyTask.position)
    )
    return [AssignedTask(task_id, title, version) for task_id, title, version in rows]


def fix_versions(db: Session, study_id: str, assigned: list[AssignedTask]) -> None:
    """Keeps the study at the versions in `assigned`. The caller holds the study's lock."""
    links = {
        link.task_id: link
        for link in db.scalars(select(StudyTask).where(StudyTask.study_id == study_id))
    }
    for task in assigned:
        link = links[task.task_id]
        if link.task_version_id is None:
            link.task_version_id = task.version.id
            link.title = task.title


def starts_on_allowed_site(project: Project, version: TaskVersion) -> bool:
    """Whether a visit that begins at the task's start address would be recorded."""
    return origin_of(version.start_url) in project.allowed_origins
