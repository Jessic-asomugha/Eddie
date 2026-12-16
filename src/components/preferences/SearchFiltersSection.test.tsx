import React, { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SEARCH_FILTERS } from '../../data/defaults';
import { SearchFilters } from '../../types/eddie';
import { SearchFiltersSection } from './SearchFiltersSection';

function Harness({ onChange }: { onChange: (filters: SearchFilters) => void }) {
  const [filters, setFilters] = useState(DEFAULT_SEARCH_FILTERS);
  return (
    <SearchFiltersSection
      filters={filters}
      onChange={(next) => {
        setFilters(next);
        onChange(next);
      }}
    />
  );
}

describe('search filters', () => {
  it('saves every filter in the shape the backend expects', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Remote only' }));
    await user.click(screen.getByLabelText('Full-time'));
    await user.click(screen.getByLabelText('Contract'));
    await user.selectOptions(screen.getByLabelText('Date posted'), 'week');
    await user.selectOptions(screen.getByLabelText('Country'), 'gb');
    await user.type(screen.getByLabelText('Distance from your location (km)'), '40');
    await user.click(screen.getByLabelText('No degree needed'));
    await user.type(screen.getByLabelText('Sites to leave out'), 'BeBee{enter}');
    await user.type(screen.getByLabelText('Sites to leave out'), 'bebee{enter}');

    expect(onChange).toHaveBeenLastCalledWith({
      workMode: 'remote',
      employmentTypes: ['FULLTIME', 'CONTRACTOR'],
      datePosted: 'week',
      country: 'gb',
      radiusKm: 40,
      excludedPublishers: ['BeBee'],
      experience: ['no_degree'],
    });
  });

  it('explains how on-site works and lets a site be put back', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'On-site only' }));
    expect(screen.getByText(/removes remote listings/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Sites to leave out'), 'Jooble{enter}');
    const list = screen.getByRole('list', { name: 'Excluded sites' });
    await user.click(within(list).getByRole('button', { name: 'Stop excluding Jooble' }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ workMode: 'onsite', excludedPublishers: [] })
    );

    await user.clear(screen.getByLabelText('Distance from your location (km)'));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ radiusKm: null }));
  });
});
