import { describe, expect, test, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OrdersPage } from '../pages/OrdersPage.jsx';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  post: vi.fn(),
}));

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: mocks.get,
    patch: mocks.patch,
    post: mocks.post,
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('OrdersPage Cancellation & Refund Preview', () => {
  test('displays refund preview modal, cancels pending item, hides cancel on shipped item, and renders history', async () => {
    mocks.get.mockImplementation((url) => {
      if (url === '/orders/my') {
        return Promise.resolve({
          data: {
            data: {
              items: [
                {
                  _id: 'item1',
                  orderId: 'ord1',
                  categorySlug: 'eyewear',
                  titleSnapshot: 'Blue Cut Glasses',
                  fulfillmentMode: 'SHIPPING',
                  fulfillmentStatus: 'PENDING',
                  payablePaise: 200000,
                },
                {
                  _id: 'item2',
                  orderId: 'ord1',
                  categorySlug: 'fashion',
                  titleSnapshot: 'Shipped Jacket',
                  fulfillmentMode: 'SHIPPING',
                  fulfillmentStatus: 'SHIPPED',
                  payablePaise: 150000,
                },
              ],
              fulfillments: [],
            },
          },
        });
      }
      if (url === '/orders/cancellations/my') {
        return Promise.resolve({
          data: {
            data: {
              cancellations: [
                {
                  _id: 'c1',
                  targetType: 'ORDER_ITEM',
                  reasonCode: 'CHANGED_MIND',
                  reason: 'Previous cancellation',
                  status: 'PENDING_REVIEW',
                  pricingSnapshot: { refundablePaise: 195100, nonRefundableFeePaise: 4900 },
                  refund: { status: 'PROCESSING' },
                },
              ],
            },
          },
        });
      }
      if (url === '/orders/items/item1/cancellation-eligibility') {
        return Promise.resolve({
          data: {
            data: {
              eligibility: {
                allowed: true,
                requiresManualReview: false,
                message: 'Item is eligible for cancellation.',
                refundPreview: {
                  paidPaise: 200000,
                  nonRefundableFeePaise: 4900,
                  refundablePaise: 195100,
                  policyNote: 'Platform fee is non-refundable on voluntary cancellation.',
                },
              },
            },
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });
    mocks.patch.mockResolvedValue({ data: { data: { requiresManualReview: false } } });

    render(
      <MemoryRouter>
        <OrdersPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Blue Cut Glasses')).toBeInTheDocument();
    expect(screen.getByText('Cancellation blocked after shipping')).toBeInTheDocument();
    expect(screen.getByText(/Cancellation & Refund History/i)).toBeInTheDocument();
    expect(screen.getByText('Refund: PROCESSING')).toBeInTheDocument();

    // Open item cancel modal -> check refund preview inside dialog
    fireEvent.click(screen.getByRole('button', { name: /cancel item/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Refund Preview')).toBeInTheDocument();
    expect(within(dialog).getByText('₹1,951.00')).toBeInTheDocument();
    expect(within(dialog).getByText('-₹49.00')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/details/i), {
      target: { value: 'Ordered wrong frame color' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Cancellation' }));

    await waitFor(() => {
      expect(mocks.patch).toHaveBeenCalledWith('/orders/items/item1/cancel', {
        reasonCode: 'CHANGED_MIND',
        reason: 'Ordered wrong frame color',
      });
    });
  });
});
