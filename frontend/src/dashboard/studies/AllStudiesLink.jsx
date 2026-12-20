import React from 'react';
import { IconAngleLeft } from '../../ui/icons';
import { studiesPath } from '../shared/behaviorLensPaths';
import { BackLink } from '../tasks/ScBehaviorLensTasks';

const AllStudiesLink = () => (
  <BackLink to={studiesPath()} aria-label="Back to Studies">
    <IconAngleLeft aria-hidden="true" />
    Back
  </BackLink>
);

export default AllStudiesLink;
