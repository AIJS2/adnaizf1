import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LiveChampionshipImpact, { computeLiveChampionshipImpact } from './LiveChampionshipImpact';
import type { LiveTimingLine } from '../../types/f1';

describe('computeLiveChampionshipImpact', () => {
  const baselineDrivers = [
    { id: 'kimi_antonelli', name: 'Andrea Kimi Antonelli', abbreviation: 'ANT', team: 'Mercedes', points: 300, wins: 7 },
    { id: 'max_verstappen', name: 'Max Verstappen', abbreviation: 'VER', team: 'Red Bull Racing', points: 290, wins: 5 },
    { id: 'lando_norris', name: 'Lando Norris', abbreviation: 'NOR', team: 'McLaren', points: 240, wins: 2 },
  ];

  const baselineTeams = [
    { id: 'mercedes', name: 'Mercedes', points: 500, wins: 9 },
    { id: 'red_bull', name: 'Red Bull Racing', points: 485, wins: 6 },
    { id: 'mclaren', name: 'McLaren', points: 420, wins: 3 },
  ];

  const races = [
    { round: 21, name: 'Las Vegas GP', status: 'Finished' },
    { round: 22, name: 'Qatar GP', status: 'Ongoing', is_sprint: false },
    { round: 23, name: 'Abu Dhabi GP', status: 'Upcoming', is_sprint: false },
  ];

  const makeLine = (pos: number, driver: string, full_name: string, team: string, retired = false): LiveTimingLine => ({
    position: pos,
    driver,
    full_name,
    team,
    gap: pos === 1 ? 'LEADER' : '+2.500',
    interval: pos === 1 ? '-' : '+2.500',
    pits: 1,
    tyre: 'M',
    tyre_age: 12,
    retired,
    status: retired ? 'OUT' : 'TRACK',
  });

  it('adds live Grand Prix points and flips provisional leader when P2 overtakes P1', () => {
    const lines = [
      makeLine(1, 'VER', 'Max Verstappen', 'Red Bull Racing'),
      makeLine(2, 'NOR', 'Lando Norris', 'McLaren'),
      makeLine(5, 'ANT', 'Andrea Kimi Antonelli', 'Mercedes'),
    ];

    const impact = computeLiveChampionshipImpact({
      lines,
      baselineDrivers,
      baselineTeams,
      races,
      sessionTitle: 'Qatar Grand Prix - Race',
      mode: 'live',
      isSessionFinished: false,
    });

    expect(impact.isScoringSession).toBe(true);
    expect(impact.addsProvisionalPoints).toBe(true);
    // VER: 290 + 25 = 315; ANT: 300 + 10 = 310 -> VER leads by +5 PTS
    expect(impact.drivers[0].name).toBe('Max Verstappen');
    expect(impact.drivers[0].provisionalPoints).toBe(315);
    expect(impact.drivers[0].livePointsDelta).toBe(25);
    expect(impact.drivers[0].rankDelta).toBe(1);
    expect(impact.drivers[1].name).toBe('Andrea Kimi Antonelli');
    expect(impact.drivers[1].provisionalPoints).toBe(310);
    expect(impact.wdcGap).toBe(5);
    expect(impact.wdcClinched).toBe(false);
    expect(impact.livePointsByDriverCode.get('VER')).toBe(25);
    expect(impact.livePointsByDriverCode.get('ANT')).toBe(10);

    // WCC: Red Bull 485 + 25 = 510 vs Mercedes 500 + 10 = 510
    expect(impact.teams[0].provisionalPoints).toBe(510);
  });

  it('does not double-count points when viewing a completed previous session', () => {
    const lines = [
      makeLine(1, 'ANT', 'Andrea Kimi Antonelli', 'Mercedes'),
      makeLine(2, 'VER', 'Max Verstappen', 'Red Bull Racing'),
    ];

    const impact = computeLiveChampionshipImpact({
      lines,
      baselineDrivers,
      baselineTeams,
      races,
      sessionTitle: 'Las Vegas Grand Prix - Race',
      mode: 'previous',
      isSessionFinished: true,
    });

    expect(impact.addsProvisionalPoints).toBe(false);
    expect(impact.drivers[0].provisionalPoints).toBe(300);
    expect(impact.drivers[0].livePointsDelta).toBe(25);
  });

  it('awards Sprint points (8..1) when session title is a Sprint race', () => {
    const lines = [
      makeLine(1, 'VER', 'Max Verstappen', 'Red Bull Racing'),
      makeLine(2, 'ANT', 'Andrea Kimi Antonelli', 'Mercedes'),
    ];

    const impact = computeLiveChampionshipImpact({
      lines,
      baselineDrivers,
      baselineTeams,
      races,
      sessionTitle: 'Dutch Grand Prix - Sprint',
      mode: 'live',
      isSessionFinished: false,
    });

    expect(impact.isSprintSession).toBe(true);
    expect(impact.livePointsByDriverCode.get('VER')).toBe(8);
    expect(impact.livePointsByDriverCode.get('ANT')).toBe(7);
  });

  it('prevents Red Bull vs Racing Bulls collision and breaks equal-point WCC ties via P1 provisional win', () => {
    const rbAndVcarbTeams = [
      { id: 'mercedes', name: 'Mercedes', points: 500, wins: 6 },
      { id: 'red_bull', name: 'Red Bull Racing', points: 485, wins: 6 },
      { id: 'racing_bulls', name: 'Racing Bulls', points: 90, wins: 0 },
    ];
    const drivers = [
      { id: 'ver', name: 'Max Verstappen', abbreviation: 'VER', team: 'Red Bull Racing', points: 290, wins: 5 },
      { id: 'law', name: 'Liam Lawson', abbreviation: 'LAW', team: 'Racing Bulls', points: 30, wins: 0 },
      { id: 'ant', name: 'Andrea Kimi Antonelli', abbreviation: 'ANT', team: 'Mercedes', points: 300, wins: 6 },
    ];

    const lines = [
      makeLine(1, 'VER', 'Max Verstappen', 'Red Bull Racing'),
      makeLine(5, 'ANT', 'Andrea Kimi Antonelli', 'Mercedes'),
      makeLine(6, 'LAW', 'Liam Lawson', 'VCARB'),
    ];

    const impact = computeLiveChampionshipImpact({
      lines,
      baselineDrivers: drivers,
      baselineTeams: rbAndVcarbTeams,
      races,
      sessionTitle: 'Qatar Grand Prix - Race',
      mode: 'live',
      isSessionFinished: false,
    });

    // Red Bull (485 + 25 = 510, wins: 6 + 1 = 7) vs Mercedes (500 + 10 = 510, wins: 6) -> Red Bull wins countback!
    expect(impact.teams[0].name).toBe('Red Bull Racing');
    expect(impact.teams[0].provisionalPoints).toBe(510);
    expect(impact.teams[0].livePointsDelta).toBe(25);
    expect(impact.teams[1].name).toBe('Mercedes');
    expect(impact.teams[1].provisionalPoints).toBe(510);

    // Racing Bulls stays strictly isolated (+8 from P6, never bleeding into Red Bull Racing)
    const vcarb = impact.teams.find((t) => t.name === 'Racing Bulls');
    expect(vcarb?.livePointsDelta).toBe(8);
    expect(vcarb?.provisionalPoints).toBe(98);
  });

  it('supports contender click-to-focus callback and displays WDC magic number pill', () => {
    const impact = computeLiveChampionshipImpact({
      lines: [
        makeLine(1, 'VER', 'Max Verstappen', 'Red Bull Racing'),
        makeLine(2, 'ANT', 'Andrea Kimi Antonelli', 'Mercedes'),
      ],
      baselineDrivers,
      baselineTeams,
      races,
      sessionTitle: 'Qatar Grand Prix - Race',
      mode: 'live',
      isSessionFinished: false,
    });

    const onSelectDriver = vi.fn();
    render(
      <LiveChampionshipImpact
        impact={impact}
        hasBaselineStandings={true}
        mode="live"
        selectedDriverCode="ANT"
        onSelectDriver={onSelectDriver}
      />,
    );

    expect(screen.getByText(/Magic:\s*\d+\s*PTS/i)).toBeInTheDocument();
    const verBtn = screen.getByRole('button', { name: /Max Verstappen/i });
    expect(verBtn).toHaveAttribute('aria-pressed', 'false');
    const antBtn = screen.getByRole('button', { name: /Andrea Kimi Antonelli/i });
    expect(antBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(verBtn);
    expect(onSelectDriver).toHaveBeenCalledWith('VER');
  });
});
