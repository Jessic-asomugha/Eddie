import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fitLevelFor } from '../services/fitLevel';
import { JobApplication } from '../types/eddie';
import { ApplicationsView } from './ApplicationsView';

const app: JobApplication = {
  id: 'job-1',
  roleTitle: 'Web Developer',
  company: 'Co',
  location: 'Lagos',
  source: 'Indeed',
  compensation: '',
  foundAt: 'Today',
  status: 'ready_for_review',
  fitLevel: 'Worth a look',
  fitReason: 'React matches; no Vue experience yet.',
  fitScore: 46,
  jobSummary: '',
  reviewNotes: [],
  emphasizedFromProfile: [],
  tailoredCv: { summary: '', skillsOrder: [], sections: [] },
  coverLetter: '',
};

function renderView(onRescore = vi.fn(), isRescoring = false) {
  render(
    <ApplicationsView
      applications={[app]}
      selectedId="job-1"
      onSelectId={vi.fn()}
      onUpdateApplication={vi.fn()}
      onGeneratePack={vi.fn()}
      onSavePack={vi.fn()}
      onDownloadPdf={vi.fn()}
      generatingJobId={null}
      isSavingPack={false}
      packError=""
      packNotice=""
      onRescore={onRescore}
      isRescoring={isRescoring}
    />
  );
  return onRescore;
}

describe('applications list', () => {
  it('shows the score next to the reason on each card', () => {
    renderView();
    const card = screen.getByRole('button', { name: /web developer/i });
    expect(card).toHaveTextContent('46');
    expect(card).toHaveTextContent('React matches; no Vue experience yet.');
    expect(card).toHaveTextContent('Worth a look');
  });

  it('offers a Re-score button', async () => {
    const onRescore = renderView();
    await userEvent.setup().click(screen.getByRole('button', { name: /re-score/i }));
    expect(onRescore).toHaveBeenCalledTimes(1);
  });

  it('disables Re-score while scoring runs', () => {
    renderView(vi.fn(), true);
    expect(screen.getByRole('button', { name: /re-score/i })).toBeDisabled();
  });
});

describe('fit levels follow the scoring scale', () => {
  it.each([
    [{ passes: true, fitScore: 90 }, 'Strong fit'],
    [{ passes: true, fitScore: 75 }, 'Strong fit'],
    [{ passes: true, fitScore: 60 }, 'Good fit'],
    [{ passes: true, fitScore: 40 }, 'Worth a look'],
    [{ passes: false, fitScore: 20 }, 'Your pick'],
  ] as const)('%o is %s', (job, level) => {
    expect(fitLevelFor(job)).toBe(level);
  });
});
