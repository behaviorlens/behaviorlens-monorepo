import React, { useEffect, useRef } from 'react';

import {
  bool, elementType, func, node, object, string
} from 'prop-types';

import { Button } from './Button';
import {
  Dialog, DialogActions, DialogBody, DialogContent, DialogDescription, DialogFooter,
  DialogIcon, DialogTitle
} from './Overlay';
import { EMPTY_OBJECT, NOOP } from '../lib/propDefaults';

// A confirm/cancel dialog built from the Overlay parts; generic, no dashboard knowledge.
// Keep it rendered and switch isOpen: the dialog slides in and out only when it is already
// there as it opens. While it slides out it keeps showing what it last asked, because the
// page has often cleared that by then ("Remove undefined?").
const ConfirmationDialog = props => {
  const { isOpen = false } = props;
  const lastOpenProps = useRef(props);
  useEffect(() => {
    if (isOpen) lastOpenProps.current = props;
  });
  const {
    cancelButtonProps = EMPTY_OBJECT,
    cancelText = 'Cancel',
    confirmButtonProps = EMPTY_OBJECT,
    confirmLoadingText = '',
    confirmText = 'Confirm',
    content = null,
    description = null,
    footer = null,
    icon = null,
    iconColorStyle = 'informative',
    isConfirming = false,
    isOpen: _isOpen,
    onCancel = NOOP,
    onConfirm = NOOP,
    title,
    ...dialogProps
  } = isOpen ? props : lastOpenProps.current;

  const handleCancel = () => {
    if (isConfirming || !isOpen) {
      return;
    }

    onCancel();
  };

  const ariaLabel = dialogProps.ariaLabel || (typeof title === 'string' ? title : 'Confirmation dialog');

  return (
    <Dialog
      {...dialogProps}
      open={isOpen}
      ariaLabel={ariaLabel}
      onClose={handleCancel}
    >
      <DialogBody>
        {icon && (
          <DialogIcon
            colorStyle={iconColorStyle}
            icon={icon}
          />
        )}
        <DialogTitle>
          {title}
        </DialogTitle>
        {description && (
          <DialogDescription>
            {description}
          </DialogDescription>
        )}
        {content && (
          <DialogContent className='text-center'>
            {content}
          </DialogContent>
        )}
      </DialogBody>
      <DialogActions>
        <Button
          colorStyle='secondary'
          variant='outline'
          {...cancelButtonProps}
          disabled={isConfirming || cancelButtonProps.disabled}
          onClick={handleCancel}
        >
          {cancelText}
        </Button>
        <Button
          colorStyle='primary'
          variant='filled'
          {...confirmButtonProps}
          loader={isConfirming}
          loaderText={confirmLoadingText}
          onClick={isOpen ? onConfirm : undefined}
        >
          {confirmText}
        </Button>
      </DialogActions>
      {footer && (
        <DialogFooter className='text-center'>
          {footer}
        </DialogFooter>
      )}
    </Dialog>
  );
};

ConfirmationDialog.propTypes = {
  cancelButtonProps: object,
  cancelText: node,
  confirmButtonProps: object,
  confirmLoadingText: string,
  confirmText: node,
  content: node,
  description: node,
  footer: node,
  icon: elementType,
  iconColorStyle: string,
  isConfirming: bool,
  isOpen: bool,
  onCancel: func,
  onConfirm: func,
  title: node.isRequired
};

export default ConfirmationDialog;
