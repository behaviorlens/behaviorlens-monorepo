import React from 'react';
import PropTypes from 'prop-types';
import BrandMark from './BrandMark';

// The signed-out pages: the logo and name centred at the top, the card below.
const AuthLayout = ({ children }) => (
  <main className="auth-page auth-page-branded">
    <div className="auth-stack">
      <BrandMark />
      {children}
    </div>
  </main>
);

AuthLayout.propTypes = {
  children: PropTypes.node.isRequired
};

export default AuthLayout;
