import React from 'react';
import PropTypes from 'prop-types';

// The BehaviorLens logo: a 6-blade camera aperture with an open hexagonal
// center, beside the one-word name.
const BrandMark = ({ className = '' }) => (
  <div className={`auth-brand ${className}`.trim()}>
    <svg className="auth-brand-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <g fill="currentColor">
        <path d="M 27.61 20.22 L 22.00 37.49 A 17.6 17.6 0 0 0 35.28 28.74 Z" />
        <path d="M 23.61 26.70 L 5.86 30.48 A 17.6 17.6 0 0 0 20.07 37.60 Z" />
        <path d="M 16.00 26.48 L 3.86 12.99 A 17.6 17.6 0 0 0 4.79 28.86 Z" />
        <path d="M 12.39 19.78 L 18.00 2.51 A 17.6 17.6 0 0 0 4.72 11.26 Z" />
        <path d="M 16.39 13.30 L 34.14 9.52 A 17.6 17.6 0 0 0 19.93 2.40 Z" />
        <path d="M 24.00 13.52 L 36.14 27.01 A 17.6 17.6 0 0 0 35.21 11.14 Z" />
      </g>
    </svg>
    <span className="auth-brand-name">BehaviorLens</span>
  </div>
);

BrandMark.propTypes = {
  className: PropTypes.string
};

export default BrandMark;
