import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '../services/openBoxService';

/** Loads and polls the open box state of one order, and runs actions one at a time. */
const useOpenBox = (api, orderId) => {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  const inspection = state?.inspection;
  const refundOpen = inspection?.missingClaim?.status === 'PENDING'
    || [inspection?.refund, inspection?.missingRefund].some((r) => ['PENDING', 'PROCESSING', 'FAILED'].includes(r?.status));
  const finished = inspection?.status === 'COMPLETED' && !refundOpen;

  const load = useCallback(async () => {
    const res = await api.get(orderId);
    // Never overwrite the result of an action that is running with an older poll
    if (!busyRef.current) setState(res);
    return res;
  }, [api, orderId]);

  useEffect(() => {
    if (!orderId || finished) return undefined;
    load().catch((err) => setError(errorMessage(err)));
    const timer = setInterval(() => {
      if (!document.hidden) load().catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [orderId, finished, load]);

  const run = async (fn) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      if (res?.inspection) setState((prev) => ({ ...prev, inspection: res.inspection }));
      return res;
    } catch (err) {
      setError(errorMessage(err));
      return null;
    } finally {
      busyRef.current = false;
      setBusy(false);
      load().catch(() => {});
    }
  };

  return { state, inspection, busy, error, setError, run };
};

export default useOpenBox;
