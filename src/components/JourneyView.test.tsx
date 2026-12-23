import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../services/backendApi';
import { Journey, MasterProfile } from '../types/eddie';
import { JourneyView } from './JourneyView';
import { CheckInPrompt } from './CheckInPrompt';

vi.mock('../services/backendApi', () => ({
  loadJourney: vi.fn(),
  saveJourneyNote: vi.fn(),
  deleteJourneyNote: vi.fn(),
  refreshJourneyGithub: vi.fn(),
  setCheckInFrequency: vi.fn(),
  suggestNextSteps: vi.fn(),
  loadCheckIn: vi.fn(),
  answerCheckIn: vi.fn(),
}));

const profile = {
  fullName: 'Ada Example',
  headline: 'Developer',
  location: 'Abuja',
  email: 'ada@example.com',
  avatarUrl: '',
  basics: {
    bio: '',
    education: [],
    workExperience: [
      { id: 'w1', role: 'Developer', company: 'Acme', startDate: '2019', endDate: '2023', highlights: [] },
    ],
    skills: [],
  },
  onlinePresence: { github: 'https://github.com/ada', portfolio: '', otherLinks: [], projects: [] },
  direction: { learning: 'TypeScript', aspirations: 'A frontend role' },
  personal: { stories: [], writingVoice: '' },
} as unknown as MasterProfile;

const journey: Journey = {
  notes: [],
  records: [{ at: 1_766_300_000, kind: 'search', text: 'Searched for jobs (2 JSearch requests)' }],
  github: null,
  roadmap: null,
  checkIn: { frequency: 'off', due: false, nextAt: null },
};

const renderView = () =>
  render(<JourneyView authToken="token" profile={profile} onGoToProfile={vi.fn()} />);

describe('digital journey', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.loadCheckIn).mockResolvedValue({ frequency: 'off', due: false, nextAt: null });
  });

  it('shows the three parts from the profile and Eddie’s records', async () => {
    vi.mocked(api.loadJourney).mockResolvedValue(journey);
    renderView();
    const been = await screen.findByRole('region', { name: "Where you've been" });
    expect(within(been).getByText('Developer')).toBeInTheDocument();
    const done = screen.getByRole('region', { name: "What you've done about it" });
    expect(within(done).getByText('Searched for jobs (2 JSearch requests)')).toBeInTheDocument();
    const headed = screen.getByRole('region', { name: "Where you're headed" });
    expect(within(headed).getByText('A frontend role')).toBeInTheDocument();
    expect(api.refreshJourneyGithub).not.toHaveBeenCalled();
    expect(api.suggestNextSteps).not.toHaveBeenCalled();
  });

  it('adds a note only on Save, with the text required', async () => {
    vi.mocked(api.loadJourney).mockResolvedValue(journey);
    vi.mocked(api.saveJourneyNote).mockResolvedValue({
      notes: [{ id: 1, date: '2026-12-20', text: 'Finished the course', tag: 'learning', fromCheckIn: false, createdAt: 1 }],
    });
    const user = userEvent.setup();
    renderView();
    const done = await screen.findByRole('region', { name: "What you've done about it" });

    await user.click(within(done).getByRole('button', { name: /add a note/i }));
    await user.click(within(done).getByRole('button', { name: 'Save note' }));
    expect(within(done).getByRole('alert')).toHaveTextContent(/write a few words/i);
    expect(api.saveJourneyNote).not.toHaveBeenCalled();

    await user.type(within(done).getByLabelText('What did you do?'), 'Finished the course');
    await user.type(within(done).getByLabelText(/tag/i), 'learning');
    await user.click(within(done).getByRole('button', { name: 'Save note' }));
    expect(api.saveJourneyNote).toHaveBeenCalledWith(
      'token',
      expect.objectContaining({ text: 'Finished the course', tag: 'learning' }),
      undefined
    );
    expect(await within(done).findByText('Finished the course')).toBeInTheDocument();
    expect(within(done).queryByLabelText('What did you do?')).not.toBeInTheDocument();
  });

  it('suggests next steps only on tap and shows what each builds on', async () => {
    vi.mocked(api.loadJourney).mockResolvedValue(journey);
    vi.mocked(api.suggestNextSteps).mockResolvedValue({
      summary: 'Your trail fits.',
      steps: [{ title: 'Ship the tracker', why: 'It shows React.', basedOn: 'Project: Tracker' }],
      notes: [],
      generatedAt: 1_766_300_000,
    });
    renderView();
    const headed = await screen.findByRole('region', { name: "Where you're headed" });
    await userEvent.setup().click(within(headed).getByRole('button', { name: 'Suggest next steps' }));
    expect(api.suggestNextSteps).toHaveBeenCalledWith('token', false);
    expect(await within(headed).findByText('Builds on: Project: Tracker')).toBeInTheDocument();
  });
});

describe('check-in prompt', () => {
  beforeEach(() => vi.resetAllMocks());

  it('stays hidden when no check-in is due', async () => {
    vi.mocked(api.loadCheckIn).mockResolvedValue({ frequency: 'day', due: false, nextAt: 1 });
    render(<CheckInPrompt authToken="token" />);
    await vi.waitFor(() => expect(api.loadCheckIn).toHaveBeenCalled());
    expect(screen.queryByRole('region', { name: 'Check-in' })).not.toBeInTheDocument();
  });

  it('saves a quick note or lets it be snoozed', async () => {
    vi.mocked(api.loadCheckIn).mockResolvedValue({ frequency: 'week', due: true, nextAt: 1 });
    vi.mocked(api.answerCheckIn).mockResolvedValue({ frequency: 'week', due: false, nextAt: 2 });
    const onAnswered = vi.fn();
    const user = userEvent.setup();
    const { unmount } = render(<CheckInPrompt authToken="token" onAnswered={onAnswered} />);

    const prompt = await screen.findByRole('region', { name: 'Check-in' });
    expect(within(prompt).getByText(/how did this week go/i)).toBeInTheDocument();
    await user.click(within(prompt).getByRole('button', { name: 'Save note' }));
    expect(within(prompt).getByRole('alert')).toHaveTextContent(/or tap skip/i);
    await user.type(within(prompt).getByLabelText(/work on or learn/i), 'Wrote a README');
    await user.click(within(prompt).getByRole('button', { name: 'Save note' }));
    expect(api.answerCheckIn).toHaveBeenCalledWith('token', 'note', 'Wrote a README');
    expect(onAnswered).toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Check-in' })).not.toBeInTheDocument();
    unmount();

    render(<CheckInPrompt authToken="token" />);
    await user.click(await screen.findByRole('button', { name: 'Later' }));
    expect(api.answerCheckIn).toHaveBeenCalledWith('token', 'snooze', '');
  });
});
