import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  Ticket,
  Truck,
  ShieldCheck,
  XCircle,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { FULFILLMENT_MODES, formatINR } from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { CancellationModal } from '../components/cancellation/CancellationModal.jsx';

const BLOCKED_ITEM_STATUSES = ['CANCELLED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function OrdersPage() {
  const [items, setItems] = useState([]);
  const [fulfillments, setFulfillments] = useState([]);
  const [cancellations, setCancellations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ ok: '', err: '' });

  const [modalState, setModalState] = useState({
    open: false,
    mode: null, // 'item' | 'order'
    targetId: '',
    title: '',
    eligibility: null,
    submitting: false,
    error: '',
  });

  const loadData = useCallback(() => {
    setLoading(true);
    Promise.all([
      apiClient.get('/orders/my'),
      apiClient.get('/orders/cancellations/my').catch(() => ({ data: { data: { cancellations: [] } } })),
    ])
      .then(([ordersRes, cancelRes]) => {
        setItems(ordersRes.data.data.items || []);
        setFulfillments(ordersRes.data.data.fulfillments || []);
        setCancellations(cancelRes.data.data.cancellations || []);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openItemCancel = async (item) => {
    setFeedback({ ok: '', err: '' });
    try {
      const res = await apiClient.get(`/orders/items/${item._id}/cancellation-eligibility`);
      setModalState({
        open: true,
        mode: 'item',
        targetId: item._id,
        title: `Cancel "${item.titleSnapshot}"`,
        eligibility: res.data.data.eligibility,
        submitting: false,
        error: '',
      });
    } catch (err) {
      setFeedback({ ok: '', err: err.message || 'Unable to check cancellation eligibility' });
    }
  };

  const openOrderCancel = async (orderId) => {
    setFeedback({ ok: '', err: '' });
    try {
      const res = await apiClient.get(`/orders/${orderId}/cancellation-eligibility`);
      setModalState({
        open: true,
        mode: 'order',
        targetId: orderId,
        title: 'Cancel Entire Order',
        eligibility: res.data.data.eligibility,
        submitting: false,
        error: '',
      });
    } catch (err) {
      setFeedback({ ok: '', err: err.message || 'Unable to check order cancellation eligibility' });
    }
  };

  const handleConfirmCancel = async ({ reasonCode, reason }) => {
    setModalState((prev) => ({ ...prev, submitting: true, error: '' }));
    try {
      if (modalState.mode === 'item') {
        const res = await apiClient.patch(`/orders/items/${modalState.targetId}/cancel`, {
          reasonCode,
          reason,
        });
        setFeedback({
          ok: res.data.data.requiresManualReview
            ? 'Cancellation request submitted for review. Refund will be processed after verification.'
            : 'Order item cancelled. Any eligible refund is queued for Razorpay confirmation.',
          err: '',
        });
      } else {
        const res = await apiClient.post(`/orders/${modalState.targetId}/cancel`, {
          reasonCode,
          reason,
        });
        setFeedback({
          ok: res.data.data.requiresManualReview
            ? 'Order cancellation request submitted for review.'
            : 'Order cancelled. Any eligible refunds are queued for Razorpay confirmation.',
          err: '',
        });
      }
      setModalState({ open: false, mode: null, targetId: '', title: '', eligibility: null, submitting: false, error: '' });
      loadData();
    } catch (err) {
      setModalState((prev) => ({
        ...prev,
        submitting: false,
        error: err.message || 'Cancellation failed',
      }));
    }
  };

  const fulfillmentMap = new Map(fulfillments.map((f) => [String(f.orderItemId), f]));
  const itemsByOrder = items.reduce((acc, item) => {
    const key = String(item.orderId);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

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
          retailer confirmation. Refunds are completed only after Razorpay confirmation.
        </p>
      </div>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {feedback.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {feedback.ok}
        </div>
      ) : null}
      {feedback.err ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {feedback.err}
        </div>
      ) : null}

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
        <div className="space-y-6">
          {Object.entries(itemsByOrder).map(([orderId, orderItems]) => {
            const cancellableCount = orderItems.filter(
              (i) => !BLOCKED_ITEM_STATUSES.includes(i.fulfillmentStatus)
            ).length;
            const canCancelWholeOrder = cancellableCount > 0 && cancellableCount === orderItems.filter((i) => i.fulfillmentStatus !== 'CANCELLED').length;

            return (
              <section key={orderId} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-xs font-semibold text-slate-500">
                    Order ID: {orderId}
                  </p>
                  {canCancelWholeOrder && orderItems.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => openOrderCancel(orderId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel Order
                    </button>
                  ) : null}
                </div>

                {orderItems.map((item) => {
                  const ful = fulfillmentMap.get(String(item._id));
                  const isTicket = item.fulfillmentMode === FULFILLMENT_MODES.DIGITAL_TICKET;
                  const canCancelItem = !BLOCKED_ITEM_STATUSES.includes(item.fulfillmentStatus);
                  const pendingReq = cancellations.find(
                    (c) =>
                      String(c.orderItemId) === String(item._id) &&
                      c.status === 'PENDING_REVIEW'
                  );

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
                        <div className="flex items-center gap-2">
                          {pendingReq ? (
                            <StatusPill tone="warning">Cancellation Pending Review</StatusPill>
                          ) : null}
                          <StatusPill
                            tone={
                              ['DELIVERED', 'TICKET_ISSUED'].includes(item.fulfillmentStatus)
                                ? 'success'
                                : item.fulfillmentStatus === 'CANCELLED'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {item.fulfillmentStatus}
                          </StatusPill>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                        <div>
                          <h2 className="text-lg font-bold text-slate-900">{item.titleSnapshot}</h2>
                          <p className="mt-1 text-sm font-bold tabular-nums text-indigo-700">
                            {formatINR(item.payablePaise, { showPaise: true })}
                          </p>
                        </div>
                        {canCancelItem && !pendingReq ? (
                          <button
                            type="button"
                            onClick={() => openItemCancel(item)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            {isTicket && item.fulfillmentStatus === 'TICKET_ISSUED'
                              ? 'Request Ticket Cancellation'
                              : 'Cancel Item'}
                          </button>
                        ) : item.fulfillmentStatus === 'DELIVERED' ? (
                          <span className="text-xs text-slate-500">
                            Use return/refund policy via Support
                          </span>
                        ) : ['SHIPPED', 'OUT_FOR_DELIVERY'].includes(item.fulfillmentStatus) ? (
                          <span className="text-xs text-slate-500">
                            Cancellation blocked after shipping
                          </span>
                        ) : null}
                      </div>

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
              </section>
            );
          })}
        </div>
      )}

      {cancellations.length > 0 ? (
        <section className="space-y-3 pt-4">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <RotateCcw className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Cancellation & Refund History
          </h2>
          {cancellations.map((c) => (
            <article
              key={c._id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm"
            >
              <div>
                <p className="font-semibold text-slate-900">
                  {c.targetType} — {c.reasonCode}
                </p>
                <p className="text-xs text-slate-600">{c.reason}</p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  Expected refund:{' '}
                  <strong>
                    {formatINR(c.pricingSnapshot?.refundablePaise || 0, { showPaise: true })}
                  </strong>
                  {(c.pricingSnapshot?.nonRefundableFeePaise || 0) > 0
                    ? ` (Non-refundable: ${formatINR(c.pricingSnapshot.nonRefundableFeePaise, { showPaise: true })})`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill
                  tone={
                    c.status === 'COMPLETED' || c.status === 'APPROVED'
                      ? 'success'
                      : c.status === 'REJECTED' || c.status === 'FAILED'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {c.status}
                </StatusPill>
                {c.refund ? (
                  <StatusPill
                    tone={
                      c.refund.status === 'COMPLETED'
                        ? 'success'
                        : c.refund.status === 'FAILED'
                          ? 'danger'
                          : 'info'
                    }
                  >
                    Refund: {c.refund.status}
                  </StatusPill>
                ) : null}
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <CancellationModal
        open={modalState.open}
        title={modalState.title}
        eligibility={modalState.eligibility}
        loading={modalState.submitting}
        error={modalState.error}
        onClose={() =>
          setModalState({
            open: false,
            mode: null,
            targetId: '',
            title: '',
            eligibility: null,
            submitting: false,
            error: '',
          })
        }
        onConfirm={handleConfirmCancel}
      />
    </div>
  );
}
