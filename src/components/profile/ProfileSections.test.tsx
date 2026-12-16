import React, { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ExperienceItem,
  OtherLink,
  ProjectItem,
} from '../../types/eddie';
import {
  ExperienceSection,
  LinksSection,
  ProjectsSection,
  SkillsPicker,
  formatPeriod,
} from './ProfileSections';

function Harness<T>({
  initial,
  onSave,
  Section,
}: {
  initial: T[];
  onSave?: (items: T[]) => void;
  Section: React.ComponentType<{ items: T[]; onChange: (items: T[]) => void }>;
}) {
  const [items, setItems] = useState(initial);
  return (
    <Section
      items={items}
      onChange={(next) => {
        setItems(next);
        onSave?.(next);
      }}
    />
  );
}

const savedRole: ExperienceItem = {
  id: 'exp-1',
  role: 'Founder',
  company: 'Build With Jess',
  startDate: 'Jan 2022',
  endDate: 'Present',
  highlights: ['Taught 40 students React.', 'Shipped 6 client sites.'],
};

describe('work experience', () => {
  it('shows labelled fields and adds nothing until Save', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness initial={[]} onSave={onSave} Section={ExperienceSection} />);

    await user.click(screen.getByRole('button', { name: /add role/i }));
    for (const label of ['Job title', 'Company', 'From', 'To', 'Highlights (one per line)']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(onSave).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByLabelText('Job title')).not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('refuses to save a blank or incomplete entry and says what is missing', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness initial={[]} onSave={onSave} Section={ExperienceSection} />);

    await user.click(screen.getByRole('button', { name: /add role/i }));
    await user.click(screen.getByRole('button', { name: /save role/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please fill in: Job title, Company.');

    await user.type(screen.getByLabelText('Job title'), '   ');
    await user.type(screen.getByLabelText('Company'), 'Acme');
    await user.click(screen.getByRole('button', { name: /save role/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please fill in: Job title.');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('saves a complete entry and shows it as formatted text', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness initial={[]} onSave={onSave} Section={ExperienceSection} />);

    await user.click(screen.getByRole('button', { name: /add role/i }));
    await user.type(screen.getByLabelText('Job title'), 'Frontend Developer');
    await user.type(screen.getByLabelText('Company'), 'Acme');
    await user.type(screen.getByLabelText('From'), 'Mar 2021');
    await user.type(screen.getByLabelText('To'), 'Present');
    await user.type(
      screen.getByLabelText('Highlights (one per line)'),
      'Built checkout{enter}{enter}  Led the redesign  '
    );
    await user.click(screen.getByRole('button', { name: /save role/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    const [saved] = onSave.mock.calls[0][0] as ExperienceItem[];
    expect(saved).toMatchObject({
      role: 'Frontend Developer',
      company: 'Acme',
      startDate: 'Mar 2021',
      endDate: 'Present',
      highlights: ['Built checkout', 'Led the redesign'],
    });
    expect(saved.id).toMatch(/^exp-/);
    expect(screen.queryByLabelText('Job title')).not.toBeInTheDocument();
    expect(screen.getByText('Frontend Developer')).toBeInTheDocument();
    expect(screen.getByText('Acme · Mar 2021 – Present')).toBeInTheDocument();
    expect(screen.getByText('Led the redesign')).toBeInTheDocument();
  });

  it('edits and removes a saved entry', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness initial={[savedRole]} onSave={onSave} Section={ExperienceSection} />);

    expect(screen.getByText('Build With Jess · Jan 2022 – Present')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    const title = screen.getByLabelText('Job title');
    expect(title).toHaveValue('Founder');
    await user.clear(title);
    await user.type(title, 'Founder and Lead Developer');
    await user.click(screen.getByRole('button', { name: /save role/i }));
    expect(onSave.mock.calls.at(-1)?.[0]).toEqual([
      { ...savedRole, role: 'Founder and Lead Developer' },
    ]);
    expect(screen.getByText('Founder and Lead Developer')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /remove/i }));
    expect(onSave.mock.calls.at(-1)?.[0]).toEqual([]);
    expect(screen.getByText('Nothing here yet.')).toBeInTheDocument();
  });

  it('flags an empty entry left over from the old Add button', () => {
    render(
      <Harness
        initial={[{ ...savedRole, id: 'old', role: '', company: '', highlights: [] }]}
        Section={ExperienceSection}
      />
    );
    expect(screen.getByText(/empty role/i)).toBeInTheDocument();
  });
});

describe('projects and links', () => {
  it('shows a saved project with a clickable link and its dates', () => {
    const project: ProjectItem = {
      id: 'p1',
      name: 'Eddie',
      summary: 'A job search agent.',
      url: 'eddie.example.com',
      stack: 'React, FastAPI',
      startDate: '2026',
      endDate: '',
    };
    render(<Harness initial={[project]} Section={ProjectsSection} />);
    expect(screen.getByText('React, FastAPI · 2026')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /eddie\.example\.com/ });
    expect(link).toHaveAttribute('href', 'https://eddie.example.com');
  });

  it('requires both label and a real-looking URL for links', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<Harness<OtherLink> initial={[]} onSave={onSave} Section={LinksSection} />);
    await user.click(screen.getByRole('button', { name: /add link/i }));
    await user.type(screen.getByLabelText('Label'), 'LinkedIn');
    await user.type(screen.getByLabelText('URL'), 'not a url');
    await user.click(screen.getByRole('button', { name: /save link/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('does not look like a web address');
    expect(onSave).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('URL'));
    await user.type(screen.getByLabelText('URL'), 'https://linkedin.com/in/jess');
    await user.click(screen.getByRole('button', { name: /save link/i }));
    expect(onSave).toHaveBeenCalledWith([
      expect.objectContaining({ label: 'LinkedIn', url: 'https://linkedin.com/in/jess' }),
    ]);
  });
});

describe('skills picker', () => {
  it('adds suggested and custom skills as removable tags without duplicates', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    function SkillsHarness() {
      const [skills, setSkills] = useState<string[]>(['React']);
      return (
        <SkillsPicker
          skills={skills}
          onChange={(next) => {
            setSkills(next);
            onChange(next);
          }}
        />
      );
    }
    render(<SkillsHarness />);
    const input = screen.getByLabelText('Add a skill');

    await user.type(input, 'machine learning{enter}');
    expect(onChange).toHaveBeenLastCalledWith(['React', 'Machine Learning']);

    await user.type(input, 'Elm{enter}');
    expect(onChange).toHaveBeenLastCalledWith(['React', 'Machine Learning', 'Elm']);

    await user.type(input, 'react{enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('already in your skills');
    expect(onChange).toHaveBeenCalledTimes(2);

    const list = screen.getByRole('list', { name: 'Your skills' });
    await user.click(within(list).getByRole('button', { name: 'Remove Elm' }));
    expect(onChange).toHaveBeenLastCalledWith(['React', 'Machine Learning']);
  });
});

describe('formatPeriod', () => {
  it('joins the dates it has', () => {
    expect(formatPeriod('2019', '2023')).toBe('2019 – 2023');
    expect(formatPeriod('2019', '')).toBe('2019');
    expect(formatPeriod('', 'Present')).toBe('Present');
    expect(formatPeriod('', '')).toBe('');
  });
});
