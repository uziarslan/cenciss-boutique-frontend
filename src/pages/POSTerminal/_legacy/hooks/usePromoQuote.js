import { useEffect, useState } from 'react';
import api from '../api/axios';

export default function usePromoQuote({ code, sessionId, customerId, cartKey, online, retry }) {
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const signature = JSON.stringify([code, sessionId, customerId, cartKey]);
  useEffect(() => {
    const items = JSON.parse(cartKey);
    setError('');
    if (!code || !sessionId || !items.length || !online) return;
    let active = true;
    const timer = setTimeout(() => {
      api.post('/api/pos/promo/validate', { code, sessionId, customerId, items })
        .then(({ data }) => { if (active) { setQuote({ ...data.data, signature }); setError(''); } })
        .catch((failure) => { if (active) { setQuote(null); setError(failure.response?.data?.message || 'Could not verify this promo code.'); } });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [code, sessionId, customerId, cartKey, online, retry, signature]);
  return { quote: quote?.signature === signature && online ? quote : null, error, setQuote, setError, signature };
}
