import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ChampionshipClinchBanner from './ChampionshipClinchBanner';

describe('ChampionshipClinchBanner', () => {
  const driversClinchedMock = [
    { name: 'Andrea Kimi Antonelli', points: 365, wins: 11, team: 'Mercedes' },
    { name: 'George Russell', points: 242, wins: 1, team: 'Mercedes' },
    { name: 'Lewis Hamilton', points: 241, wins: 2, team: 'Ferrari' },
  ];

  const teamsClinchedMock = [
    { name: 'Mercedes', points: 607, wins: 12 },
    { name: 'Ferrari', points: 474, wins: 2 },
  ];

  const driversContestedMock = [
    { name: 'Andrea Kimi Antonelli', points: 310, wins: 7, team: 'Mercedes' },
    { name: 'George Russell', points: 292, wins: 5, team: 'Mercedes' },
    { name: 'Lewis Hamilton', points: 270, wins: 3, team: 'Ferrari' },
  ];

  const teamsContestedMock = [
    { name: 'Mercedes', points: 602, wins: 12 },
    { name: 'Ferrari', points: 545, wins: 5 },
  ];

  const racesMock = [
    { round: 1, name: 'Bahrain', status: 'Finished' },
    { round: 2, name: 'Saudi', status: 'Finished' },
    { round: 3, name: 'Australia', status: 'Finished' },
    { round: 4, name: 'Japan', status: 'Finished' },
    { round: 5, name: 'China', status: 'Finished' },
    { round: 6, name: 'Miami', status: 'Finished' },
    { round: 7, name: 'Emilia', status: 'Finished' },
    { round: 8, name: 'Monaco', status: 'Finished' },
    { round: 9, name: 'Canada', status: 'Finished' },
    { round: 10, name: 'Spain', status: 'Finished' },
    { round: 11, name: 'Austria', status: 'Finished' },
    { round: 12, name: 'Britain', status: 'Finished' },
    { round: 13, name: 'Hungary', status: 'Finished' },
    { round: 14, name: 'Belgium', status: 'Finished' },
    { round: 15, name: 'Netherlands', status: 'Finished' },
    { round: 16, name: 'Monza', status: 'Finished' },
    { round: 17, name: 'Baku', status: 'Finished' },
    { round: 18, name: 'Singapore', status: 'Finished' },
    { round: 19, name: 'Austin', status: 'Finished' },
    { round: 20, name: 'Mexico', status: 'Finished' },
    { round: 21, name: 'Brazil', status: 'Upcoming' },
    { round: 22, name: 'Qatar', status: 'Upcoming' },
    { round: 23, name: 'Abu Dhabi', status: 'Upcoming' },
  ];

  it('renders WDC & WCC clinched announcements without Mathematical Proof copy', () => {
    render(
      <MemoryRouter>
        <ChampionshipClinchBanner
          drivers={driversClinchedMock}
          teams={teamsClinchedMock}
          races={racesMock}
          currentYear={2026}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/2026 World Championship Title Status/i)).toBeInTheDocument();
    expect(screen.getByText(/World Champion Clinched/i)).toBeInTheDocument();
    expect(screen.getByText('Andrea Kimi Antonelli')).toBeInTheDocument();
    expect(screen.getByText(/Constructors' Title Clinched/i)).toBeInTheDocument();
    expect(screen.getByText('Mercedes')).toBeInTheDocument();
    expect(screen.queryByText(/Mathematical Proof/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Official Clinching Formula/i)).not.toBeInTheDocument();
  });

  it('toggles Title Clinch Breakdown panel with duel bar, KPIs, and CTAs when clinched', () => {
    render(
      <MemoryRouter>
        <ChampionshipClinchBanner
          drivers={driversClinchedMock}
          teams={teamsClinchedMock}
          races={racesMock}
          currentYear={2026}
        />
      </MemoryRouter>,
    );

    const toggleBtn = screen.getByRole('button', { name: /Title Clinch Breakdown/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('title-breakdown-panel')).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('title-breakdown-panel')).toBeInTheDocument();
    expect(screen.getByText(/P1 vs P2 Championship Duel/i)).toBeInTheDocument();
    expect(screen.getByText(/Clinch Margin/i)).toBeInTheDocument();
    expect(screen.getByText(/Win Dominance/i)).toBeInTheDocument();
    expect(screen.getByText(/Season Progress/i)).toBeInTheDocument();
    expect(screen.getByText(/Clinched · Unassailable/i)).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Open Title Simulator/i })).toHaveAttribute('href', '/simulator');
    expect(screen.getByRole('link', { name: /Compare P1 vs P2/i })).toHaveAttribute('href', '/compare');
    expect(screen.queryByText(/Mathematical Proof/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Official Clinching Formula/i)).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('title-breakdown-panel')).not.toBeInTheDocument();
  });

  it('renders Title Fight Breakdown with contested metrics and CTAs when title is undecided', () => {
    render(
      <MemoryRouter>
        <ChampionshipClinchBanner
          drivers={driversContestedMock}
          teams={teamsContestedMock}
          races={racesMock}
          currentYear={2026}
          activeFocus="wdc"
          compact
        />
      </MemoryRouter>,
    );

    const toggleBtn = screen.getByRole('button', { name: /Title Fight Breakdown/i });
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(/Mathematical Proof/i)).not.toBeInTheDocument();

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Points Lead/i)).toBeInTheDocument();
    expect(screen.getByText(/Contested · 75 pts left/i)).toBeInTheDocument();
    expect(screen.getByText(/Magic number:/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open Title Simulator/i })).toHaveAttribute('href', '/simulator');
    expect(screen.getByRole('link', { name: /Compare P1 vs P2/i })).toHaveAttribute('href', '/compare');
    expect(screen.queryByText(/Official Clinching Formula/i)).not.toBeInTheDocument();
  });

  it('supports compact focused mode without rendering full dual coronation cards', () => {
    render(
      <MemoryRouter>
        <ChampionshipClinchBanner
          drivers={driversClinchedMock}
          teams={teamsClinchedMock}
          races={racesMock}
          currentYear={2026}
          activeFocus="wdc"
          compact
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(/World Champion Clinched/i)).toBeInTheDocument();
    expect(screen.getByText(/Andrea Kimi Antonelli/i)).toBeInTheDocument();
    expect(screen.queryByText(/Constructors' Title Clinched/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Title Clinch Breakdown/i }));
    expect(screen.getByTestId('title-breakdown-panel')).toBeInTheDocument();
    expect(screen.queryByText(/Official Clinching Formula/i)).not.toBeInTheDocument();
  });
});
