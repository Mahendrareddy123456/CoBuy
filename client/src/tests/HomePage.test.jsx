import { describe, expect, test, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import uiReducer from '../features/ui/uiSlice.js';
import platformReducer from '../features/platform/platformSlice.js';
import { HomePage } from '../pages/HomePage.jsx';

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({
      data: {
        data: {
          databaseConnected: false,
          dataSource: 'offline_empty',
          stats: { livePoolCount: 0, verifiedSavingsPaise: 0, categoryCounts: {} },
          categories: [],
          extensibleCategories: [],
        },
      },
    }),
  },
}));

function renderHome() {
  const store = configureStore({
    reducer: { ui: uiReducer, platform: platformReducer },
  });
  return render(
    <Provider store={store}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </Provider>
  );
}

describe('HomePage', () => {
  test('renders hero headline, category tabs, and honest zero stats', async () => {
    renderHome();
    expect(
      screen.getByRole('heading', { name: /share amazing offers with people nearby/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Eyewear' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Fashion' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Movies' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Others' })).toBeInTheDocument();

    expect(await screen.findByText('No active splits published yet')).toBeInTheDocument();
  });

  test('switches active category tab cleanly', async () => {
    renderHome();
    const eyewearTab = screen.getByRole('tab', { name: 'Eyewear' });
    fireEvent.click(eyewearTab);
    expect(eyewearTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/showing eyewear/i)).toBeInTheDocument();
    expect(await screen.findByText('No active splits published yet')).toBeInTheDocument();
  });
});
