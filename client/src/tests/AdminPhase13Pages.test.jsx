import { describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import authReducer from '../features/auth/authSlice.js';
import { AdminUsersPage } from '../pages/AdminUsersPage.jsx';
import { AdminOrdersPage } from '../pages/AdminOrdersPage.jsx';

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: vi.fn((url) => {
      if (url === '/admin/users') {
        return Promise.resolve({
          data: {
            data: {
              users: [
                {
                  _id: 'u1',
                  name: 'Priya',
                  email: 'priya@example.com',
                  role: 'CUSTOMER',
                  isOfferHolderVerified: false,
                },
              ],
            },
          },
        });
      }
      if (url === '/orders') {
        return Promise.resolve({
          data: {
            data: {
              orders: [
                {
                  _id: 'o1',
                  orderNumber: 'CB-ABCD1234',
                  retailer: 'Lenskart',
                  adapterType: 'ADMIN_MANUAL',
                  status: 'PENDING_ADMIN_FULFILLMENT',
                  totalPayablePaise: 250000,
                },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    }),
  },
}));

describe('Phase 13 Admin Management Pages', () => {
  test('AdminUsersPage renders role selector for SUPER_ADMIN', async () => {
    const store = configureStore({
      reducer: { auth: authReducer },
      preloadedState: {
        auth: {
          user: { id: 's1', role: 'SUPER_ADMIN', name: 'Owner' },
          status: 'authenticated',
          hydrated: true,
          submitting: false,
          error: null,
        },
      },
    });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminUsersPage />
        </MemoryRouter>
      </Provider>
    );

    expect(await screen.findByText('priya@example.com')).toBeInTheDocument();
    expect(screen.getByLabelText(/role for priya@example\.com/i)).toBeInTheDocument();
  });

  test('AdminOrdersPage displays master order and ADMIN_MANUAL adapter label', async () => {
    render(
      <MemoryRouter>
        <AdminOrdersPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('CB-ABCD1234')).toBeInTheDocument();
    expect(screen.getByText(/adapter: admin_manual/i)).toBeInTheDocument();
  });
});
