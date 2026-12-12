import React from 'react';
import PropTypes from 'prop-types';

// The BehaviorLens logo: a click ripple (two fading rings around a solid dot)
// beside the one-word name.
const BrandMark = ({ className = '' }) => (
  <div className={`auth-brand ${className}`.trim()}>
    <svg className="auth-brand-mark" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeWidth="1.8" opacity="0.35" />
      <circle cx="20" cy="20" r="11.5" fill="none" stroke="currentColor" strokeWidth="2.2" opacity="0.7" />
      <circle cx="20" cy="20" r="6" fill="currentColor" />
    </svg>
    <span className="auth-brand-name">BehaviorLens</span>
  </div>
);

BrandMark.propTypes = {
  className: PropTypes.string
};

export default BrandMark;
