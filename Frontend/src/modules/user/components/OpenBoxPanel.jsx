import React, { useEffect, useState } from 'react';
import { Check, Loader2, PackageCheck, RotateCcw, Upload, X } from 'lucide-react';
import useOpenBox from '../../../hooks/useOpenBox';
import openBoxService, { CLAIM_LABELS, OPEN_BOX_REASONS, REFUND_LABELS, errorMessage, money, uploadOpenBoxImage } from '../../../services/openBoxService';
import { getImageUrl } from '../../../utils/imageUtils';

const MAX_IMAGES = 4;
const REFUND_STYLE = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  PROCESSING: 'bg-blue-50 text-blue-800 border-blue-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  FAILED: 'bg-rose-50 text-rose-800 border-rose-200',
};

const OpenBoxPanel = ({ orderId, onChange }) => {
  const { state, inspection, busy, error, setError, run } = useOpenBox(openBoxService.user, orderId);
  const [returning, setReturning] = useState(false);
  const [picked, setPicked] = useState({}); // orderItemId -> { quantity, reason, note, images }
  const [uploading, setUploading] = useState('');

  const status = inspection?.status;
  useEffect(() => {
    if (status) onChange?.(status);
    if (status !== 'AWAITING_CUSTOMER') setReturning(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (!state?.enabled) return null;

  const update = (id, patch) => setPicked((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const toggle = (item) => setPicked((prev) => {
    const next = { ...prev };
    if (next[item.orderItemId]) delete next[item.orderItemId];
    else next[item.orderItemId] = { quantity: item.quantity, reason: '', note: '', images: [] };
    return next;
  });

  const addImage = async (id, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(id);
    setError('');
    try {
      const url = await uploadOpenBoxImage(file);
      setPicked((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], images: [...prev[id].images, url].slice(0, MAX_IMAGES) } } : prev));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading('');
    }
  };

  const accept = () => {
    if (window.confirm('Accept all products? You cannot change this afterwards.')) run(() => openBoxService.user.post(orderId, 'accept'));
  };

  const submit = () => {
    const items = Object.entries(picked).map(([orderItemId, p]) => ({ orderItemId, ...p }));
    if (!items.length) return setError('Select at least one product to return.');
    if (items.some((i) => !i.reason)) return setError('Select a reason for every product you are returning.');
    if (items.some((i) => i.reason === 'OTHER' && !i.note.trim())) return setError('Please describe the issue.');
    if (!window.confirm('Send the return request? You cannot change this afterwards.')) return undefined;
    return run(() => openBoxService.user.post(orderId, 'return', { items }));
  };

  const card = 'bg-white rounded-2xl p-4 md:p-5 border border-orange-200 shadow-xs flex flex-col gap-3';
  const title = (text) => (
    <div className="flex items-center gap-2">
      <PackageCheck size={18} className="text-[#ea580c] shrink-0" />
      <h3 className="text-[13px] md:text-sm font-extrabold text-slate-900 m-0">{text}</h3>
    </div>
  );
  const alert = error && <p role="alert" className="text-[12px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 m-0">{error}</p>;

  if (!inspection) {
    return (
      <div className={card}>
        {title('Open box delivery')}
        <p className="text-[12px] text-slate-600 m-0">You can check your products at the door before accepting them.</p>
      </div>
    );
  }

  if (status === 'AWAITING_CUSTOMER') {
    return (
      <div className={card}>
        {title('Your order has arrived')}
        <p className="text-[12px] text-slate-600 m-0">Please check your products before accepting delivery.</p>

        <div className="flex flex-col gap-2">
          {inspection.items.map((item) => {
            const p = picked[item.orderItemId];
            return (
              <div key={item.orderItemId} className={`rounded-xl border p-3 ${p && returning ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'}`}>
                <label className="flex items-center gap-3">
                  {returning && (
                    <input type="checkbox" aria-label={`Return ${item.name}`} checked={Boolean(p)} disabled={!item.eligible || busy} onChange={() => toggle(item)} className="w-4 h-4 accent-rose-600" />
                  )}
                  <img src={getImageUrl(item.image, item.name)} alt="" className="w-11 h-11 rounded-lg object-contain border border-slate-100 bg-white" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-bold text-slate-900 truncate">{item.name}</span>
                    <span className="block text-[11px] text-slate-500">
                      {item.variantTitle ? `${item.variantTitle} · ` : ''}{item.quantity} x {money(item.price)}
                      {!item.eligible && ' · Cannot be returned at delivery'}
                    </span>
                  </span>
                </label>

                {returning && p && (
                  <div className="mt-3 flex flex-col gap-2">
                    <div className="flex gap-2">
                      <select aria-label={`Quantity of ${item.name}`} value={p.quantity} onChange={(e) => update(item.orderItemId, { quantity: Number(e.target.value) })} className="border border-slate-300 rounded-lg px-2 py-2 text-[12px] bg-white">
                        {Array.from({ length: item.quantity }, (_, i) => i + 1).map((n) => <option key={n} value={n}>Qty {n}</option>)}
                      </select>
                      <select aria-label={`Reason for ${item.name}`} value={p.reason} onChange={(e) => update(item.orderItemId, { reason: e.target.value })} className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-2 text-[12px] bg-white">
                        <option value="">Select reason</option>
                        {Object.entries(OPEN_BOX_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </div>
                    {p.reason === 'MISSING' && inspection.missingClaimMode !== 'AUTO' && (
                      <p className="text-[11px] text-slate-600 m-0">Missing products are refunded only after our team approves the claim.{inspection.paymentMethod === 'COD' && ' Please pay for them now; an approved refund goes to your wallet.'}</p>
                    )}
                    <input aria-label={`Note for ${item.name}`} value={p.note} maxLength={300} onChange={(e) => update(item.orderItemId, { note: e.target.value })} placeholder={p.reason === 'OTHER' ? 'Describe the issue (required)' : 'Add a note (optional)'} className="border border-slate-300 rounded-lg px-3 py-2 text-[12px]" />
                    <div className="flex flex-wrap items-center gap-2">
                      {p.images.map((src) => (
                        <span key={src} className="relative w-12 h-12">
                          <img src={getImageUrl(src)} alt="Issue" className="w-full h-full rounded-lg object-cover border border-slate-200" />
                          <button type="button" aria-label="Remove photo" onClick={() => update(item.orderItemId, { images: p.images.filter((i) => i !== src) })} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-800 text-white border-none p-0 flex items-center justify-center cursor-pointer"><X size={11} /></button>
                        </span>
                      ))}
                      {p.images.length < MAX_IMAGES && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#ea580c] border border-dashed border-orange-300 rounded-lg px-3 py-2 cursor-pointer">
                          {uploading === String(item.orderItemId) ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Add photo
                          <input type="file" accept="image/*" disabled={Boolean(uploading)} onChange={(e) => addImage(String(item.orderItemId), e)} className="hidden" />
                        </label>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {alert}
        {returning ? (
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => { setReturning(false); setPicked({}); setError(''); }} className="flex-1 py-3 rounded-xl border border-slate-300 bg-white text-slate-700 text-[13px] font-bold cursor-pointer">Back</button>
            <button type="button" disabled={busy || Boolean(uploading)} onClick={submit} className="flex-1 py-3 rounded-xl border-none bg-rose-600 text-white text-[13px] font-bold cursor-pointer disabled:opacity-60">{busy ? 'Sending...' : 'Submit Return'}</button>
          </div>
        ) : (
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => setReturning(true)} className="flex-1 py-3 rounded-xl border border-rose-300 bg-white text-rose-700 text-[13px] font-bold cursor-pointer flex items-center justify-center gap-1.5"><RotateCcw size={15} /> Return Product</button>
            <button type="button" disabled={busy} onClick={accept} className="flex-1 py-3 rounded-xl border-none bg-emerald-600 text-white text-[13px] font-bold cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"><Check size={15} /> {busy ? 'Saving...' : 'Accept Order'}</button>
          </div>
        )}
      </div>
    );
  }

  const rejected = inspection.items.filter((i) => i.rejectedQty > 0);
  const claim = inspection.missingClaim || {};
  const cod = inspection.paymentMethod === 'COD';
  return (
    <div className={card}>
      {title(!inspection.hasReturns ? 'You accepted this order' : inspection.isFullReturn ? 'Order returned at delivery' : 'Some products returned at delivery')}
      {status === 'ACCEPTED' && <p className="text-[12px] text-slate-600 m-0">Share the delivery OTP with the captain to finish.</p>}
      {status === 'RETURN_REQUESTED' && <p className="text-[12px] text-slate-600 m-0">Please hand the rejected products to the captain.</p>}
      {status === 'COLLECTED' && <p className="text-[12px] text-slate-600 m-0">Return picked up by the captain.{!inspection.isFullReturn && ' Share the delivery OTP to receive the other products.'}</p>}
      {rejected.map((i) => (
        <div key={i.orderItemId} className="flex justify-between gap-3 text-[12px]">
          <span className="text-slate-700">{i.name} x{i.rejectedQty} <span className="text-slate-400">({OPEN_BOX_REASONS[i.reason]})</span></span>
          <span className="font-bold text-slate-900 shrink-0">{money(i.refundAmount)}</span>
        </div>
      ))}
      {inspection.feesReversed > 0 && (
        <div className="flex justify-between text-[12px]"><span className="text-slate-700">Delivery and other fees</span><span className="font-bold">{money(inspection.feesReversed)}</span></div>
      )}
      {inspection.hasReturns && cod && status !== 'COMPLETED' && (
        <p className="text-[13px] font-extrabold text-slate-900 m-0 pt-2 border-t border-slate-100">Pay the captain: {money(inspection.payable)}</p>
      )}
      {CLAIM_LABELS[claim.status] && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[12px] text-slate-700">
          <span className="font-extrabold">Missing product: {CLAIM_LABELS[claim.status]}</span>
          <span className="block mt-0.5">
            {claim.status === 'PENDING' ? `We are checking your claim of ${money(claim.amount)}.` : claim.decisionNote}
          </span>
        </div>
      )}
      {[inspection.refund, inspection.missingRefund].map((refund, index) => REFUND_STYLE[refund?.status] && (
        <div key={index} className={`rounded-xl border px-3 py-2 text-[12px] ${REFUND_STYLE[refund.status]}`}>
          <span className="font-extrabold">{REFUND_LABELS[refund.status]}: {money(refund.amount)}{index === 1 && ' (missing product)'}</span>
          <span className="block mt-0.5">
            {refund.status === 'FAILED' ? 'We could not complete this refund yet. Our team will retry it.' : refund.method === 'WALLET' ? 'To your Sathi Seller Wallet' : 'To your original payment method'}
          </span>
        </div>
      ))}
      {alert}
    </div>
  );
};

export default OpenBoxPanel;
