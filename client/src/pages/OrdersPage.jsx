import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Package, Ticket, Truck, ShieldCheck } from 'lucide-react';
import { FULFILLMENT_MODES, formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';

export function OrdersPage() {
  const [items, setItems] = useState([]);
  const [fulfillments, setFulfillments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/orders/my')
      .then((res) => {
        setItems(res.data.data.items || []);
        setFulfillments(res.data.data.fulfillments || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const fulfillmentMap = new Map(fulfillments.map((f) => [String(f.orderItemId), f]));

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div>
        <StatusPill tone="info">Centralized Fulfillment Tracking</StatusPill>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
          My Orders & Movie Tickets
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          <ShieldCheck className="mr-1 inline h-4 w-4 text-emerald-600" />
          External orders and movie tickets are marked confirmed/issued only after verified
          retailer confirmation.
        </p>
      </div>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {loading ? (
        <p className="py-12 text-center text-sm text-slate-500">Loading orders…</p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No orders yet"
          description="Confirmed pools generate master retailer orders and individual shipping or digital ticket tracking records here."
          action={
            <Link
              to="/my-splits"
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              View My Splits
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const ful = fulfillmentMap.get(String(item._id));
            const isTicket = item.fulfillmentMode === FULFILLMENT_MODES.DIGITAL_TICKET;
            return (
              <article
                key={item._id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <CategoryBadge slug={item.categorySlug} />
                    <StatusPill tone="info">
                      {isTicket ? (
                        <>
                          <Ticket className="h-3 w-3" aria-hidden="true" /> Digital Ticket
                        </>
                      ) : (
                        <>
                          <Truck className="h-3 w-3" aria-hidden="true" /> Shipping
                        </>
                      )}
                    </StatusPill>
                  </div>
                  <StatusPill
                    tone={['DELIVERED', 'TICKET_ISSUED'].includes(item.fulfillmentStatus) ? 'success' : 'warning'}
                  >
                    {item.fulfillmentStatus}
                  </StatusPill>
                </div>

                <h2 className="mt-3 text-lg font-bold text-slate-900">{item.titleSnapshot}</h2>
                <p className="mt-1 text-sm font-bold tabular-nums text-indigo-700">
                  {formatINR(item.payablePaise, { showPaise: true })}
                </p>

                {isTicket && ful?.ticket ? (
                  <div className="mt-3 rounded-xl bg-sky-50 p-3 text-xs text-sky-900">
                    <p>
                      <strong>Cinema:</strong> {ful.ticket.cinemaName || 'Pending'} —{' '}
                      {ful.ticket.theaterName || 'TBD'}
                    </p>
                    <p>
                      <strong>Booking Ref:</strong>{' '}
                      {ful.ticket.bookingReference || 'Awaiting retailer confirmation'}
                    </p>
                    {ful.ticket.seatNumbers?.length > 0 ? (
                      <p>
                        <strong>Seats:</strong> {ful.ticket.seatNumbers.join(', ')}
                      </p>
                    ) : null}
                  </div>
                ) : ful?.shipping?.trackingNumber ? (
                  <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <p>
                      <strong>Carrier:</strong> {ful.shipping.carrier || 'Courier'} •{' '}
                      <strong>Tracking:</strong> {ful.shipping.trackingNumber}
                    </p>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
