import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Tag, Plus, X, RefreshCw, Search, Pencil, History, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api/axios';
import usePermissions from '../../hooks/usePermissions';
import useDebounce from '../../hooks/useDebounce';

const money = (n) => `PKR ${Number(n || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const blank = () => ({ code: '', name: '', type: 'percent', value: '', maxDiscount: '', minOrder: '', startsAt: '', expiresAt: '', usageLimit: '', customerLimit: '', outlets: [], scope: 'all', products: [], collections: [], status: 'active' });
const localDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const dateLabel = (value) => value ? new Date(value).toLocaleString() : 'No limit';
const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const Field = ({ label, children }) => <label className="block space-y-1.5"><span className="block text-xs font-semibold text-slate-600">{label}</span>{children}</label>;
const Button = ({ children, onClick, disabled, primary = false, type = 'button' }) => <button type={type} onClick={onClick} disabled={disabled} className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${primary ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{children}</button>;

const Picker = ({ kind, selected, onChange }) => {
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState([]);
  const [error, setError] = useState('');
  const debounced = useDebounce(query, 350);
  useEffect(() => {
    let active = true;
    api.get('/api/promos/options', { params: { kind, q: debounced } }).then(({ data }) => {
      if (active) { setOptions(data.data || []); setError(''); }
    }).catch((e) => { if (active) { setOptions([]); setError(e.response?.data?.message || 'Could not load options.'); } });
    return () => { active = false; };
  }, [kind, debounced]);
  const id = (row) => String(row._id || row.id);
  return <div className="space-y-2">
    <Field label={kind === 'collections' ? 'Shopify collections' : 'Products'}><div className="relative"><Search size={15} className="absolute left-3 top-3 text-slate-400" /><input className={`${input} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${kind}…`} /></div></Field>
    {!!selected.length && <div className="flex flex-wrap gap-1.5">{selected.map((row) => <button type="button" key={id(row)} onClick={() => onChange(selected.filter((x) => id(x) !== id(row)))} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700">{row.title || id(row)} <X size={12} /></button>)}</div>}
    <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-200">{error ? <p className="p-3 text-xs text-rose-600">{error}</p> : options.length ? options.map((row) => <button type="button" key={id(row)} onClick={() => { if (!selected.some((x) => id(x) === id(row))) onChange([...selected, row]); }} className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-xs text-slate-700 hover:bg-indigo-50"><span>{row.title}</span><span className="text-indigo-600">{selected.some((x) => id(x) === id(row)) ? 'Selected' : '+'}</span></button>) : <p className="p-3 text-xs text-slate-500">No matching options.</p>}</div>
  </div>;
};

const PromoForm = ({ initial, onClose, onSaved }) => {
  const [form, setForm] = useState(() => initial ? { ...blank(), ...initial, startsAt: localDate(initial.startsAt), expiresAt: localDate(initial.expiresAt),
    products: (initial.products || []).map((product) => typeof product === 'object' ? { ...product, _id: String(product._id) } : { _id: String(product) }),
    collections: (initial.collections || []).map((id) => ({ id: String(id) })),
  } : blank());
  const [outlets, setOutlets] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  useEffect(() => { api.get('/api/promos/options', { params: { kind: 'outlets' } }).then(({ data }) => setOutlets(data.data || [])).catch(() => toast.error('Could not load outlets.')); }, []);
  const generate = async () => {
    try { const { data } = await api.get('/api/promos/generate'); set('code', data.data.code); }
    catch { toast.error('Could not generate a code.'); }
  };
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = { ...form, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
        expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        products: form.products.map((x) => x._id), collections: form.collections.map((x) => x.id) };
      if (initial?._id) await api.put(`/api/promos/${initial._id}`, payload);
      else await api.post('/api/promos', payload);
      toast.success('Promo code saved.'); onSaved();
    } catch (error) { toast.error(error.response?.data?.message || error.message || 'Could not save promo code.'); }
    finally { setBusy(false); }
  };
  const numberField = (key, label, min = '0', max) => <Field label={label}><input className={input} type="number" min={min} max={max} step={['usageLimit', 'customerLimit'].includes(key) ? '1' : '0.01'} value={form[key] ?? ''} onChange={(e) => set(key, e.target.value)} /></Field>;
  return createPortal(<div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/40 p-3" onMouseDown={onClose}>
    <form onSubmit={save} onMouseDown={(e) => e.stopPropagation()} className="flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><h2 className="text-lg font-bold text-slate-900">{initial ? 'Edit promo code' : 'Create promo code'}</h2><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500"><X size={18} /></button></div>
      <div className="space-y-5 overflow-y-auto p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className={input} required maxLength={120} value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Promo code"><div className="flex gap-2"><input className={input} required value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="WINTER20" /><Button onClick={generate}><Sparkles size={14} /> Generate</Button></div></Field>
          <Field label="Discount type"><select className={input} value={form.type} onChange={(e) => set('type', e.target.value)}><option value="percent">Percentage</option><option value="amount">Fixed amount</option></select></Field>
          {numberField('value', form.type === 'percent' ? 'Discount percentage' : 'Discount amount (PKR)', '0.01', form.type === 'percent' ? '100' : undefined)}
          {numberField('maxDiscount', 'Maximum discount (PKR, optional)', '0.01')}
          {numberField('minOrder', 'Minimum order (PKR, optional)')}
          <Field label="Starts at (optional)"><input className={input} type="datetime-local" value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} /></Field>
          <Field label="Expires at (optional)"><input className={input} type="datetime-local" value={form.expiresAt} onChange={(e) => set('expiresAt', e.target.value)} /></Field>
          {numberField('usageLimit', 'Total uses (optional)', '1')}
          {numberField('customerLimit', 'Uses per customer (optional)', '1')}
          <Field label="Status"><select className={input} value={form.status} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="paused">Paused</option></select></Field>
          <Field label="Products"><select className={input} value={form.scope} onChange={(e) => set('scope', e.target.value)}><option value="all">All products</option><option value="selected">Selected products or collections</option></select></Field>
        </div>
        {form.scope === 'selected' && <div className="space-y-4 rounded-xl bg-slate-50 p-3"><Picker kind="products" selected={form.products} onChange={(v) => set('products', v)} /><Picker kind="collections" selected={form.collections} onChange={(v) => set('collections', v)} /></div>}
        <div><p className="mb-2 text-xs font-semibold text-slate-600">Outlets · leave empty for all</p><div className="flex flex-wrap gap-2">{outlets.map((o) => <label key={o._id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"><input type="checkbox" checked={form.outlets.includes(o._id)} onChange={(e) => set('outlets', e.target.checked ? [...form.outlets, o._id] : form.outlets.filter((id) => id !== o._id))} />{o.name}</label>)}</div></div>
        <p className="text-xs text-slate-500">Dates use this device’s local time. A code stops working at its expiry time.</p>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4"><Button onClick={onClose}>Cancel</Button><Button type="submit" primary disabled={busy}>{busy ? 'Saving…' : 'Save promo'}</Button></div>
    </form>
  </div>, document.body);
};

const PromoCodes = () => {
  const { has } = usePermissions();
  const [rows, setRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const load = () => { setLoading(true); api.get('/api/promos').then(({ data }) => setRows(data.data || [])).catch((e) => toast.error(e.response?.data?.message || 'Could not load promo codes.')).finally(() => setLoading(false)); };
  useEffect(load, []);
  const showHistory = async (row) => {
    try { const { data } = await api.get(`/api/promos/${row._id}/history`); setHistory({ name: row.code, rows: data.data || [] }); }
    catch (e) { toast.error(e.response?.data?.message || 'Could not load redemptions.'); }
  };
  const visible = rows.filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(query.toLowerCase()));
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Promo Codes</h1><p className="mt-1 text-sm text-slate-500">Create discounts and review their use at POS.</p></div><div className="flex gap-2"><Button onClick={load}><RefreshCw size={15} /> Refresh</Button>{has('promos.manage') && <Button primary onClick={() => setEditing({})}><Plus size={16} /> Create code</Button>}</div></div>
    <div className="relative max-w-md"><Search size={16} className="absolute left-3 top-3 text-slate-400" /><input className={`${input} pl-10`} placeholder="Search promo codes" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
    <div className="space-y-3">{loading ? <p className="text-sm text-slate-500">Loading…</p> : !visible.length ? <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">No promo codes found.</div> : visible.map((row) => <article key={row._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Tag size={18} /></span><div><h2 className="font-bold text-slate-900">{row.code} <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold capitalize text-slate-600">{row.status}</span></h2><p className="text-sm text-slate-500">{row.name} · {row.type === 'percent' ? `${row.value}%` : money(row.value)} off{row.maxDiscount ? ` · max ${money(row.maxDiscount)}` : ''}</p></div></div>
        <div className="flex gap-2"><Button onClick={() => showHistory(row)}><History size={14} /> History</Button>{has('promos.manage') && <Button onClick={() => setEditing(row)}><Pencil size={14} /> Edit</Button>}</div></div>
      <div className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-4"><div><p className="text-slate-500">Uses</p><b>{row.usedCount} / {row.usageLimit || 'Unlimited'}</b></div><div><p className="text-slate-500">Discount given</p><b>{money(row.totals?.discount)}</b></div><div><p className="text-slate-500">Sales</p><b>{money(row.totals?.sales)}</b></div><div><p className="text-slate-500">Expires</p><b>{dateLabel(row.expiresAt)}</b></div></div>
    </article>)}</div>
    {editing && <PromoForm initial={editing._id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    {history && createPortal(<div className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/40 p-4" onMouseDown={() => setHistory(null)}><div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onMouseDown={(e) => e.stopPropagation()}><div className="mb-4 flex justify-between"><h2 className="font-bold">Redemptions · {history.name}</h2><button onClick={() => setHistory(null)}><X size={18} /></button></div>{history.rows.length ? history.rows.map((r) => <div key={r._id} className="flex justify-between border-t border-slate-100 py-3 text-sm"><div><b>{r.sale?.transactionNumber || 'Sale'}</b><p className="text-xs text-slate-500">{r.customer?.name || 'Walk-in'} · {dateLabel(r.createdAt)} · {r.status}</p></div><b>{money(r.discount)}</b></div>) : <p className="text-sm text-slate-500">No redemptions yet.</p>}</div></div>, document.body)}
  </div>;
};
export default PromoCodes;
