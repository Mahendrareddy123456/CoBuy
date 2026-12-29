import { describe, expect, test, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminSplitsPage } from '../pages/AdminSplitsPage.jsx';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('../services/api.js', () => ({
  apiClient: {
    get: mocks.get,
    delete: mocks.delete,
  },
}));

describe('AdminSplitsPage', () => {
  test('renders splits and removes one after confirmation', async () => {
    mocks.get.mockResolvedValue({
      data: {
        data: {
          pools: [
            {
              _id: '507f1f77bcf86cd799439011',
              shareCode: 'ABC123',
              title: 'Lenskart 1+1 Hyderabad',
              retailer: 'Lenskart',
              city: 'Hyderabad',
              categorySlug: 'eyewear',
              status: 'OPEN',
              currentParticipants: 1,
              maxParticipants: 2,
              estimatedOriginalTotalPaise: 250000,
              creator: { name: 'Asha', email: 'asha@example.com' },
            },
          ],
        },
      },
    });
    mocks.delete.mockResolvedValue({ data: { success: true } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <MemoryRouter>
        <AdminSplitsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Lenskart 1+1 Hyderabad')).toBeInTheDocument();
    expect(screen.getByText('asha@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));

    await waitFor(() => {
      expect(mocks.delete).toHaveBeenCalledWith('/admin/pools/507f1f77bcf86cd799439011');
      expect(screen.queryByText('Lenskart 1+1 Hyderabad')).not.toBeInTheDocument();
    });
  });
});
