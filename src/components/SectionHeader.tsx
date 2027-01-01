'use client';

import React from 'react';
import CloseButton from './CloseButton';

/**
 * The one header for every app section (Plan, Pack lists, Restock, checklists, Add gear):
 * title, optional subtitle, close button top right.
 */
export default function SectionHeader({
  title,
  subtitle,
  onClose,
  closeLabel = 'Back to my gear',
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  onClose: () => void;
  closeLabel?: string;
  /** Optional extra controls under the title row. */
  children?: React.ReactNode;
}) {
  return (
    <div className="px-2 pt-3 pb-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="t-h1">{title}</h1>
          {subtitle && <p className="mt-2">{subtitle}</p>}
        </div>
        <CloseButton onClick={onClose} label={closeLabel} />
      </div>
      {children}
    </div>
  );
}
