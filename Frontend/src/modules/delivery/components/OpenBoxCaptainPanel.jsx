import React, { useEffect, useState } from 'react';
import { Camera, Loader2, PackageOpen } from 'lucide-react';
import useOpenBox from '../../../hooks/useOpenBox';
import openBoxService, { OPEN_BOX_REASONS, errorMessage, money, uploadOpenBoxImage } from '../../../services/openBoxService';
import { captainService } from '../../../services/authService';
import { getImageUrl } from '../../../utils/imageUtils';

const api = openBoxService.captain;

const OpenBoxCaptainPanel = ({ orderId, onPayable, onCompleted }) => {
  const { state, inspection, busy, error, setError, run } = useOpenBox(api, orderId);
  const [photo, setPhoto] = useState('');
  const [uploading, setUploading] = useState(false);
  const [otp, setOtp] = useState('');
  const [missing, setMissing] = useState(null); // captain's answer: is the product really missing?
  const [otpOk, setOtpOk] = useState(false);

  const status = inspection?.status;
  // Each step needs its own photo
  useEffect(() => { setPhoto(''); }, [status]);
  useEffect(() => {
    if (inspection) onPayable?.(inspection.payable);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspection?.payable]);
  useEffect(() => {
    if (status === 'COMPLETED') onCompleted?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (!state?.enabled) {
    return error ? <p role="alert" className="text-xs font-bold text-rose-700 m-0">{error}</p> : null;
  }

  const takePhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      setPhoto(await uploadOpenBoxImage(file));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const act = (action, body) => run(() => api.post(orderId, action, body));
  const verifyOtp = () => run(async () => {
    const res = await captainService.verifyDeliveryOtp(orderId, otp);
    setOtpOk(true);
    return { message: res?.message };
  });
  const dispute = () => {
    const note = window.prompt('Describe the problem for the admin');
    if (note?.trim()) act('dispute', { note });
  };

  const otpVerified = otpOk || state.order?.deliveryOtpVerified;
  const hasClaim = inspection?.missingClaim?.status === 'PENDING';
  const disputed = inspection?.dispute?.status === 'OPEN';
  const items = inspection?.items || state.order?.items || [];
  const main = 'w-full py-3.5 rounded-2xl border-none text-white font-bold text-xs cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2';
  const spinner = busy && <Loader2 size={15} className="animate-spin" />;

  const photoBox = (label) => (
    <label className="flex items-center gap-3 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/50 p-3 cursor-pointer">
      {photo ? <img src={getImageUrl(photo)} alt="Proof" className="w-14 h-14 rounded-lg object-cover" /> : uploading ? <Loader2 size={20} className="animate-spin text-emerald-700" /> : <Camera size={20} className="text-emerald-700" />}
      <span className="text-xs font-bold text-emerald-900">{photo ? 'Retake photo' : label}</span>
      <input type="file" accept="image/*" capture="environment" aria-label={label} disabled={uploading || busy} onChange={takePhoto} className="hidden" />
    </label>
  );

  const hint = {
    AWAITING_CUSTOMER: 'Let the customer check the products. This screen updates by itself.',
    ACCEPTED: 'Customer accepted all products.',
    RETURN_REQUESTED: 'Customer rejected the products marked below. Collect them and take a photo.',
    COLLECTED: inspection?.isFullReturn ? 'All products collected. Finish the order and take them back to the store.' : 'Hand over the accepted products and finish delivery.',
    COMPLETED: 'Completed.',
  }[status] || 'The customer will check the products before accepting them.';

  return (
    <section aria-label="Open Box Delivery" className="rounded-2xl border-2 border-orange-300 bg-orange-50/60 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <PackageOpen size={18} className="text-[#ea580c]" />
        <h3 className="m-0 text-sm font-extrabold text-slate-900">Open Box Delivery</h3>
      </div>
      <p className="m-0 text-xs text-slate-700">{hint}</p>

      <ul className="m-0 p-0 list-none space-y-1.5">
        {items.map((i) => (
          <li key={i.orderItemId} className="bg-white rounded-xl border border-slate-200 px-3 py-2 text-xs">
            <div className="flex justify-between gap-2">
              <span className="font-bold text-slate-900">{i.name} x{i.quantity}</span>
              <span className={`shrink-0 font-bold ${i.rejectedQty > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                {i.rejectedQty > 0 ? `Return ${i.rejectedQty}` : ['ACCEPTED', 'RETURN_REQUESTED', 'COLLECTED', 'COMPLETED'].includes(status) ? 'Accepted' : i.eligible ? 'Needs check' : 'No inspection'}
              </span>
            </div>
            {i.rejectedQty > 0 && <p className="m-0 mt-1 text-slate-600">{OPEN_BOX_REASONS[i.reason]}{i.note ? `: ${i.note}` : ''}</p>}
            {i.images?.length > 0 && (
              <div className="flex gap-1.5 mt-1.5">{i.images.map((src) => <a key={src} href={getImageUrl(src)} target="_blank" rel="noopener noreferrer"><img src={getImageUrl(src)} alt="Issue" className="w-10 h-10 rounded-lg object-cover" /></a>)}</div>
            )}
          </li>
        ))}
      </ul>

      {inspection && inspection.paymentMethod === 'COD' && ['ACCEPTED', 'RETURN_REQUESTED', 'COLLECTED'].includes(status) && (
        <p className="m-0 text-sm font-extrabold text-amber-900">Collect cash: {money(inspection.payable)}</p>
      )}
      {disputed && <p className="m-0 text-xs font-bold text-rose-700">Under dispute: wait for the admin decision.</p>}
      {error && <p role="alert" className="m-0 text-xs font-bold text-rose-700">{error}</p>}

      {!inspection && (
        <button type="button" disabled={busy} onClick={() => act('reached')} className={`${main} bg-[#ea580c]`}>{spinner} Reached Customer Location</button>
      )}

      {status === 'RETURN_REQUESTED' && !disputed && (
        <>
          {hasClaim && (
            <fieldset className="m-0 p-3 rounded-xl border border-slate-300 bg-white text-xs space-y-1.5">
              <legend className="font-bold px-1">Is the product really missing?</legend>
              <label className="flex items-center gap-2"><input type="radio" name="missing" checked={missing === true} onChange={() => setMissing(true)} /> Yes, it is missing</label>
              <label className="flex items-center gap-2"><input type="radio" name="missing" checked={missing === false} onChange={() => setMissing(false)} /> No, it was in the package</label>
              <p className="m-0 text-slate-500">Your answer and photo go to the admin, who decides the claim.</p>
            </fieldset>
          )}
          {photoBox('Photo of returned products')}
          <button type="button" disabled={busy || uploading || !photo || (hasClaim && missing === null)} onClick={() => act('collect', { proofUrl: photo, ...(hasClaim ? { missingConfirmed: missing } : {}) })} className={`${main} bg-rose-600`}>{spinner} Confirm Products Collected</button>
        </>
      )}

      {(status === 'ACCEPTED' || (status === 'COLLECTED' && !inspection.isFullReturn)) && (otpVerified ? (
        <>
          {photoBox('Photo of delivered products')}
          <button type="button" disabled={busy || uploading || !photo} onClick={() => act('complete', { proofUrl: photo })} className={`${main} bg-emerald-800`}>{spinner} Complete Delivery</button>
        </>
      ) : (
        <div className="flex gap-2">
          <input aria-label="Delivery OTP" inputMode="numeric" maxLength={4} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} placeholder="Delivery OTP" className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3 text-sm font-bold tracking-widest" />
          <button type="button" disabled={busy || otp.length < 4} onClick={verifyOtp} className="px-5 py-3 rounded-xl border-none bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50">Verify OTP</button>
        </div>
      ))}

      {status === 'COLLECTED' && inspection.isFullReturn && (
        <button type="button" disabled={busy} onClick={() => act('complete', {})} className={`${main} bg-emerald-800`}>{spinner} Finish and Return to Store</button>
      )}

      {['AWAITING_CUSTOMER', 'RETURN_REQUESTED'].includes(status) && !disputed && (
        <button type="button" disabled={busy} onClick={dispute} className="w-full py-2 border-none bg-transparent text-xs font-bold text-slate-600 underline cursor-pointer">Report a problem to admin</button>
      )}
    </section>
  );
};

export default OpenBoxCaptainPanel;
