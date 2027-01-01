'use client';

import React from 'react';
import { X } from 'lucide-react';

/** The one close control for every sheet and pop-up: an ✕ in a rounded square. */
const CloseButton = React.forwardRef<HTMLButtonElement, {
  onClick: () => void;
  label?: string;
  className?: string;
}>(function CloseButton({ onClick, label = 'Close', className = '' }, ref) {
  return (
    <button ref={ref} type="button" onClick={onClick} aria-label={label} title={label} className={`t-close ${className}`}>
      <X />
    </button>
  );
});

export default CloseButton;
