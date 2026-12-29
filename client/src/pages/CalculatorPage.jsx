import { useMemo, useState } from 'react';
import { Plus, Trash2, Calculator, Server, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  OFFER_TYPES,
  calculatePoolPricing,
  formatINR,
  rupeesToPaise,
} from '@cobuy/shared';
import { apiClient } from '../services/api.js';
import { StatusPill } from '../components/ui/StatusPill.jsx';

const INITIAL_PARTICIPANTS = [
  { id: 1, label: 'Customer 1', priceRupees: '2500' },
  { id: 2, label: 'Customer 2', priceRupees: '1500' },
];

export function CalculatorPage() {
  const [offerType, setOfferType] = useState(OFFER_TYPES.ONE_PLUS_ONE);
  const [discountPercent, setDiscountPercent] = useState('20');
  const [flatDiscountRupees, setFlatDiscountRupees] = useState('500');
  const [taxRupees, setTaxRupees] = useState('0');
  const [shippingRupees, setShippingRupees] = useState('0');
  const [platformFeeRupees, setPlatformFeeRupees] = useState('0');
  const [participants, setParticipants] = useState(INITIAL_PARTICIPANTS);
  const [serverCheck, setServerCheck] = useState({ state: 'idle', message: '' });

  const safeRupeesToPaise = (val) => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return 0;
    return rupeesToPaise(n);
  };

  const payload = useMemo(
    () => ({
      offerType,
      discountPercent: Math.min(100, Math.max(0, Number(discountPercent) || 0)),
      flatDiscountPaise: safeRupeesToPaise(flatDiscountRupees),
      taxPaise: safeRupeesToPaise(taxRupees),
      shippingPaise: safeRupeesToPaise(shippingRupees),
      platformFeePaise: safeRupeesToPaise(platformFeeRupees),
      items: participants.map((p, idx) => ({
        participantKey: `p-${p.id}`,
        label: p.label.trim() || `Customer ${idx + 1}`,
        originalValuePaise: safeRupeesToPaise(p.priceRupees),
      })),
    }),
    [offerType, discountPercent, flatDiscountRupees, taxRupees, shippingRupees, platformFeeRupees, participants]
  );

  const result = useMemo(() => calculatePoolPricing(payload), [payload]);

  const addParticipant = () => {
    const nextId = participants.length > 0 ? Math.max(...participants.map((p) => p.id)) + 1 : 1;
    setParticipants((prev) => [
      ...prev,
      { id: nextId, label: `Customer ${prev.length + 1}`, priceRupees: '1000' },
    ]);
    setServerCheck({ state: 'idle', message: '' });
  };

  const removeParticipant = (id) => {
    if (participants.length <= 1) return;
    setParticipants((prev) => prev.filter((p) => p.id !== id));
    setServerCheck({ state: 'idle', message: '' });
  };

  const updateParticipant = (id, field, value) => {
    setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: value } : p)));
    setServerCheck({ state: 'idle', message: '' });
  };

  const verifyWithServer = async () => {
    setServerCheck({ state: 'loading', message: 'Verifying with backend pricing engine…' });
    try {
      const response = await apiClient.post('/meta/pricing/preview', payload);
      const match = response.data.data.poolPayablePaise === result.poolPayablePaise;
      setServerCheck({
        state: match ? 'verified' : 'mismatch',
        message: match
          ? `Server verified: ${formatINR(response.data.data.poolPayablePaise, { showPaise: true })} total payable (exact integer-paise match).`
          : 'Server total differs from preview; backend value is authoritative.',
      });
    } catch (err) {
      setServerCheck({
        state: 'error',
        message: err.message || 'Server unreachable. Local preview remains active.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <StatusPill tone="info">Integer-Paise Proportional Engine</StatusPill>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900">
            1+1 & BOGO Deal Calculator
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Each participant pays proportionally to their original eligible item value:{' '}
            <span className="font-mono text-xs text-slate-800">
              Individual Payable = Pool Payable × (Individual Value / Total Original Value)
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={verifyWithServer}
          disabled={serverCheck.state === 'loading'}
          className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-60"
        >
          <Server className="h-4 w-4" aria-hidden="true" />
          Verify via API
        </button>
      </div>

      {serverCheck.state !== 'idle' ? (
        <div
          className={`mb-6 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            serverCheck.state === 'verified'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : serverCheck.state === 'error' || serverCheck.state === 'mismatch'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : 'border-indigo-200 bg-indigo-50 text-indigo-800'
          }`}
        >
          {serverCheck.state === 'verified' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{serverCheck.message}</span>
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Inputs */}
        <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card lg:col-span-5">
          <div>
            <label htmlFor="offer-type" className="block text-sm font-semibold text-slate-800">
              Offer Model
            </label>
            <select
              id="offer-type"
              value={offerType}
              onChange={(e) => setOfferType(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-100"
            >
              <option value={OFFER_TYPES.ONE_PLUS_ONE}>1+1 (Lowest item free per pair)</option>
              <option value={OFFER_TYPES.BUY_1_GET_1}>Buy 1 Get 1 (BOGO)</option>
              <option value={OFFER_TYPES.BUY_2_GET_1}>Buy 2 Get 1 (Lowest free per trio)</option>
              <option value={OFFER_TYPES.PERCENTAGE_DISCOUNT}>Percentage Discount</option>
              <option value={OFFER_TYPES.FLAT_DISCOUNT}>Flat Discount</option>
              <option value={OFFER_TYPES.THEATER_PROMO}>Movie Theater BOGO Promo</option>
            </select>
          </div>

          {offerType === OFFER_TYPES.PERCENTAGE_DISCOUNT ? (
            <div>
              <label htmlFor="discount-pct" className="block text-sm font-semibold text-slate-800">
                Discount Percentage (%)
              </label>
              <input
                id="discount-pct"
                type="number"
                min="0"
                max="100"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
          ) : null}

          {offerType === OFFER_TYPES.FLAT_DISCOUNT ? (
            <div>
              <label htmlFor="flat-discount" className="block text-sm font-semibold text-slate-800">
                Flat Discount (₹)
              </label>
              <input
                id="flat-discount"
                type="number"
                min="0"
                value={flatDiscountRupees}
                onChange={(e) => setFlatDiscountRupees(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                Participant Item Values ({participants.length})
              </h2>
              <button
                type="button"
                onClick={addParticipant}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Participant
              </button>
            </div>

            <div className="space-y-2.5">
              {participants.map((p, idx) => (
                <div key={p.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={p.label}
                    onChange={(e) => updateParticipant(p.id, 'label', e.target.value)}
                    aria-label={`Participant ${idx + 1} name`}
                    className="w-1/2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:bg-white"
                  />
                  <div className="relative flex-1">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                      ₹
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={p.priceRupees}
                      onChange={(e) => updateParticipant(p.id, 'priceRupees', e.target.value)}
                      aria-label={`Participant ${idx + 1} item value`}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-7 pr-3 text-sm tabular-nums outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeParticipant(p.id)}
                    disabled={participants.length <= 1}
                    aria-label={`Remove ${p.label}`}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
            <div>
              <label htmlFor="tax" className="block text-xs font-medium text-slate-600">
                Taxes (₹)
              </label>
              <input
                id="tax"
                type="number"
                min="0"
                value={taxRupees}
                onChange={(e) => setTaxRupees(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="shipping" className="block text-xs font-medium text-slate-600">
                Shipping (₹)
              </label>
              <input
                id="shipping"
                type="number"
                min="0"
                value={shippingRupees}
                onChange={(e) => setShippingRupees(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="fees" className="block text-xs font-medium text-slate-600">
                Fees (₹)
              </label>
              <input
                id="fees"
                type="number"
                min="0"
                value={platformFeeRupees}
                onChange={(e) => setPlatformFeeRupees(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
        </section>

        {/* Breakdown */}
        <section className="space-y-6 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total Original Value
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900">
                {formatINR(result.totalOriginalPaise, { showPaise: true })}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                Total Discount
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums text-emerald-700">
                {formatINR(result.totalDiscountPaise, { showPaise: true })}
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-indigo-600 to-purple-600 p-5 text-white shadow-card">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-100">
                Total Pool Payable
              </p>
              <p className="mt-2 text-2xl font-extrabold tabular-nums">
                {formatINR(result.poolPayablePaise, { showPaise: true })}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900">Allocation Breakdown</h2>
              </div>
              <span className="text-xs text-slate-500">Largest-remainder paise reconciliation</span>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Participant</th>
                    <th className="px-4 py-3 text-right">Original</th>
                    <th className="px-4 py-3 text-right">Share</th>
                    <th className="px-4 py-3 text-right">Savings</th>
                    <th className="px-5 py-3 text-right">Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.breakdown.map((row) => (
                    <tr key={row.participantKey} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5 font-semibold text-slate-900">{row.label}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-600">
                        {formatINR(row.originalValuePaise, { showPaise: true })}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-600">
                        {row.sharePercent.toFixed(2)}%
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold tabular-nums text-emerald-700">
                        -{formatINR(row.savingsPaise, { showPaise: true })}
                      </td>
                      <td className="px-5 py-3.5 text-right font-bold tabular-nums text-indigo-700">
                        {formatINR(row.payablePaise, { showPaise: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
