import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import { SplitDetailsPage } from '../pages/SplitDetailsPage.jsx';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: mocks.get,
    post: mocks.post,
    delete: mocks.delete,
  },
}));

vi.mock('../services/socket.js', () => ({
  getSocket: () => ({
    connected: false,
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
    connect: vi.fn(),
  }),
}));

function renderSplitDetails({ participants, status = 'OPEN', userId = 'host1' }) {
  const pool = {
    _id: '507f1f77bcf86cd799439011',
    shareCode: 'ABC123',
    title: 'Lenskart 1+1 Split',
    retailer: 'Lenskart',
    city: 'Hyderabad',
    categorySlug: 'eyewear',
    creatorId: 'host1',
    status,
    currentParticipants: participants.length,
    maxParticipants: 2,
    availableSlots: Math.max(0, 2 - participants.length),
    estimatedOriginalTotalPaise: 250000,
    estimatedSavingsPaise: 0,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };

  mocks.get.mockImplementation((url) => {
    if (url.startsWith('/pools/')) {
      if (url.endsWith('/messages')) return Promise.resolve({ data: { data: { messages: [] } } });
      return Promise.resolve({
        data: { data: { pool, participants, events: [], previewPricing: null } },
      });
    }
    return Promise.resolve({ data: { data: { products: [] } } });
  });

  const store = configureStore({
    reducer: {
      auth: (state = { user: { id: userId, name: 'Asha', role: 'CUSTOMER' } }) => state,
      pools: (
        state = {
          selectedDetail: { pool, participants, events: [], previewPricing: null },
          detailStatus: 'succeeded',
          error: null,
        }
      ) => state,
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/pools/ABC123']}>
        <Routes>
          <Route path="/pools/:idOrCode" element={<SplitDetailsPage />} />
          <Route path="/my-splits" element={<div>My Splits Page</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('SplitDetailsPage Cancel Modal (3 Scenarios)', () => {
  test('1. Leave this match when other participants have joined', async () => {
    mocks.post.mockResolvedValue({ data: { success: true } });
    renderSplitDetails({
      status: 'FULL',
      participants: [
        { _id: 'p1', userId: 'host1', isCreator: true, status: 'JOINED', originalValuePaise: 250000, quantity: 1 },
        { _id: 'p2', userId: 'partner1', isCreator: false, status: 'JOINED', originalValuePaise: 150000, quantity: 1 },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel pool/i }));
    expect(screen.getByRole('heading', { name: 'Leave Pool' })).toBeInTheDocument();
    expect(screen.getByText('How would you like to proceed?')).toBeInTheDocument();
    expect(screen.getByText('Leave this match')).toBeInTheDocument();
    expect(screen.getByText('Exit pool completely')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Leave this match'));
    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalledWith(
        '/pools/507f1f77bcf86cd799439011/leave-match',
        { participantId: 'p2' }
      );
    });
  });

  test('2. Exit pool completely removes only current user and navigates away', async () => {
    mocks.post.mockResolvedValue({ data: { success: true } });
    renderSplitDetails({
      status: 'FULL',
      participants: [
        { _id: 'p1', userId: 'host1', isCreator: true, status: 'JOINED', originalValuePaise: 250000, quantity: 1 },
        { _id: 'p2', userId: 'partner1', isCreator: false, status: 'JOINED', originalValuePaise: 150000, quantity: 1 },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel pool/i }));
    fireEvent.click(screen.getByText('Exit pool completely'));

    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalledWith('/pools/507f1f77bcf86cd799439011/leave');
      expect(screen.getByText('My Splits Page')).toBeInTheDocument();
    });
  });

  test('3. Delete empty pool only after explicit confirmation', async () => {
    mocks.delete.mockResolvedValue({ data: { success: true } });
    renderSplitDetails({
      participants: [
        { _id: 'p1', userId: 'host1', isCreator: true, status: 'JOINED', originalValuePaise: 250000, quantity: 1 },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel pool/i }));
    expect(screen.getByRole('heading', { name: 'Delete Pool?' })).toBeInTheDocument();
    expect(
      screen.getByText('No other participants have joined this pool yet. Are you sure you want to delete it?')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep Pool' })).toBeInTheDocument();

    // Clicking Keep Pool cancels deletion without calling DELETE API
    fireEvent.click(screen.getByRole('button', { name: 'Keep Pool' }));
    expect(mocks.delete).not.toHaveBeenCalled();

    // Re-open and confirm Delete Pool
    fireEvent.click(screen.getByRole('button', { name: /cancel pool/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete Pool' }));
    await waitFor(() => {
      expect(mocks.delete).toHaveBeenCalledWith('/pools/507f1f77bcf86cd799439011');
      expect(screen.getByText('My Splits Page')).toBeInTheDocument();
    });
  });
});
