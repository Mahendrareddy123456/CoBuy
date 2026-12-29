import { describe, expect, test, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CategoryProductForm } from '../components/catalog/CategoryProductForm.jsx';

describe('CategoryProductForm', () => {
  test('renders distinct category-specific fields when switching categories', () => {
    render(<CategoryProductForm onSubmit={vi.fn()} />);

    // Default: Eyewear
    expect(screen.getByText(/eyewear specifications/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/frame shape/i)).toBeInTheDocument();

    // Switch to Fashion
    fireEvent.change(screen.getByLabelText(/^category$/i), { target: { value: 'fashion' } });
    expect(screen.getByText(/fashion variant details/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/size/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/color/i)).toBeInTheDocument();

    // Switch to Movies
    fireEvent.change(screen.getByLabelText(/^category$/i), { target: { value: 'movies' } });
    expect(screen.getByText(/movie & showtime details/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/movie title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/seat category/i)).toBeInTheDocument();
  });

  test('converts rupee price into exact integer pricePaise on submit', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<CategoryProductForm onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/product \/ ticket title/i), {
      target: { value: 'Classic Acetate Frame' },
    });
    fireEvent.change(screen.getByLabelText(/brand \/ studio/i), { target: { value: 'BrandA' } });
    fireEvent.change(screen.getByLabelText(/retailer \/ cinema/i), {
      target: { value: 'RetailerA' },
    });
    fireEvent.change(screen.getByLabelText(/original price/i), { target: { value: '1499.50' } });
    fireEvent.change(screen.getByLabelText(/frame shape/i), { target: { value: 'Wayfarer' } });

    fireEvent.click(screen.getByRole('button', { name: /save catalog product/i }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.pricePaise).toBe(149950);
    expect(payload.eyewearDetails.frameShape).toBe('Wayfarer');
  });
});
