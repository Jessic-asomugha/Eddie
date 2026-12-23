import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../services/backendApi';
import { PortfolioAnswers, PortfolioBrief, ProjectItem } from '../types/eddie';
import { PortfolioView } from './PortfolioView';

vi.mock('../services/backendApi', () => ({
  loadPortfolio: vi.fn(),
  savePortfolioAnswers: vi.fn(),
  generatePortfolioContext: vi.fn(),
}));

const projects = ['One', 'Two', 'Three', 'Four'].map(
  (name) => ({ id: name.toLowerCase(), name }) as ProjectItem
);
const answers: PortfolioAnswers = {
  audience: 'both',
  vibe: 'Calm',
  projectIds: ['one'],
  colors: '',
  fonts: '',
  referenceSites: '',
  leaveOut: '',
};
const empty: PortfolioBrief = { answers: null, content: '', notes: [], generatedAt: null };
const written: PortfolioBrief = {
  answers,
  content: '# Brief\n\n## Skills\n\n- React\n- [EMAIL]\n',
  notes: ['Check the text.'],
  generatedAt: 1,
};

const renderView = () => render(<PortfolioView authToken="token" projects={projects} />);

describe('portfolio screen', () => {
  beforeEach(() => vi.resetAllMocks());

  it('needs a vibe and allows three projects', async () => {
    vi.mocked(api.loadPortfolio).mockResolvedValue(empty);
    vi.mocked(api.savePortfolioAnswers).mockResolvedValue({ ...empty, answers });
    const user = userEvent.setup();
    renderView();

    await user.click(await screen.findByRole('button', { name: 'Save answers' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/vibe/i);
    expect(api.savePortfolioAnswers).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /write my context/i })).toBeDisabled();

    for (const name of ['One', 'Two', 'Three']) await user.click(screen.getByLabelText(name));
    expect(screen.getByLabelText('Four')).toBeDisabled();

    await user.type(screen.getByLabelText('The vibe you want'), 'Calm');
    await user.click(screen.getByRole('button', { name: 'Save answers' }));
    expect(api.savePortfolioAnswers).toHaveBeenCalledWith(
      'token',
      expect.objectContaining({ vibe: 'Calm', projectIds: ['one', 'two', 'three'] })
    );
    expect(await screen.findByRole('button', { name: /edit answers/i })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('writes the file on tap and shows it as readable text', async () => {
    vi.mocked(api.loadPortfolio).mockResolvedValue({ ...empty, answers });
    vi.mocked(api.generatePortfolioContext).mockResolvedValue(written);
    renderView();

    const button = await screen.findByRole('button', { name: /write my context/i });
    expect(api.generatePortfolioContext).not.toHaveBeenCalled();
    await userEvent.setup().click(button);
    expect(api.generatePortfolioContext).toHaveBeenCalledWith('token', false);
    expect(await screen.findByRole('heading', { name: 'Skills' })).toBeInTheDocument();
    expect(screen.getByText('[EMAIL]')).toBeInTheDocument();
    expect(screen.getByText('Check the text.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download' })).toBeInTheDocument();
  });

  it('copies the file and asks before regenerating', async () => {
    vi.mocked(api.loadPortfolio).mockResolvedValue(written);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    renderView();

    await user.click(await screen.findByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(written.content);

    await user.click(screen.getByRole('button', { name: 'Regenerate' }));
    expect(confirm).toHaveBeenCalled();
    expect(api.generatePortfolioContext).not.toHaveBeenCalled();
  });

  it('keeps the saved file on screen when regenerating fails', async () => {
    vi.mocked(api.loadPortfolio).mockResolvedValue(written);
    vi.mocked(api.generatePortfolioContext).mockRejectedValue(new Error('Gemini is busy.'));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderView();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Regenerate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Gemini is busy.');
    expect(screen.getByRole('heading', { name: 'Skills' })).toBeInTheDocument();
  });
});
