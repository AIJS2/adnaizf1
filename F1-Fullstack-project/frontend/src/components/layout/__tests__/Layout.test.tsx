import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import Layout from '../Layout';
import NotFoundPage from '../../../pages/NotFoundPage';

describe('Layout component page transitions and R-35 interactive controls', () => {
  it('renders outlet and smoothly transitions between pages on route change', async () => {
    const router = createMemoryRouter(
      [
        {
          element: <Layout />,
          children: [
            { path: '/', element: <div>Home Page Content</div> },
            { path: '/races', element: <div>Races List Content</div> },
            { path: '/race/:year/:round', element: <div>Race Detail Content</div> },
            { path: '/dashboard', element: <div>Dashboard Page Content</div> },
            { path: '/stats', element: <div>Stats Page Content</div> },
            { path: '*', element: <NotFoundPage /> },
          ],
        },
      ],
      { initialEntries: ['/'] }
    );

    render(<RouterProvider router={router} />);

    expect(screen.getByText('Home Page Content')).toBeInTheDocument();
    expect(screen.getByTestId('page-transition-stage')).toBeInTheDocument();

    // Hierarchical forward: / -> /races -> /race/2026/21
    await act(async () => {
      await router.navigate('/races');
    });
    expect(screen.getByText('Races List Content')).toBeInTheDocument();
    expect(document.documentElement.dataset.vtNav).toBe('nav-forward');

    await act(async () => {
      await router.navigate('/race/2026/21');
    });
    expect(screen.getByText('Race Detail Content')).toBeInTheDocument();
    expect(document.documentElement.dataset.vtNav).toBe('nav-forward');

    // Hierarchical back: /race/2026/21 -> /races
    await act(async () => {
      await router.navigate('/races');
    });
    expect(screen.getByText('Races List Content')).toBeInTheDocument();
    expect(document.documentElement.dataset.vtNav).toBe('nav-back');

    // Lateral sibling switch: /races -> /dashboard -> /stats
    await act(async () => {
      await router.navigate('/dashboard');
    });
    expect(screen.getByText('Dashboard Page Content')).toBeInTheDocument();
    expect(document.documentElement.dataset.vtNav).toBe('lateral');

    await act(async () => {
      await router.navigate('/stats');
    });
    expect(screen.getByText('Stats Page Content')).toBeInTheDocument();
    expect(document.documentElement.dataset.vtNav).toBe('lateral');
  });

  it('provides a Skip to Content link, collapsible sidebar, mobile dialog drawer, Command Palette, and 404 route', async () => {
    const router = createMemoryRouter(
      [
        {
          element: <Layout />,
          children: [
            { path: '/dashboard', element: <div>Dashboard Shell</div> },
            { path: '/races', element: <div>Races Shell</div> },
            { path: '*', element: <NotFoundPage /> },
          ],
        },
      ],
      { initialEntries: ['/dashboard'] }
    );

    render(<RouterProvider router={router} />);

    const skipLink = screen.getByRole('link', { name: /skip to content/i });
    expect(skipLink).toHaveAttribute('href', '#main-content');

    const primarySidebar = screen.getByRole('complementary', { name: 'Primary' });
    const desktopSearchBtn = within(primarySidebar).getByRole('button', {
      name: /search drivers, teams, races/i,
    });
    const mainNav = within(primarySidebar).getByRole('navigation', { name: 'Main' });
    expect(
      desktopSearchBtn.compareDocumentPosition(mainNav) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(primarySidebar).getByRole('link', { name: /^drivers$/i })).toHaveAttribute('href', '/drivers');
    expect(within(primarySidebar).getByRole('link', { name: /^teams$/i })).toHaveAttribute('href', '/teams');

    const collapseBtn = screen.getByRole('button', { name: /collapse sidebar/i });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapseBtn);
    const expandBtn = screen.getByRole('button', { name: /expand sidebar/i });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(expandBtn);

    const openMenuBtn = screen.getByRole('button', { name: /open navigation/i });
    fireEvent.click(openMenuBtn);
    const mobileDrawer = screen.getByRole('dialog', { name: /primary navigation/i });
    expect(mobileDrawer).toBeInTheDocument();
    // No duplicate global search trigger inside the slide-out drawer (MobileHeader owns it).
    expect(within(mobileDrawer).queryByText(/search drivers, teams, races/i)).not.toBeInTheDocument();

    // Clicking MobileHeader's quick search closes the open mobile drawer and opens CommandPalette.
    const headerQuickSearchBtn = screen.getByRole('button', { name: /open quick search/i });
    fireEvent.click(headerQuickSearchBtn);
    expect(screen.queryByRole('dialog', { name: /primary navigation/i })).not.toBeInTheDocument();
    const headerSearchDialog = screen.getByRole('dialog', { name: /^search$/i });
    expect(headerSearchDialog).toBeInTheDocument();
    fireEvent.keyDown(headerSearchDialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /^search$/i })).not.toBeInTheDocument();

    fireEvent.click(openMenuBtn);
    expect(screen.getByRole('dialog', { name: /primary navigation/i })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /primary navigation/i })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const searchDialog = screen.getByRole('dialog', { name: /^search$/i });
    expect(searchDialog).toBeInTheDocument();
    const searchInput = screen.getByRole('combobox', { name: /search drivers, teams, circuits or tools/i });
    fireEvent.change(searchInput, { target: { value: 'Simulator' } });
    expect(screen.getByText('Championship Simulator')).toBeInTheDocument();
    fireEvent.keyDown(searchDialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /^search$/i })).not.toBeInTheDocument();

    await act(async () => {
      await router.navigate('/non-existent-grand-prix');
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: /route not on the calendar/i })).toBeInTheDocument();
    });
    expect(document.title).toBe('Page Not Found | ANALYZIZ');
  });
});
