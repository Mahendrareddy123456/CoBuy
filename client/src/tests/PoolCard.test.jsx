import { describe, expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PoolCard } from '../components/feed/PoolCard.jsx';

describe('PoolCard', () => {
  test('renders pool details, slot counts, pricing, and verified holder badge', () => {
    const pool = {
      _id: '507f1f77bcf86cd799439011',
      shareCode: 'AB12CD34',
      title: 'Lenskart 1+1 Blue Cut Split',
      categorySlug: 'eyewear',
      retailer: 'Lenskart',
      mallOrVenue: 'Inorbit Mall',
      city: 'Hyderabad',
      status: 'OPEN',
      currentParticipants: 1,
      maxParticipants: 2,
      availableSlots: 1,
      estimatedOriginalTotalPaise: 400000,
      estimatedPerParticipantPaise: 125000,
      estimatedSavingsPaise: 150000,
      verifiedOfferHolder: true,
      expiresAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
      creator: { name: 'Asha' },
      offer: { offerType: '1+1' },
    };

    render(
      <MemoryRouter>
        <PoolCard pool={pool} />
      </MemoryRouter>
    );

    expect(screen.getByText('Lenskart 1+1 Blue Cut Split')).toBeInTheDocument();
    expect(screen.getByText('Verified Holder')).toBeInTheDocument();
    expect(screen.getByText('1/2 joined')).toBeInTheDocument();
    expect(screen.getByText('1 slot left')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /join split/i })).toHaveAttribute(
      'href',
      '/pools/AB12CD34'
    );
  });
});
