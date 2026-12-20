import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, CenteredLoader } from '../../ui';
import { IconPlus } from '../../ui/icons';
import { listStudies } from '../../services/BehaviorLensService';
import {
  ProjectActions, ProjectCard, ProjectCardTitle, ProjectCopy
} from '../project/ScBehaviorLensProject';
import { newStudyPath, studyPath } from '../shared/behaviorLensPaths';
import {
  ItemDetail, ItemList, ItemMain, ItemRow, ItemSide, ItemTitle, Note, PageToolbar, WidePage
} from '../tasks/ScBehaviorLensTasks';
import { StatusTag } from './ScBehaviorLensStudies';
import { STUDY_STATUS_LABELS } from './studyHelpers';

const counted = (count, one, several) => `${count} ${count === 1 ? one : several}`;

// The project's studies: tasks given to people through a link.
const StudiesPage = () => {
  const [studies, setStudies] = useState(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    return listStudies().then(setStudies).catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <WidePage>
      <PageToolbar>
        <p>
          A study gives tasks to people. Send them its link: they agree to be recorded, do the
          tasks on your site, and you see here how each attempt went.
        </p>
        <Button as={Link} to={newStudyPath()} startIcon={IconPlus}>New study</Button>
      </PageToolbar>
      {failed && (
        <>
          <Alert colorStyle="error" role="alert" description="The studies could not be loaded." />
          <ProjectActions>
            <Button variant="outline" colorStyle="secondary" onClick={load}>Try again</Button>
          </ProjectActions>
        </>
      )}
      {!studies && !failed && <CenteredLoader />}
      {studies && studies.items.length === 0 && (
        <ProjectCard>
          <ProjectCardTitle>No studies yet</ProjectCardTitle>
          <ProjectCopy>Create a task first, then a study that asks people to do it.</ProjectCopy>
        </ProjectCard>
      )}
      {studies && studies.items.length > 0 && (
        <ProjectCard aria-label="Studies">
          <ItemList>
            {studies.items.map(study => (
              <ItemRow key={study.id} data-testid={`study-${study.id}`}>
                <ItemMain>
                  <ItemTitle to={studyPath(study.id)}>{study.name}</ItemTitle>
                  <ItemDetail>
                    {`${counted(study.task_ids.length, 'task', 'tasks')} · ${counted(study.participant_count, 'participant', 'participants')}`}
                  </ItemDetail>
                </ItemMain>
                <ItemSide>
                  <StatusTag size="small" $status={study.status}>
                    {STUDY_STATUS_LABELS[study.status]}
                  </StatusTag>
                </ItemSide>
              </ItemRow>
            ))}
          </ItemList>
          {studies.total > studies.items.length && (
            <Note>{`Showing the newest ${studies.items.length} of ${studies.total} studies.`}</Note>
          )}
        </ProjectCard>
      )}
    </WidePage>
  );
};

export default StudiesPage;
