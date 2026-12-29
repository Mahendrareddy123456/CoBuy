import { describe, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { configureStore } from '@reduxjs/toolkit';
import offerReducer from '../features/offers/offerSlice.js';
import { AdminOffersPage } from '../pages/AdminOffersPage.jsx';

const { sampleOffer } = vi.hoisted(() => ({
  sampleOffer: {
    _id: '507f1f77bcf86cd799439011',
    title: 'Lenskart 1+1 Gold Offer',
    offerType: '1+1',
    categorySlug: 'eyewear',
    retailer: 'Lenskart',
    city: 'Hyderabad',
    verificationStatus: 'PENDING_REVIEW',
  },
}));

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({
      data: {
        data: {
          offers: [sampleOffer],
          pagination: { page: 1, limit: 12, total: 1, totalPages: 1 },
        },
      },
    }),
    patch: vi.fn().mockResolvedValue({
      data: {
        data: {
          offer: { ...sampleOffer, verificationStatus: 'VERIFIED' },
        },
      },
    }),
    post: vi.fn(),
  },
}));

describe('AdminOffersPage', () => {
  test('renders pending offer and verifies it on button click', async () => {
    const store = configureStore({ reducer: { offers: offerReducer } });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <AdminOffersPage />
        </MemoryRouter>
      </Provider>
    );

    const heading = await screen.findByText('Lenskart 1+1 Gold Offer');
    const card = heading.closest('article');
    expect(within(card).getByText('PENDING_REVIEW')).toBeInTheDocument();

    fireEvent.click(within(card).getByRole('button', { name: /^verify$/i }));
    expect(await within(card).findByText('VERIFIED')).toBeInTheDocument();
  });
});
