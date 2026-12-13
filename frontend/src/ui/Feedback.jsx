import { forwardRef } from 'react';
import { Alert as MantineAlert, Loader as MantineLoader } from '@mantine/core';
import { cx } from './cx';

const LOADER_SIZE = { small: 20, medium: 28, large: 40 };

const COLOR_BY_STYLE = {
  error: 'red',
  success: 'green',
  warning: 'orange',
  informative: 'brand',
  info: 'brand',
  primary: 'brand'
};

export const Loader = forwardRef(function Loader({ className, size = 'medium', ...rest }, ref) {
  return (
    <MantineLoader
      ref={ref}
      className={cx('bl-loader', className)}
      size={LOADER_SIZE[size] || size}
      color="brand"
      role="status"
      aria-label="Loading"
      {...rest}
    />
  );
});

export const Alert = forwardRef(function Alert({
  className, colorStyle = 'informative', compact, description, title, children, ...rest
}, ref) {
  return (
    <MantineAlert
      ref={ref}
      className={cx('bl-alert', className)}
      color={COLOR_BY_STYLE[colorStyle] || 'brand'}
      variant="light"
      title={title}
      p={compact ? 'xs' : 'sm'}
      {...rest}
    >
      {description}
      {children}
    </MantineAlert>
  );
});
