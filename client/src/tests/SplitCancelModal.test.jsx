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

describe('SplitDetailsPage Cancel Modal', () => {
  test('shows confirm delete from pool when no one else has joined', async () => {
    mocks.delete.mockResolvedValue({ data: { success: true } });
    renderSplitDetails({
      participants: [
        { _id: 'p1', userId: 'host1', isCreator: true, status: 'JOINED', originalValuePaise: 250000, quantity: 1 },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel pool/i }));
    expect(screen.getByText(/confirm delete from pool/i)).toBeInTheDocument();
    expect(screen.queryByText(/cancel with the person/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /confirm delete/i }));
    await waitFor(() => {
      expect(mocks.delete).toHaveBeenCalledWith('/pools/507f1f77bcf86cd799439011');
    });
  });

  test('shows 2 options when a partner has joined the pool', async () => {
    mocks.post.mockResolvedValue({ data: { success: true } });
    renderSplitDetails({
      status: 'FULL',
      participants: [
        { _id: 'p1', userId: 'host1', isCreator: true, status: 'JOINED', originalValuePaise: 250000, quantity: 1 },
        { _id: 'p2', userId: 'partner1', isCreator: false, status: 'JOINED', originalValuePaise: 150000, quantity: 1 },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /cancel pool/i }));
    expect(screen.getByText(/1\. cancel with the person/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. completely from the pool/i)).toBeInTheDocument();

    fireEvent.click(screen.getByText(/1\. cancel with the person/i));
    await waitFor(() => {
      expect(mocks.post).toHaveBeenCalledWith(
        '/pools/507f1f77bcf86cd799439011/participants/p2/remove'
      );
    });
  });
});
