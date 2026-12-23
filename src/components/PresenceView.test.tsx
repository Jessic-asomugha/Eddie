import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../services/backendApi';
import { PresenceSource } from '../types/eddie';
import { PresenceView } from './PresenceView';

vi.mock('../services/backendApi', () => ({
  loadPresence: vi.fn(),
  checkPresence: vi.fn(),
  fixPresenceIssue: vi.fn(),
}));

const review = {
  summary: 'Your GitHub mostly matches.',
  matches: ['React repos'],
  gaps: ['No profile README'],
  issues: [],
  fixes: ['Add a profile README', 'Describe eddie'],
  facts: ['12 public repositories, 2 of them forks'],
  notes: [],
};
const github: PresenceSource = {
  key: 'github:ada', kind: 'github', label: 'GitHub', target: 'https://github.com/ada',
  pastedText: '', inProfile: true, review: null, checkedAt: null,
};
const linkedin: PresenceSource = {
  key: 'paste:linkedin', kind: 'paste', label: 'LinkedIn',
  target: 'https://linkedin.com/in/ada', pastedText: '', inProfile: true, review: null, checkedAt: null,
};

const renderView = () => render(<PresenceView authToken="token" onGoToProfile={vi.fn()} />);

describe('presence check screen', () => {
  beforeEach(() => vi.resetAllMocks());

  it('checks nothing until a tap, then shows the review as text', async () => {
    vi.mocked(api.loadPresence).mockResolvedValue({ sources: [github, linkedin] });
    vi.mocked(api.checkPresence).mockResolvedValue({ ...github, review, checkedAt: 1 });
    renderView();

    const card = await screen.findByRole('article', { name: 'GitHub' });
    expect(api.checkPresence).not.toHaveBeenCalled();
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Check' }));
    expect(api.checkPresence).toHaveBeenCalledWith('token', {
      key: 'github:ada', label: undefined, text: undefined,
    });
    expect(await within(card).findByText('Your GitHub mostly matches.')).toBeInTheDocument();
    const fixes = within(card).getByText('Add a profile README').closest('ol')!;
    expect(fixes.querySelectorAll('li')).toHaveLength(2);
    expect(within(card).getByText('What Eddie looked at')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Check again' })).toBeInTheDocument();
  });

  it('needs pasted text before checking a closed site', async () => {
    vi.mocked(api.loadPresence).mockResolvedValue({ sources: [linkedin] });
    vi.mocked(api.checkPresence).mockResolvedValue({
      ...linkedin, pastedText: 'I build calm web apps for shops', review, checkedAt: 1,
    });
    const user = userEvent.setup();
    renderView();

    const card = await screen.findByRole('article', { name: 'LinkedIn' });
    await user.click(within(card).getByRole('button', { name: 'Check this text' }));
    expect(within(card).getByRole('alert')).toHaveTextContent(/paste a little more/i);
    expect(api.checkPresence).not.toHaveBeenCalled();

    await user.type(within(card).getByLabelText(/linkedin bio/i), 'I build calm web apps for shops');
    await user.click(within(card).getByRole('button', { name: 'Check this text' }));
    expect(api.checkPresence).toHaveBeenCalledWith('token', {
      key: 'paste:linkedin', label: undefined, text: 'I build calm web apps for shops',
    });
  });

  it('keeps the last review when a check fails', async () => {
    vi.mocked(api.loadPresence).mockResolvedValue({
      sources: [{ ...github, review, checkedAt: 1 }],
    });
    vi.mocked(api.checkPresence).mockRejectedValue(new Error('GitHub’s hourly limit is used up.'));
    renderView();

    const card = await screen.findByRole('article', { name: 'GitHub' });
    await userEvent.setup().click(within(card).getByRole('button', { name: 'Check again' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('hourly limit');
    expect(within(card).getByText('Your GitHub mostly matches.')).toBeInTheDocument();
  });

  it('adds another pasted profile under its own label', async () => {
    vi.mocked(api.loadPresence).mockResolvedValue({ sources: [] });
    vi.mocked(api.checkPresence).mockResolvedValue({
      ...linkedin, key: 'paste:instagram', label: 'Instagram', target: '',
      pastedText: 'one two three four five', review, checkedAt: 1,
    });
    const user = userEvent.setup();
    renderView();

    const card = await screen.findByRole('article', { name: 'Another profile' });
    await user.type(within(card).getByLabelText(/where is it from/i), 'Instagram');
    await user.type(within(card).getByLabelText(/bio and a few/i), 'one two three four five');
    await user.click(within(card).getByRole('button', { name: 'Check this text' }));
    expect(api.checkPresence).toHaveBeenCalledWith('token', {
      key: 'paste:new', label: 'Instagram', text: 'one two three four five',
    });
    expect(await screen.findByRole('article', { name: 'Instagram' })).toBeInTheDocument();
  });

  it('writes a fix only when Fix is tapped and shows quick fixes straight away', async () => {
    const issues = [
      { problem: 'No bio on your profile.', quickFix: '', canDraft: true, draftKind: 'bio', draftTarget: '', draft: null },
      { problem: 'eddie has no topics.', quickFix: 'Add topics: fastapi, react', canDraft: false, draftKind: '', draftTarget: 'eddie', draft: null },
    ];
    const checked = { ...github, review: { ...review, issues }, checkedAt: 1 };
    vi.mocked(api.loadPresence).mockResolvedValue({ sources: [checked] });
    vi.mocked(api.fixPresenceIssue).mockResolvedValue({
      ...checked,
      review: {
        ...review,
        issues: [
          { ...issues[0], draft: { suggestion: 'I build calm React tools.', extras: ['react'], tip: 'Paste it under Edit profile.', notes: [], generatedAt: 1 } },
          issues[1],
        ],
      },
    });
    renderView();

    const card = await screen.findByRole('article', { name: 'GitHub' });
    expect(within(card).getByText('Add topics: fastapi, react')).toBeInTheDocument();
    expect(within(card).getAllByRole('button', { name: /^Fix:/ })).toHaveLength(1);
    expect(api.fixPresenceIssue).not.toHaveBeenCalled();

    await userEvent.setup().click(within(card).getByRole('button', { name: 'Fix: No bio on your profile.' }));
    expect(api.fixPresenceIssue).toHaveBeenCalledWith('token', 'github:ada', 0, false);
    expect(await within(card).findByText('I build calm React tools.')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: /^Fix:/ })).not.toBeInTheDocument();
  });
});
