import { forwardRef } from 'react';
import { Alert as MantineAlert, Loader as MantineLoader } from '@mantine/core';
import { CircleAlert } from 'lucide-react';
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

// A loader on its own, in the middle of the room it has: the rest of a page that is a
// flex column (the list shell's), or a card's width.
export const CenteredLoader = props => (
  <div className="bl-loader-center">
    <Loader {...props} />
  </div>
);

// Errors are quiet: a near-white box whose icon and border carry the red (ui.css).
export const Alert = forwardRef(function Alert({
  className, colorStyle = 'informative', compact, description, title, children, ...rest
}, ref) {
  return (
    <MantineAlert
      ref={ref}
      className={cx('bl-alert', className)}
      classNames={{ icon: 'bl-alert-icon', message: 'bl-alert-message', title: 'bl-alert-title' }}
      data-color={colorStyle}
      icon={colorStyle === 'error' ? <CircleAlert aria-hidden="true" /> : undefined}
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
