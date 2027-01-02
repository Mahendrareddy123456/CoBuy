import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  Check,
  Lock,
  XCircle,
  Users,
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Trash2,
} from 'lucide-react';
import { formatINR, USER_ROLES, rupeesToPaise } from '@cobuy/shared';
import { useAppDispatch, useAppSelector } from '../app/hooks.js';
import { clearPoolDetail, fetchPoolDetail } from '../features/pools/poolSlice.js';
import { apiClient } from '../services/api.js';
import { CategoryBadge } from '../components/ui/CategoryBadge.jsx';
import { StatusPill } from '../components/ui/StatusPill.jsx';
import { PoolChatBox } from '../components/pool/PoolChatBox.jsx';

export function SplitDetailsPage() {
  const { idOrCode } = useParams();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { selectedDetail, detailStatus, error } = useAppSelector((state) => state.pools);
  const user = useAppSelector((state) => state.auth.user);

  const [copied, setCopied] = useState(false);
  const [products, setProducts] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [joinMode, setJoinMode] = useState('custom');
  const [customJoin, setCustomJoin] = useState({ title: '', brand: '', priceRupees: '' });
  const [actionStatus, setActionStatus] = useState({ loading: false, ok: '', err: '' });
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [selectedRemoveParticipantId, setSelectedRemoveParticipantId] = useState('');

  useEffect(() => {
    dispatch(fetchPoolDetail(idOrCode));
    return () => dispatch(clearPoolDetail());
  }, [dispatch, idOrCode]);

  const pool = selectedDetail?.pool;
  const participants = selectedDetail?.participants || [];
  const previewPricing = selectedDetail?.previewPricing;
  const events = selectedDetail?.events || [];

  useEffect(() => {
    if (!pool?.categorySlug) return;
    apiClient
      .get('/products', { params: { category: pool.categorySlug, limit: 20 } })
      .then((res) => {
        const list = res.data.data.products || [];
        setProducts(list);
        if (list.length > 0) setSelectedProductId(list[0]._id);
      })
      .catch(() => {});
  }, [pool?.categorySlug]);

  if (detailStatus === 'loading' || detailStatus === 'idle') {
    return <p className="py-20 text-center text-sm text-slate-500">Loading pool details…</p>;
  }

  if (!pool || detailStatus === 'failed') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Split not found</h1>
        <p className="mt-2 text-sm text-slate-600">{error}</p>
        <Link
          to="/feed"
          className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Live Feed
        </Link>
      </div>
    );
  }

  const isCreator = user && String(pool.creatorId) === String(user.id);
  const isAdmin = user && [USER_ROLES.ADMIN, USER_ROLES.SUPER_ADMIN].includes(user.role);
  const myParticipation = user
    ? participants.find((p) => String(p.userId) === String(user.id))
    : null;
  const alreadyJoined = Boolean(myParticipation);
  const canPayShare =
    pool.status === 'AWAITING_PAYMENT' &&
    myParticipation &&
    myParticipation.status === 'PAYMENT_PENDING' &&
    Boolean(myParticipation.pricingSnapshot?.payablePaise);

  const loadRazorpayScript = () =>
    new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });

  const handlePayShare = async () => {
    setActionStatus({ loading: true, ok: '', err: '' });
    try {
      const orderRes = await apiClient.post('/payments/orders', { poolId: pool._id });
      const { payment, razorpayKeyId } = orderRes.data.data;

      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        setActionStatus({
          loading: false,
          ok: '',
          err: 'Unable to load Razorpay Checkout SDK. Check network connectivity.',
        });
        return;
      }

      const rzp = new window.Razorpay({
        key: razorpayKeyId,
        amount: payment.amountPaise,
        currency: payment.currency || 'INR',
        name: 'CoBuy',
        description: `Pool contribution — ${pool.title}`,
        order_id: payment.razorpayOrderId,
        prefill: { name: user.name, email: user.email },
        handler: async (response) => {
          try {
            // NEVER trust frontend callback alone — always verify HMAC server-side.
            await apiClient.post('/payments/verify', {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            setActionStatus({
              loading: false,
              ok: 'Payment signature verified by server.',
              err: '',
            });
            dispatch(fetchPoolDetail(idOrCode));
          } catch (verifyErr) {
            setActionStatus({
              loading: false,
              ok: '',
              err: verifyErr.message || 'Server signature verification failed.',
            });
          }
        },
        modal: {
          ondismiss: () => setActionStatus({ loading: false, ok: '', err: '' }),
        },
      });
      rzp.open();
    } catch (err) {
      setActionStatus({ loading: false, ok: '', err: err.message });
    }
  };

  const copyShareLink = () => {
    const url = `${window.location.origin}/pools/${pool.shareCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    setActionStatus({ loading: true, ok: '', err: '' });
    try {
      let body;
      if (joinMode === 'catalog' && selectedProductId) {
        body = { productId: selectedProductId, quantity: 1 };
      } else {
        const priceNum = Number(customJoin.priceRupees);
        if (!customJoin.title.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
          setActionStatus({
            loading: false,
            ok: '',
            err: 'Enter your item/ticket name and a positive price in rupees.',
          });
          return;
        }
        body = {
          quantity: 1,
          customItem: {
            title: customJoin.title.trim(),
            brand: customJoin.brand.trim(),
            pricePaise: rupeesToPaise(priceNum),
          },
        };
      }
      await apiClient.post(`/pools/${pool._id}/join`, body);
      setActionStatus({ loading: false, ok: 'Successfully joined this pool!', err: '' });
      dispatch(fetchPoolDetail(idOrCode));
    } catch (err) {
      setActionStatus({ loading: false, ok: '', err: err.message });
    }
  };

  const handleLock = async () => {
    setActionStatus({ loading: true, ok: '', err: '' });
    try {
      await apiClient.post(`/pools/${pool._id}/lock`, {});
      setActionStatus({
        loading: false,
        ok: 'Pool locked with immutable pricing snapshots. Ready for payments.',
        err: '',
      });
      dispatch(fetchPoolDetail(idOrCode));
    } catch (err) {
      setActionStatus({ loading: false, ok: '', err: err.message });
    }
  };

  const otherParticipants = participants.filter(
    (p) => !p.isCreator && String(p.userId) !== String(pool.creatorId)
  );

  const openCancelModal = () => {
    setSelectedRemoveParticipantId(otherParticipants[0]?._id || '');
    setCancelModalOpen(true);
  };

  const handleCancelWithPerson = async () => {
    const targetId = selectedRemoveParticipantId || otherParticipants[0]?._id;
    if (!targetId) return;
    setActionStatus({ loading: true, ok: '', err: '' });
    try {
      await apiClient.post(`/pools/${pool._id}/participants/${targetId}/remove`);
      setCancelModalOpen(false);
      setActionStatus({
        loading: false,
        ok: 'Cancelled with the partner. Your pool is open again for someone else.',
        err: '',
      });
      dispatch(fetchPoolDetail(idOrCode));
    } catch (err) {
      setActionStatus({ loading: false, ok: '', err: err.message });
    }
  };

  const handleDeletePoolCompletely = async () => {
    setActionStatus({ loading: true, ok: '', err: '' });
    try {
      await apiClient.delete(`/pools/${pool._id}`);
      setCancelModalOpen(false);
      navigate('/my-splits');
    } catch (err) {
      setActionStatus({ loading: false, ok: '', err: err.message });
    }
  };

  const handleLeavePool = async () => {
    setActionStatus({ loading: true, ok: '', err: '' });
    try {
      await apiClient.post(`/pools/${pool._id}/leave`);
      setCancelModalOpen(false);
      setActionStatus({
        loading: false,
        ok: 'You left this split. The pool is now open for someone else.',
        err: '',
      });
      dispatch(fetchPoolDetail(idOrCode));
    } catch (err) {
      setActionStatus({ loading: false, ok: '', err: err.message });
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/feed"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Live Feed
        </Link>
        <button
          type="button"
          onClick={copyShareLink}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Link Copied' : `Share Code: ${pool.shareCode}`}
        </button>
      </div>

      {actionStatus.ok ? (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          {actionStatus.ok}
        </div>
      ) : null}
      {actionStatus.err ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          {actionStatus.err}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-6 rounded-3xl border border-slate-200 bg-white p-7 shadow-card lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryBadge slug={pool.categorySlug} />
            <StatusPill tone="info">{pool.status}</StatusPill>
            {pool.offer?.offerType ? <StatusPill tone="success">{pool.offer.offerType}</StatusPill> : null}
            {pool.offer?.verificationStatus === 'PENDING_REVIEW' ? (
              <StatusPill tone="warning">Community Requirement • Offer Unverified</StatusPill>
            ) : null}
          </div>

          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{pool.title}</h1>
            <p className="mt-1 text-sm text-slate-600">
              {pool.retailer} • {pool.mallOrVenue ? `${pool.mallOrVenue}, ` : ''}
              {pool.city}
            </p>
            {pool.description ? <p className="mt-3 text-sm text-slate-600">{pool.description}</p> : null}
          </div>

          {/* Participants & Pricing */}
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Users className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              Participants ({pool.currentParticipants}/{pool.maxParticipants})
            </h2>
            <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-100">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Participant</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Original</th>
                    <th className="px-4 py-2.5 text-right">Est. Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {participants.map((p, idx) => {
                    const row = previewPricing?.breakdown?.find(
                      (b) => String(b.participantKey) === String(p._id || p.userId)
                    );
                    const payable = p.pricingSnapshot?.payablePaise ?? row?.payablePaise ?? p.originalValuePaise;
                    return (
                      <tr key={p._id || idx}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {p.isCreator ? 'Host' : `Participant ${idx + 1}`}
                        </td>
                        <td className="px-4 py-3">
                          <StatusPill tone="neutral">{p.status}</StatusPill>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                          {formatINR(p.originalValuePaise * (p.quantity || 1), { showPaise: true })}
                        </td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-indigo-700">
                          {formatINR(payable, { showPaise: true })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {alreadyJoined && !isAdmin ? (
            <PoolChatBox
              poolId={pool._id}
              currentUserId={user.id}
              participantCount={participants.length}
              poolStatus={pool.status}
            />
          ) : null}

          {events.length > 0 ? (
            <div>
              <h2 className="text-sm font-bold text-slate-900">Pool Event Timeline</h2>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
                {events.map((ev) => (
                  <li key={ev._id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                    <span className="font-mono font-semibold text-slate-800">{ev.eventType}</span>
                    <span>{new Date(ev.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>

        {/* Actions Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          {isAdmin ? (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <h2 className="text-base font-bold text-slate-900">Admin Moderation</h2>
              <p className="text-sm text-slate-600">
                Admin accounts can only view and remove splits. Participants will be notified if you
                remove this split.
              </p>
              <button
                type="button"
                disabled={actionStatus.loading}
                onClick={async () => {
                  const ok = window.confirm(
                    `Remove split "${pool.title}" (${pool.shareCode})?`
                  );
                  if (!ok) return;
                  setActionStatus({ loading: true, ok: '', err: '' });
                  try {
                    await apiClient.delete(`/admin/pools/${pool._id}`);
                    navigate('/admin/splits');
                  } catch (err) {
                    setActionStatus({
                      loading: false,
                      ok: '',
                      err: err.message || 'Failed to remove split',
                    });
                  }
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {actionStatus.loading ? 'Removing…' : 'Remove Split'}
              </button>
              <Link
                to="/admin/splits"
                className="inline-flex w-full items-center justify-center rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Back to Manage Splits
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
              <h2 className="text-base font-bold text-slate-900">Join This Split</h2>
            {!user ? (
              <div className="mt-3 space-y-3 text-sm text-slate-600">
                <p>Sign in to reserve a slot and lock in your proportional savings.</p>
                <Link
                  to="/login"
                  className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Sign In to Join
                </Link>
              </div>
            ) : alreadyJoined ? (
              <div className="mt-3 space-y-3">
                <p className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800">
                  You are already participating in this pool.
                </p>
                {!isCreator && ['OPEN', 'FULL'].includes(pool.status) ? (
                  <button
                    type="button"
                    onClick={openCancelModal}
                    disabled={actionStatus.loading}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Cancel Split
                  </button>
                ) : null}
              </div>
            ) : pool.status !== 'OPEN' ? (
              <p className="mt-3 text-sm text-slate-600">
                This pool is currently <strong>{pool.status}</strong> and not accepting new joins.
              </p>
            ) : (
              <form onSubmit={handleJoin} className="mt-4 space-y-3">
                {products.length > 0 ? (
                  <div className="flex gap-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setJoinMode('custom')}
                      className={`rounded-lg px-2.5 py-1 font-semibold ${
                        joinMode === 'custom'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      My Requirement
                    </button>
                    <button
                      type="button"
                      onClick={() => setJoinMode('catalog')}
                      className={`rounded-lg px-2.5 py-1 font-semibold ${
                        joinMode === 'catalog'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      Catalog Item
                    </button>
                  </div>
                ) : null}

                {joinMode === 'catalog' && products.length > 0 ? (
                  <select
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                  >
                    {products.map((prod) => (
                      <option key={prod._id} value={prod._id}>
                        {prod.title} — {formatINR(prod.pricePaise)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      required
                      placeholder={`Your ${pool.categorySlug} item / ticket name`}
                      value={customJoin.title}
                      onChange={(e) => setCustomJoin({ ...customJoin, title: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      required
                      placeholder="Your item price (₹)"
                      value={customJoin.priceRupees}
                      onChange={(e) =>
                        setCustomJoin({ ...customJoin, priceRupees: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={actionStatus.loading}
                  className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-sm font-bold text-white hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50"
                >
                  {actionStatus.loading ? 'Joining…' : 'Join Split'}
                </button>
              </form>
            )}
          </div>
          )}

          {canPayShare ? (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-6 shadow-card">
              <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">
                Payment Required (Test Mode)
              </p>
              <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                {formatINR(myParticipation.pricingSnapshot.payablePaise, { showPaise: true })}
              </p>
              <button
                type="button"
                onClick={handlePayShare}
                disabled={actionStatus.loading}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:from-indigo-700 hover:to-purple-700 disabled:opacity-60"
              >
                <CreditCard className="h-4 w-4" aria-hidden="true" />
                {actionStatus.loading ? 'Opening Checkout…' : 'Pay My Share'}
              </button>
              <p className="mt-2 text-[11px] text-slate-600">
                Amount is locked server-side and verified via HMAC + webhook.
              </p>
            </div>
          ) : null}

          {isCreator && !isAdmin && ['OPEN', 'FULL'].includes(pool.status) ? (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Host Controls
              </p>
              <button
                type="button"
                onClick={handleLock}
                disabled={actionStatus.loading}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Lock Pool & Snapshot Prices
              </button>
              <button
                type="button"
                onClick={openCancelModal}
                disabled={actionStatus.loading}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100"
              >
                <XCircle className="h-4 w-4" aria-hidden="true" />
                Cancel Pool
              </button>
            </div>
          ) : null}
        </aside>
      </div>

      {cancelModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-pool-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            {isCreator ? (
              otherParticipants.length === 0 ? (
                <>
                  <h2 id="cancel-pool-modal-title" className="text-lg font-bold text-slate-900">
                    Confirm delete from pool
                  </h2>
                  <p className="text-sm text-slate-600">
                    No one else has joined this pool yet. Confirming will permanently delete this
                    pool.
                  </p>
                  <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                    <button
                      type="button"
                      disabled={actionStatus.loading}
                      onClick={() => setCancelModalOpen(false)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Keep Pool
                    </button>
                    <button
                      type="button"
                      disabled={actionStatus.loading}
                      onClick={handleDeletePoolCompletely}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      {actionStatus.loading ? 'Deleting…' : 'Confirm Delete'}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h2 id="cancel-pool-modal-title" className="text-lg font-bold text-slate-900">
                    How would you like to cancel?
                  </h2>
                  <p className="text-sm text-slate-600">
                    Choose whether to cancel only with the joined partner or delete the pool
                    completely.
                  </p>

                  {otherParticipants.length > 1 ? (
                    <label className="block text-xs font-semibold text-slate-700">
                      Select partner to remove
                      <select
                        value={selectedRemoveParticipantId}
                        onChange={(e) => setSelectedRemoveParticipantId(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                      >
                        {otherParticipants.map((p, idx) => (
                          <option key={p._id} value={p._id}>
                            Participant {idx + 1} — {formatINR((p.originalValuePaise || 0) * (p.quantity || 1))}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={actionStatus.loading}
                      onClick={handleCancelWithPerson}
                      className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left transition hover:bg-amber-100 disabled:opacity-50"
                    >
                      <span className="block text-sm font-bold text-amber-900">
                        1. Cancel with the person
                      </span>
                      <span className="block text-xs text-amber-800">
                        Remove the joined partner and keep your pool open for someone else.
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={actionStatus.loading}
                      onClick={handleDeletePoolCompletely}
                      className="w-full rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-left transition hover:bg-rose-100 disabled:opacity-50"
                    >
                      <span className="block text-sm font-bold text-rose-900">
                        2. Completely from the pool
                      </span>
                      <span className="block text-xs text-rose-800">
                        Delete this pool completely for everyone and notify participants.
                      </span>
                    </button>
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      disabled={actionStatus.loading}
                      onClick={() => setCancelModalOpen(false)}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Go Back
                    </button>
                  </div>
                </>
              )
            ) : (
              <>
                <h2 id="cancel-pool-modal-title" className="text-lg font-bold text-slate-900">
                  Cancel your split?
                </h2>
                <p className="text-sm text-slate-600">
                  Cancel with the host and leave this pool. Your slot will reopen for someone else.
                  Only the pool creator can delete the entire pool.
                </p>
                <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={actionStatus.loading}
                    onClick={() => setCancelModalOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Keep Split
                  </button>
                  <button
                    type="button"
                    disabled={actionStatus.loading}
                    onClick={handleLeavePool}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {actionStatus.loading ? 'Leaving…' : 'Cancel with Host'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
