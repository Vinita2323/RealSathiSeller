import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Drawer } from '../components/AdminUIComponents';
import openBoxService, { CLAIM_LABELS, OPEN_BOX_REASONS, OPEN_BOX_STATUS_LABELS, REFUND_LABELS, errorMessage, money } from '../../../services/openBoxService';
import { getImageUrl } from '../../../utils/imageUtils';

const EMPTY = { order: '', customer: '', seller: '', captain: '', from: '', to: '', status: '', refundStatus: '', dispute: '', missing: '', all: '' };
const input = 'border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white min-w-0';
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const refundColor = { PENDING: 'text-amber-700', PROCESSING: 'text-blue-700', COMPLETED: 'text-emerald-700', FAILED: 'text-rose-700' };

const Settings = () => {
  const [settings, setSettings] = useState(null);
  const [excluded, setExcluded] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const show = (s) => { setSettings(s); setExcluded((s.excludedCategories || []).join(', ')); };
  useEffect(() => { openBoxService.admin.getSettings().then((r) => show(r.settings)).catch((e) => setMessage(errorMessage(e))); }, []);

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const res = await openBoxService.admin.saveSettings({ enabled: settings.enabled, missingClaimMode: settings.missingClaimMode || 'ADMIN_APPROVAL', refundFeesOnFullReturn: settings.refundFeesOnFullReturn, excludedCategories: excluded.split(',') });
      show(res.settings);
      setMessage(res.message);
    } catch (e) {
      setMessage(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
      <h3 className="m-0 text-sm font-bold text-slate-900">Settings</h3>
      {settings && (
        <>
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} /> Enable open box delivery for new orders</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={settings.refundFeesOnFullReturn} onChange={(e) => setSettings({ ...settings, refundFeesOnFullReturn: e.target.checked })} /> Refund delivery and COD fees when the whole order is returned</label>
          <label className="block">Missing product claims
            <select aria-label="Missing product claims" className={`${input} w-full mt-1`} value={settings.missingClaimMode || 'ADMIN_APPROVAL'} onChange={(e) => setSettings({ ...settings, missingClaimMode: e.target.value })}>
              <option value="ADMIN_APPROVAL">Admin approval required before any refund</option>
              <option value="AUTO">Automatic: refund after captain collection</option>
            </select>
            <span className="text-slate-500">Applies to new orders only.</span>
          </label>
          <label className="block">Categories that cannot be returned at delivery (comma separated)
            <input className={`${input} w-full mt-1`} value={excluded} onChange={(e) => setExcluded(e.target.value)} placeholder="e.g. Medicines, Fresh Meat" />
          </label>
          <button type="button" disabled={saving} onClick={save} className="px-4 py-2 rounded-lg border-none bg-[#ff5500] text-white font-bold cursor-pointer disabled:opacity-60">{saving ? 'Saving...' : 'Save settings'}</button>
        </>
      )}
      {message && <p role="status" className="m-0 font-semibold text-slate-700">{message}</p>}
    </div>
  );
};

const Details = ({ record, onAction, busy }) => {
  const rejected = record.items.filter((i) => i.rejectedQty > 0);
  const early = ['RETURN_REQUESTED', 'ACCEPTED'].includes(record.status);
  const claim = record.missingClaim || {};
  const ask = (action, label) => {
    const note = window.prompt(`${label}: add a note`);
    if (note?.trim()) onAction(action, note);
  };
  const btn = 'px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold cursor-pointer disabled:opacity-50';
  const photo = (src, alt) => <a key={src} href={getImageUrl(src)} target="_blank" rel="noopener noreferrer"><img src={getImageUrl(src)} alt={alt} className="w-16 h-16 rounded-lg object-cover border border-slate-200" /></a>;

  return (
    <div className="space-y-4 text-xs text-slate-700">
      <div>
        <p className="m-0"><b>Customer:</b> {record.user?.name} {record.user?.phone}</p>
        <p className="m-0"><b>Captain:</b> {record.captain?.name} {record.captain?.phone}</p>
        <p className="m-0"><b>Payment:</b> {record.paymentMethod}</p>
        <p className="m-0"><b>Status:</b> {OPEN_BOX_STATUS_LABELS[record.status]}</p>
      </div>
      <div className="space-y-2">
        <h4 className="m-0 text-sm font-bold">Products</h4>
        {(rejected.length ? rejected : record.items).map((i) => (
          <div key={i.orderItemId} className="border border-slate-200 rounded-lg p-2">
            <b>{i.name}</b> {i.variantTitle} · {i.rejectedQty ? `returned ${i.rejectedQty} of ${i.quantity}` : `quantity ${i.quantity}`} · {i.seller}
            {i.reason && <p className="m-0">{OPEN_BOX_REASONS[i.reason]}{i.note && `: ${i.note}`} · {money(i.refundAmount)}</p>}
            <div className="flex gap-2 mt-1">{i.images?.map((s) => photo(s, 'Customer photo'))}</div>
          </div>
        ))}
      </div>
      {record.collectionProofUrl && <div><h4 className="m-0 mb-1 text-sm font-bold">Captain collection proof</h4>{photo(record.collectionProofUrl, 'Collection proof')}</div>}
      {record.returnLegs?.length > 0 && (
        <div><h4 className="m-0 mb-1 text-sm font-bold">Return to store</h4>{record.returnLegs.map((l) => <p key={l._id} className="m-0">{l.productName} x{l.quantity}: <b>{l.status.replace(/_/g, ' ')}</b> ({l.returnId})</p>)}</div>
      )}
      <div>
        <h4 className="m-0 mb-1 text-sm font-bold">Money</h4>
        <p className="m-0">Returned items {money(record.rejectedItemsTotal)}, fees {money(record.feesReversed)}. Customer pays {money(record.payable)}.</p>
        <p className={`m-0 font-bold ${refundColor[record.refund.status] || ''}`}>{REFUND_LABELS[record.refund.status]}{record.refund.amount > 0 && ` · ${money(record.refund.amount)} · ${record.refund.method}`}</p>
        {record.refund.gatewayRefundId && <p className="m-0">Refund ID: {record.refund.gatewayRefundId}</p>}
        {record.refund.lastError && <p className="m-0 text-rose-700">{record.refund.lastError}</p>}
        {record.missingRefund?.amount > 0 && (
          <>
            <p className={`m-0 font-bold ${refundColor[record.missingRefund.status] || ''}`}>Missing product: {REFUND_LABELS[record.missingRefund.status]} · {money(record.missingRefund.amount)} · {record.missingRefund.method}</p>
            {record.missingRefund.gatewayRefundId && <p className="m-0">Refund ID: {record.missingRefund.gatewayRefundId}</p>}
            {record.missingRefund.lastError && <p className="m-0 text-rose-700">{record.missingRefund.lastError}</p>}
          </>
        )}
      </div>
      {CLAIM_LABELS[claim.status] && (
        <div className="border border-amber-300 bg-amber-50 rounded-lg p-3 space-y-2">
          <h4 className="m-0 text-sm font-bold">Missing product claim: {CLAIM_LABELS[claim.status]}</h4>
          <p className="m-0">Claim amount: <b>{money(claim.amount)}</b>{claim.feesHeld > 0 && ` (includes fees ${money(claim.feesHeld)})`}</p>
          <p className="m-0">Captain: <b>{claim.captainConfirmed === true ? 'confirms it is missing' : claim.captainConfirmed === false ? 'says it was in the package' : 'has not answered yet'}</b></p>
          {claim.proofUrl && photo(claim.proofUrl, 'Claim evidence')}
          {claim.decisionNote && <p className="m-0">Decision {when(claim.decidedAt)}: {claim.decisionNote}</p>}
          {claim.status === 'PENDING' && (record.status === 'COMPLETED' ? (
            <div className="flex gap-2">
              <button type="button" disabled={busy} className={btn} onClick={() => ask('APPROVE_MISSING', 'Approve claim and refund')}>Approve claim</button>
              <button type="button" disabled={busy} className={btn} onClick={() => ask('REJECT_MISSING', 'Reject claim (the customer sees this note)')}>Reject claim</button>
            </div>
          ) : <p className="m-0">You can decide after the captain completes the delivery.</p>)}
        </div>
      )}
      {record.dispute.status !== 'NONE' && (
        <div><h4 className="m-0 mb-1 text-sm font-bold">Dispute ({record.dispute.status.toLowerCase()})</h4><p className="m-0">{record.dispute.raisedBy}: {record.dispute.note}</p>{record.dispute.resolution && <p className="m-0">Resolution: {record.dispute.resolution}</p>}</div>
      )}
      <div className="flex flex-wrap gap-2">
        {[record.refund, record.missingRefund].some((r) => r?.status === 'FAILED') && <button type="button" disabled={busy} className={btn} onClick={() => onAction('RETRY_REFUND', '')}>Retry refund</button>}
        {early && <button type="button" disabled={busy} className={btn} onClick={() => ask('REOPEN', 'Ask the customer to decide again')}>Reopen decision</button>}
        {record.status === 'AWAITING_CUSTOMER' && <button type="button" disabled={busy} className={btn} onClick={() => ask('ACCEPT_ON_BEHALF', 'Accept on behalf of the customer')}>Accept for customer</button>}
        {record.dispute.status === 'OPEN'
          ? <button type="button" disabled={busy} className={btn} onClick={() => ask('RESOLVE_DISPUTE', 'Resolve dispute')}>Resolve dispute</button>
          : <button type="button" disabled={busy} className={btn} onClick={() => ask('OPEN_DISPUTE', 'Open dispute')}>Open dispute</button>}
      </div>
      <div>
        <h4 className="m-0 mb-1 text-sm font-bold">History</h4>
        <ul className="m-0 pl-4">{record.history.map((h, i) => <li key={i}>{when(h.at)} · {h.actor} · {h.event.replace(/_/g, ' ')}{h.note && `: ${h.note}`}</li>)}</ul>
      </div>
    </div>
  );
};

const OpenBoxReturns = () => {
  const [filters, setFilters] = useState(EMPTY);
  const [applied, setApplied] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await openBoxService.admin.list({ ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)), page }));
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [applied, page]);
  useEffect(() => { load(); }, [load]);

  const act = async (action, note) => {
    setBusy(true);
    setError('');
    try {
      await openBoxService.admin.act(selectedId, action, note);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const text = (key, label) => <input key={key} aria-label={label} placeholder={label} className={input} value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })} />;
  const select = (key, label, options) => (
    <select key={key} aria-label={label} className={input} value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}>
      <option value="">{label}</option>
      {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
  const selected = data?.records.find((r) => r._id === selectedId);

  return (
    <div className="max-w-7xl mx-auto space-y-4 pb-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-xl font-bold text-slate-900">Open Box Returns</h2>
          <p className="m-0 mt-1 text-sm text-slate-500">Products rejected by customers at the time of delivery.</p>
        </div>
        <button type="button" onClick={load} aria-label="Refresh" className="p-2 rounded-lg border border-slate-300 bg-white cursor-pointer">{loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}</button>
      </div>

      {data?.pendingClaims > 0 && (
        <button type="button" onClick={() => { const f = { ...EMPTY, missing: 'PENDING' }; setFilters(f); setApplied(f); setPage(1); }} className="w-full text-left px-4 py-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-bold text-amber-900 cursor-pointer">
          {data.pendingClaims} missing product claim(s) waiting for approval. Click to review.
        </button>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'].map((s) => {
          const row = data?.summary.find((x) => x._id === s);
          return <div key={s} className="bg-white rounded-xl border border-slate-200 p-3"><p className="m-0 text-[11px] text-slate-500">{REFUND_LABELS[s]}</p><p className={`m-0 text-lg font-bold ${refundColor[s]}`}>{row?.count || 0}</p><p className="m-0 text-[11px] text-slate-500">{money(row?.amount)}</p></div>;
        })}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); setPage(1); setApplied({ ...filters }); }} className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-2 md:grid-cols-5 gap-2">
        {text('order', 'Order ID')}{text('customer', 'Customer name or phone')}{text('seller', 'Seller')}{text('captain', 'Captain name or phone')}
        {select('status', 'Any status', OPEN_BOX_STATUS_LABELS)}
        {select('refundStatus', 'Any refund', REFUND_LABELS)}
        {select('dispute', 'Any dispute', { OPEN: 'Dispute open', RESOLVED: 'Dispute resolved' })}
        <input type="date" aria-label="From date" className={input} value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
        <input type="date" aria-label="To date" className={input} value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
        {select('missing', 'Any missing claim', CLAIM_LABELS)}
        {select('all', 'Returns and disputes', { true: 'All open box deliveries' })}
        <button type="submit" className="px-3 py-2 rounded-lg border-none bg-[#002625] text-white text-xs font-bold cursor-pointer">Apply</button>
        <button type="button" onClick={() => { setFilters(EMPTY); setApplied(EMPTY); setPage(1); }} className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold cursor-pointer">Clear</button>
      </form>

      {error && <p role="alert" className="m-0 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{error}</p>}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-500"><tr>{['Order', 'Date', 'Customer', 'Captain', 'Returned products', 'Status', 'Refund', ''].map((h) => <th key={h} className="px-3 py-2 font-semibold whitespace-nowrap">{h}</th>)}</tr></thead>
          <tbody>
            {data?.records.map((r) => (
              <tr key={r._id} className="border-t border-slate-100 align-top">
                <td className="px-3 py-2 font-bold whitespace-nowrap">{r.orderId}</td>
                <td className="px-3 py-2 whitespace-nowrap">{when(r.createdAt)}</td>
                <td className="px-3 py-2">{r.user?.name}<br />{r.user?.phone}</td>
                <td className="px-3 py-2">{r.captain?.name}</td>
                <td className="px-3 py-2">{r.items.filter((i) => i.rejectedQty > 0).map((i) => <div key={i.orderItemId}>{i.name} x{i.rejectedQty} ({OPEN_BOX_REASONS[i.reason]})</div>)}</td>
                <td className="px-3 py-2">{OPEN_BOX_STATUS_LABELS[r.status]}{r.missingClaim?.status === 'PENDING' && <div className="font-bold text-amber-700">Missing claim pending</div>}{r.dispute.status === 'OPEN' && <div className="font-bold text-rose-700">Dispute open</div>}</td>
                <td className={`px-3 py-2 font-semibold ${refundColor[r.refund.status] || 'text-slate-500'}`}>{REFUND_LABELS[r.refund.status]}{r.refund.amount > 0 && <div>{money(r.refund.amount)}</div>}{r.missingRefund?.amount > 0 && <div className={refundColor[r.missingRefund.status]}>Missing: {REFUND_LABELS[r.missingRefund.status]} {money(r.missingRefund.amount)}</div>}</td>
                <td className="px-3 py-2"><button type="button" onClick={() => setSelectedId(r._id)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer">View</button></td>
              </tr>
            ))}
            {data && !data.records.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">No records found</td></tr>}
          </tbody>
        </table>
      </div>
      {data?.pages > 1 && (
        <div className="flex items-center justify-end gap-3 text-xs">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer disabled:opacity-50">Previous</button>
          Page {page} of {data.pages}
          <button type="button" disabled={page >= data.pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white cursor-pointer disabled:opacity-50">Next</button>
        </div>
      )}

      <Settings />

      <Drawer isOpen={Boolean(selected)} onClose={() => setSelectedId('')} title={selected ? `Order ${selected.orderId}` : ''}>
        {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
        {selected && <Details record={selected} onAction={act} busy={busy} />}
      </Drawer>
    </div>
  );
};

export default OpenBoxReturns;
