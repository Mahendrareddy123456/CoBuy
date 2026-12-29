import { describe, expect, test } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { CalculatorPage } from '../pages/CalculatorPage.jsx';

describe('CalculatorPage', () => {
  test('computes proportional 1+1 breakdown accurately', () => {
    render(<CalculatorPage />);
    expect(screen.getByRole('heading', { name: /1\+1 & bogo deal calculator/i })).toBeInTheDocument();

    // Summary cards: 2500 + 1500 = 4000 original, 1500 discount, 2500 payable
    const originalCard = screen.getByText('Total Original Value').closest('div');
    const discountCard = screen.getByText('Total Discount').closest('div');
    const payableCard = screen.getByText('Total Pool Payable').closest('div');
    expect(within(originalCard).getByText('₹4,000.00')).toBeInTheDocument();
    expect(within(discountCard).getByText('₹1,500.00')).toBeInTheDocument();
    expect(within(payableCard).getByText('₹2,500.00')).toBeInTheDocument();

    // Verify proportional allocation in table rows (62.50% and 37.50%)
    const row1 = screen.getByText('Customer 1').closest('tr');
    const row2 = screen.getByText('Customer 2').closest('tr');
    expect(within(row1).getByText('62.50%')).toBeInTheDocument();
    expect(within(row1).getByText('₹1,562.50')).toBeInTheDocument();
    expect(within(row2).getByText('37.50%')).toBeInTheDocument();
    expect(within(row2).getByText('₹937.50')).toBeInTheDocument();
  });

  test('adds a participant and updates the calculation dynamically', () => {
    render(<CalculatorPage />);
    fireEvent.click(screen.getByRole('button', { name: /add participant/i }));
    expect(screen.getByText(/participant item values \(3\)/i)).toBeInTheDocument();
    // 2500 + 1500 + 1000 = 5000 total original
    const originalCard = screen.getByText('Total Original Value').closest('div');
    expect(within(originalCard).getByText('₹5,000.00')).toBeInTheDocument();
  });
});
