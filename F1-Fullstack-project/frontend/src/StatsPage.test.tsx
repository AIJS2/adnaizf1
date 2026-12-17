// Regression test for StatsPage V2: asymmetric podium hero, unclipped 10-column table,
// on-demand Title Duel drawer, search filtering, and Points Progression (ChampionshipWorm) tab.
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import StatsPage from './pages/StatsPage';

const DRIVERS = [
  { id: 'kimi_antonelli', name: 'Kimi Antonelli', team: 'Mercedes', team_id: 'mercedes', position: 1, points: 340, wins: 8, podiums: 14, dnfs: 0, dnss: 0, abbreviation: 'ANT', driver_number: 12, points_last_race: 20 },
  { id: 'george_russell', name: 'George Russell', team: 'Mercedes', team_id: 'mercedes', position: 2, points: 238, wins: 3, podiums: 8, dnfs: 3, dnss: 0, abbreviation: 'RUS', driver_number: 63, points_last_race: 2 },
  { id: 'lewis_hamilton', name: 'Lewis Hamilton', team: 'Ferrari', team_id: 'ferrari', position: 3, points: 229, wins: 1, podiums: 6, dnfs: 1, dnss: 0, abbreviation: 'HAM', driver_number: 44, points_last_race: 15 },
];

const TEAMS = [
  { id: 'mercedes', name: 'Mercedes', position: 1, points: 578, wins: 11, podiums: 22, dnfs: 3, dnss: 0, points_last_race: 22 },
  { id: 'ferrari', name: 'Ferrari', position: 2, points: 444, wins: 2, podiums: 15, dnfs: 4, dnss: 0, points_last_race: 39 },
  { id: 'mclaren', name: 'McLaren', position: 3, points: 339, wins: 2, podiums: 9, dnfs: 4, dnss: 1, points_last_race: 23 },
];

/** The SQLite route: final classification only, no session_results. */
const SQLITE_STANDINGS = { year: 2026, source: 'sqlite_database', drivers: DRIVERS, teams: TEAMS };

/** The championship route: same standings plus per-round session results. */
const CHAMPIONSHIP = {
  year: 2026,
  drivers: DRIVERS,
  teams: TEAMS,
  session_results: [
    { RoundNumber: 1, FullName: 'Kimi Antonelli', Abbreviation: 'ANT', TeamName: 'Mercedes', SessionType: 'R', Position: 2, Points: 18, Status: 'Finished', ClassifiedPosition: '2', EventName: 'Australian Grand Prix', Location: 'Melbourne' },
    { RoundNumber: 1, FullName: 'George Russell', Abbreviation: 'RUS', TeamName: 'Mercedes', SessionType: 'R', Position: 1, Points: 25, Status: 'Finished', ClassifiedPosition: '1', EventName: 'Australian Grand Prix', Location: 'Melbourne' },
    { RoundNumber: 2, FullName: 'Kimi Antonelli', Abbreviation: 'ANT', TeamName: 'Mercedes', SessionType: 'R', Position: 1, Points: 25, Status: 'Finished', ClassifiedPosition: '1', EventName: 'Chinese Grand Prix', Location: 'Shanghai' },
    { RoundNumber: 2, FullName: 'George Russell', Abbreviation: 'RUS', TeamName: 'Mercedes', SessionType: 'R', Position: 3, Points: 15, Status: 'Finished', ClassifiedPosition: '3', EventName: 'Chinese Grand Prix', Location: 'Shanghai' },
  ],
};

function renderStatsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/stats']}>
        <StatsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('StatsPage V2', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/api/standings')) {
        return { ok: true, json: async () => SQLITE_STANDINGS };
      }
      if (url.includes('/api/championship')) {
        return { ok: true, json: async () => CHAMPIONSHIP };
      }
      return { ok: false };
    }));
  });

  it('renders the championship worm from the championship session_results', async () => {
    renderStatsPage();

    await waitFor(() => {
      expect(screen.getAllByText('Kimi Antonelli').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole('button', { name: /points progression/i }));

    await waitFor(() => {
      expect(screen.getByText('Championship Progression')).toBeInTheDocument();
    });
    expect(screen.queryByText('No progression data available.')).not.toBeInTheDocument();

    const wormViewGroup = screen.getByRole('group', { name: /championship progression view/i });
    expect(within(wormViewGroup).getByRole('button', { name: /drivers \(top 10\)/i })).toBeInTheDocument();
    expect(within(wormViewGroup).getByRole('button', { name: /constructors/i })).toBeInTheDocument();
  });

  it('renders asymmetric podium hero without duplicated KPI clutter, keeps all 10 table columns visible, and switches tabs', async () => {
    renderStatsPage();

    await waitFor(() => {
      expect(screen.getByTestId('summary-leader')).toHaveTextContent('Kimi Antonelli');
    });

    // P1 Podium Hero carries leader name, points, and margin without redundant KPI row or duplicate sidebar links
    expect(screen.getByTestId('summary-top-points')).toHaveTextContent('340PTS');
    expect(screen.getAllByText(/\+102 PTS/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Season Race Wins/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Season Podiums/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /drivers grid/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /teams & cars/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /h2h compare/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\+0 GAP/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mathematical Proof/i)).not.toBeInTheDocument();
    expect(screen.getAllByAltText('Kimi Antonelli portrait').length).toBeGreaterThan(0);

    // All 10 classification table columns must remain visible (no hidden classes on column headers)
    const table = screen.getByRole('table');
    for (const col of ['POS', 'DRIVER & TEAM', 'POINTS SHARE', 'PTS', 'GAP', 'WINS', 'PODS', 'DNFS', 'LAST GP', 'VIEW']) {
      const headerCell = within(table).getByRole('columnheader', { name: new RegExp(col, 'i') });
      expect(headerCell.className).not.toMatch(/\bhidden\b/);
    }

    // Switch to Constructors tab
    fireEvent.click(screen.getByRole('button', { name: /constructors/i }));
    await waitFor(() => {
      expect(screen.getByTestId('summary-leader')).toHaveTextContent('Mercedes');
    });
    expect(screen.getByTestId('summary-top-points')).toHaveTextContent('578PTS');
    expect(screen.getAllByAltText('Mercedes F1 car').length).toBeGreaterThan(0);
  });

  it('toggles on-demand Title Duel drawer and filters entries via inline search', async () => {
    renderStatsPage();

    await waitFor(() => {
      expect(screen.getByTestId('summary-leader')).toHaveTextContent('Kimi Antonelli');
    });

    // Title Duel drawer starts closed
    expect(screen.queryByTestId('title-duel-drawer')).not.toBeInTheDocument();

    const duelButton = screen.getByRole('button', { name: /title duel/i });
    expect(duelButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(duelButton);
    expect(duelButton).toHaveAttribute('aria-expanded', 'true');

    const drawer = screen.getByTestId('title-duel-drawer');
    expect(within(drawer).getByText(/Top-Two Points Share/i)).toBeInTheDocument();
    expect(within(drawer).getByRole('link', { name: /open title simulator/i })).toHaveAttribute('href', '/simulator');
    expect(within(drawer).getByRole('link', { name: /compare p1 vs p2/i })).toHaveAttribute('href', '/compare');

    fireEvent.click(duelButton);
    expect(screen.queryByTestId('title-duel-drawer')).not.toBeInTheDocument();

    // Filtering hides the Top-3 podium and narrows table rows, then CLEAR restores them
    const filterInput = screen.getByRole('searchbox', { name: /filter drivers/i });
    fireEvent.change(filterInput, { target: { value: 'Hamilton' } });

    expect(screen.queryByTestId('summary-leader')).not.toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Lewis Hamilton')).toBeInTheDocument();
    expect(within(table).queryByText('Kimi Antonelli')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(screen.getByTestId('summary-leader')).toHaveTextContent('Kimi Antonelli');
  });
});
