// Reproduces the "Zero Mock Data" crash on /dashboard.
//
// After the mock-data purge the dashboard endpoint can legitimately answer
// with a pre-season payload (no standings, no calendar) or with the backend
// `{ error: ... }` envelope. Every one of those must render as an empty or
// error state instead of throwing on a property read of a missing object.
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import DashboardPage from './pages/DashboardPage';
import { dayKey } from './utils/nextRace';

/** Payload for a season that has not started: no standings, no calendar. */
const PRE_SEASON = {
  year: 2026,
  status: 'pre_season',
  message: 'Season has not started yet.',
  driver_standings: [],
  team_standings: [],
  race_analytics: [],
  next_race_event: null,
};

/** Payload where the API answered with the backend error envelope. */
const API_ERROR = { error: 'Failed to load dashboard' };

function mockFetchOnce(payload: unknown) {
  return vi.fn(
    async (): Promise<Response> =>
      ({
        ok: true,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      }) as unknown as Response,
  );
}

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DashboardPage with empty / pre-season backend data', () => {
  const original = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = mockFetchOnce(PRE_SEASON);
  });

  afterEach(() => {
    globalThis.fetch = original;
    vi.restoreAllMocks();
  });

  it('renders the empty pre-season dashboard without throwing', async () => {
    renderDashboard();

    // The page's hero heading must be present even though every collection
    // is empty. Before the fix this threw
    // "Cannot read properties of undefined (reading 'M_ID')".
    await waitFor(() => {
      expect(screen.getByText('Grand Prix')).toBeInTheDocument();
    });
  });

  it('shows an empty-state message when the backend has no data at all', async () => {
    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText(/no (live )?data available/i)).toBeInTheDocument();
    });
  });

  it('falls back to the previous season when the current one is pre-season', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => PRE_SEASON,
        text: async () => JSON.stringify(PRE_SEASON),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          year: 2025,
          driver_standings: [{ name: 'Lando Norris', team: 'McLaren', points: '408' }],
          team_standings: [],
          race_analytics: [],
        }),
        text: async () => '{}',
      } as unknown as Response);
    globalThis.fetch = fetchMock;

    renderDashboard();

    await waitFor(() => {
      expect(screen.getAllByText('Lando Norris').length).toBeGreaterThan(0);
      expect(screen.getAllByText('408').length).toBeGreaterThan(0);
    });
  });

  it('never renders "undefined" in the season calendar card', async () => {
    renderDashboard();

    // A pre-season payload with no `year` must fall back to the current year
    // rather than printing "undefined FIA F1 Season".
    await waitFor(() => {
      expect(screen.getByText(/FIA F1 Season$/)).toBeInTheDocument();
    });
    expect(document.body.textContent).not.toContain('undefined');
  });
});

describe('DashboardPage with the backend error envelope', () => {
  const original = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = original;
    vi.restoreAllMocks();
  });

  it('renders the error state instead of crashing', async () => {
    globalThis.fetch = mockFetchOnce(API_ERROR);

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('Failed to load dashboard')).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Regression: the "Next Grand Prix" hero section must show ONE event, with the
// name and the countdown target derived from the same event.
//
// Bug: on race day the backend's `next_race_event` pointed at the race
// happening today, while `race_analytics` already listed the next weekend as
// "Upcoming". The page rendered the next weekend's NAME but counted down to
// today's race - e.g. "UNITED STATES GRAND PRIX" with a 10-hour timer for the
// Singapore GP.
// ---------------------------------------------------------------------------
describe('DashboardPage next-race name/countdown sync', () => {
  const original = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = original;
    vi.restoreAllMocks();
  });

  /**
   * Anchored to "now" so the test is not date-sensitive.
   * The Singapore GP is ongoing today, so the backend's `next_race_event`
   * resolves to today's Singapore race, while `race_analytics` already marks
   * the US GP (next weekend) as "Upcoming".
   */
  const now = new Date();
  const TODAY = dayKey(now);
  const NEXT_WEEKEND = dayKey(new Date(now.getTime() + 14 * 864e5));
  // Local-day boundaries as absolute instants, so the LIVE / RACE DAY cases
  // hold at any hour and in any UTC offset.
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 0);
  // Start time already in the past today -> the race is genuinely live.
  const TODAY_T20 = startOfToday.toISOString();
  const TODAY_BEFORE_START = endOfToday.toISOString();

  const RACE_DAY = {
    year: 2025,
    total_races: 24,
    last_race_name: 'Japanese Grand Prix',
    driver_standings: [{ name: 'Lando Norris', team: 'McLaren', points: '300' }],
    team_standings: [{ name: 'McLaren', points: '500' }],
    race_analytics: [
      { round: 17, name: 'Singapore Grand Prix', date: TODAY, location: 'Singapore', status: 'Ongoing', winner: null },
      { round: 18, name: 'United States Grand Prix', date: NEXT_WEEKEND, location: 'Austin', status: 'Upcoming', winner: null },
    ],
    // Backend _find_next_session: first session starting after now -> today's race.
    next_race_event: { name: 'Singapore Grand Prix - Race', date: TODAY_T20 },
  };

  it('shows the same event in the heading and the countdown target', async () => {
    globalThis.fetch = mockFetchOnce(RACE_DAY);

    renderDashboard();

    // The hero heading must name the SAME event the timer is counting to.
    // Before the fix this rendered the US GP name (next weekend) while
    // counting down to today's Singapore race.
    await waitFor(() => {
      const heroH1 = Array.from(document.querySelectorAll('h1'))
        .some((h) => h.textContent === 'Singapore Grand Prix');
      expect(heroH1).toBe(true);
    });

    // The next weekend's race must NOT be the hero heading on race day.
    const heroIsUS = Array.from(document.querySelectorAll('h1'))
      .some((h) => h.textContent === 'United States Grand Prix');
    expect(heroIsUS).toBe(false);

    // The countdown must show the LIVE badge (today's race is on track), not a
    // day count. A "00DAYS" tile would mean the timer had desynced to next
    // weekend while the name still said Singapore.
    expect(screen.queryByText(/SESSION IS LIVE ON TRACK/i)).toBeInTheDocument();
    const daysTile = Array.from(document.querySelectorAll('div'))
      .find((d) => d.textContent === '00DAYS');
    expect(daysTile).toBeUndefined();
  });

  it('shows a RACE DAY badge + countdown (never LIVE) when race day is before start time', async () => {
    // Singapore is on the calendar today but its start time (23:59Z, far in
    // the future) has not arrived yet. The hero must NOT read LIVE.
    const beforeStart = {
      ...RACE_DAY,
      next_race_event: { name: 'Singapore Grand Prix - Race', date: TODAY_BEFORE_START },
    };
    globalThis.fetch = mockFetchOnce(beforeStart);

    renderDashboard();

    await waitFor(() => {
      const heroH1 = Array.from(document.querySelectorAll('h1'))
        .some((h) => h.textContent === 'Singapore Grand Prix');
      expect(heroH1).toBe(true);
    });

    // The key assertion: LIVE wording must be absent before the start time.
    expect(screen.queryByText(/SESSION IS LIVE ON TRACK/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Live On Track/i)).not.toBeInTheDocument();
    // A RACE DAY badge is shown instead, alongside the countdown.
    expect(screen.getByText(/Race Day · Today/i)).toBeInTheDocument();
  });

  it('counts down to the US GP once Singapore has finished', async () => {
    const afterSingapore = {
      ...RACE_DAY,
      race_analytics: [
        { round: 17, name: 'Singapore Grand Prix', date: TODAY, location: 'Singapore', status: 'Finished', winner: 'Lando Norris' },
        { round: 18, name: 'United States Grand Prix', date: NEXT_WEEKEND, location: 'Austin', status: 'Upcoming', winner: null },
      ],
      next_race_event: { name: 'United States Grand Prix - Practice 1', date: `${NEXT_WEEKEND}T17:30:00Z` },
    };
    globalThis.fetch = mockFetchOnce(afterSingapore);

    renderDashboard();

    await waitFor(() => {
      // The race name appears in several places (hero, calendar, "Next:"),
      // so assert on the hero heading specifically via its h1 element.
      const heroH1 = Array.from(document.querySelectorAll('h1'))
        .some((h) => h.textContent === 'United States Grand Prix');
      expect(heroH1).toBe(true);
    });

    // Singapore's race is over, so it must not be the hero heading any more.
    const heroIsSingapore = Array.from(document.querySelectorAll('h1'))
      .some((h) => h.textContent === 'Singapore Grand Prix');
    expect(heroIsSingapore).toBe(false);

    // A race that has not started yet must still show the day/hour/min/sec
    // countdown - the LIVE badge is only for races happening right now.
    expect(screen.queryByText(/SESSION IS LIVE ON TRACK/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('DAYS').length).toBeGreaterThan(0);
    expect(screen.getAllByText('HRS').length).toBeGreaterThan(0);
    expect(screen.getAllByText('MIN').length).toBeGreaterThan(0);
    expect(screen.getAllByText('SEC').length).toBeGreaterThan(0);

    // The timer is now two weeks out, so the days tile must NOT read 00.
    const daysTile = Array.from(document.querySelectorAll('div'))
      .find((d) => d.textContent === '00DAYS');
    expect(daysTile).toBeUndefined();
  });

  it('renders unclipped champion names, unified WCC summary, and collapsible Mathematical Proof', async () => {
    const clinchedDashboard = {
      year: 2026,
      total_races: 23,
      last_race_name: 'São Paulo Grand Prix',
      driver_standings: [
        { name: 'Andrea Kimi Antonelli', team: 'Mercedes', points: '390', wins: 9, podiums: 15 },
        { name: 'Max Verstappen', team: 'Red Bull Racing', points: '279', wins: 3, podiums: 11 },
      ],
      team_standings: [
        { name: 'Mercedes', points: '652', wins: 12, podiums: 23 },
        { name: 'Ferrari', points: '510', wins: 2, podiums: 14 },
      ],
      race_analytics: [
        { round: 20, name: 'São Paulo Grand Prix', date: '2026-11-08', location: 'São Paulo', status: 'Finished', winner: 'Andrea Kimi Antonelli' },
        { round: 21, name: 'Las Vegas Grand Prix', date: NEXT_WEEKEND, location: 'Las Vegas', status: 'Upcoming', winner: null },
        { round: 22, name: 'Qatar Grand Prix', date: NEXT_WEEKEND, location: 'Lusail', status: 'Upcoming', winner: null },
        { round: 23, name: 'Abu Dhabi Grand Prix', date: NEXT_WEEKEND, location: 'Yas Island', status: 'Upcoming', winner: null },
      ],
      next_race_event: { name: 'Las Vegas Grand Prix - Race', date: `${NEXT_WEEKEND}T04:00:00Z` },
    };

    const fullCalendar = Array.from({ length: 23 }, (_, idx) => ({
      round: idx + 1,
      name: idx < 20 ? `Round ${idx + 1} GP` : `Upcoming GP ${idx + 1}`,
      date: idx < 20 ? '2026-06-01' : NEXT_WEEKEND,
      location: 'Circuit',
      status: idx < 20 ? 'Finished' : 'Upcoming',
      is_sprint: [2, 4, 5, 9, 12, 17].includes(idx + 1),
    }));

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const payload = url.includes('/api/races/') ? { races: fullCalendar } : clinchedDashboard;
      return {
        ok: true,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      } as unknown as Response;
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getAllByText('Andrea Kimi Antonelli').length).toBeGreaterThan(0);
    });

    // Full unclipped champion & challenger names + WDC/WCC clinched markers
    expect(screen.getByText('WORLD CHAMPION')).toBeInTheDocument();
    expect(screen.getByText("Constructors' Champion")).toBeInTheDocument();
    expect(screen.getAllByText('390').length).toBeGreaterThan(0);
    expect(screen.getAllByText('652').length).toBeGreaterThan(0);
    expect(screen.getByText(/\+111 PTS/)).toBeInTheDocument();

    // Proof drawer starts collapsed and expands on click with exact 75 PTS WDC ceiling
    const proofToggle = screen.getByRole('button', { name: /mathematical proof/i });
    expect(proofToggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(proofToggle);
    expect(proofToggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(/Clinched \(\+111 > 75\)/)).toBeInTheDocument();
    expect(screen.getByText(/3 GPs/i)).toBeInTheDocument();
  });
});
