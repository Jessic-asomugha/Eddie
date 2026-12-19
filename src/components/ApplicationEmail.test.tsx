import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_WORK_PREFERENCES } from '../data/defaults';
import { JobApplication } from '../types/eddie';
import { ApplicationEmail } from './ApplicationEmail';
import { WorkPreferencesView } from './WorkPreferencesView';

const app = {
  id: 'job-1',
  emailTo: 'jobs@example.com',
  emailSubject: 'Web Developer & AI',
  emailBody: 'Hello,\n\nAda',
} as JobApplication;

describe('application email', () => {
  it('opens a filled-in draft in the email app', () => {
    render(<ApplicationEmail app={app} isEditing={false} onChange={vi.fn()} />);
    const href = screen.getByRole('link', { name: /open in email app/i }).getAttribute('href')!;
    expect(href).toContain('mailto:jobs%40example.com');
    expect(href).toContain('subject=Web%20Developer%20%26%20AI');
    expect(href).toContain('body=Hello%2C%0D%0A%0D%0AAda');
  });

  it('can be edited', () => {
    render(<ApplicationEmail app={app} isEditing onChange={vi.fn()} />);
    expect(screen.getByLabelText('Subject')).toHaveValue('Web Developer & AI');
  });
});

describe('automatic sending', () => {
  it('is shown greyed out and cannot be picked', () => {
    render(
      <WorkPreferencesView
        preferences={EMPTY_WORK_PREFERENCES}
        onChangePreferences={vi.fn()}
        isSearching={false}
        onRunEddieSearch={vi.fn()}
        searchResults={[]}
      />
    );
    expect(screen.getByText(/eddie sends applications himself/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /eddie sends applications himself/i })
    ).toBeNull();
  });
});
