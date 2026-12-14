import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, Download, Mail, MapPin,
  Pencil, Phone, Repeat2, Save, Search, ShoppingBag, SlidersHorizontal, Users, Wallet, X,
} from 'lucide-react';
import api from '../../api/axios';
import useDebounce from '../../hooks/useDebounce';
import SearchableSelect from '../../components/UI/SearchableSelect';
import CustomerAddressBook from '../../components/UI/CustomerAddressBook';
import DateRangePicker from '../../components/UI/DateRangePicker';
import Table from '../../components/UI/Table';
import { exportToCSV } from '../../utils/exportCSV';
import usePermissions from '../../hooks/usePermissions';

const PAGE_SIZE = 25;
const money = (value) => `PKR ${Number(value || 0).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateLabel = (value, withTime = false) => value
  ? new Date(value).toLocaleString(undefined, withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' })
  : '—';
const addressLine = (address) => [address.street, address.area, address.city].filter(Boolean).join(', ');

const Stat = ({ icon: Icon, label, value, note, tone = 'indigo' }) => {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-600', emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-700', violet: 'bg-violet-50 text-violet-600',
    blue: 'bg-blue-50 text-blue-600',
  };
  return (
    <div className="flex min-h-[100px] items-start gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}><Icon size={17} /></span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400">{label}</p>
        <p className="mt-1 truncate text-xl font-bold leading-tight text-slate-900">{value}</p>
        <p className="mt-1 truncate text-xs text-slate-500">{note}</p>
      </div>
    </div>
  );
};

const Field = ({ label, value, onChange, type = 'number', min, placeholder }) => (
  <label className="block">
    <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
    <input type={type} min={min} value={value} placeholder={placeholder || 'Any'} onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100" />
  </label>
);

const SelectField = ({ label, value, onChange, options, placeholder }) => (
  <label className="block">
    <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
    <SearchableSelect value={value} onChange={onChange} options={options} placeholder={placeholder || 'All'} size="sm" />
  </label>
);

const CustomerOrderImage = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt={alt || ''} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
    : <span className="grid h-full w-full place-items-center text-slate-300"><ShoppingBag size={16} /></span>;
};

const Customers = () => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [outlet, setOutlet] = useState('');
  const [orderType, setOrderType] = useState('');
  const [customerType, setCustomerType] = useState('all');
  const [sort, setSort] = useState('recent');
  const [minOrders, setMinOrders] = useState('');
  const [maxOrders, setMaxOrders] = useState('');
  const [minSpend, setMinSpend] = useState('');
  const [maxSpend, setMaxSpend] = useState('');
  const [lastOrderFrom, setLastOrderFrom] = useState('');
  const [lastOrderTo, setLastOrderTo] = useState('');
  const [customers, setCustomers] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeTimerRef = useRef(null);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [editError, setEditError] = useState('');
  const [editForm, setEditForm] = useState({ name: '', phone: '', email: '', street: '', area: '', city: '' });
  const { has } = usePermissions();
  const canEdit = has('customers.edit');
  const debouncedSearch = useDebounce(search, 350);

  const [outlets, setOutlets] = useState([]);
  useEffect(() => {
    let active = true;
    api.get('/api/outlets', { params: { limit: 500 } }).then(({ data }) => {
      if (!active) return;
      const rows = data?.data?.outlets || data?.data || [];
      setOutlets(rows.map((row) => ({ value: String(row._id), label: row.name || row.code || 'Outlet' })));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => { setPage(1); }, [debouncedSearch, from, to, outlet, orderType, customerType, sort, minOrders, maxOrders, minSpend, maxSpend, lastOrderFrom, lastOrderTo]);

  const params = useMemo(() => ({
    page, limit: PAGE_SIZE, search: debouncedSearch || undefined,
    from: from || undefined, to: to || undefined, outlet: outlet || undefined,
    orderType: orderType || undefined, customerType: customerType === 'all' ? undefined : customerType,
    sort, minOrders: minOrders || undefined, maxOrders: maxOrders || undefined,
    minSpend: minSpend || undefined, maxSpend: maxSpend || undefined,
    lastOrderFrom: lastOrderFrom || undefined, lastOrderTo: lastOrderTo || undefined,
  }), [page, debouncedSearch, from, to, outlet, orderType, customerType, sort, minOrders, maxOrders, minSpend, maxSpend, lastOrderFrom, lastOrderTo]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/api/customers/management', { params })
      .then(({ data }) => {
        if (!active) return;
        setCustomers(data.data || []);
        setPagination(data.pagination || { total: 0, totalPages: 1 });
        setSummary(data.summary || {});
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'Could not load customer profiles. Please try again.');
        setCustomers([]);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [params]);

  useEffect(() => {
    if (!selectedId) { setProfile(null); setEditing(false); setDrawerOpen(false); return undefined; }
    let active = true;
    setProfileLoading(true);
    api.get(`/api/customers/management/${selectedId}`)
      .then(({ data }) => { if (active) setProfile(data.data); })
      .catch(() => { if (active) setProfile(null); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const frame = requestAnimationFrame(() => setDrawerOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [selectedId]);

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const closeDrawer = () => {
    setDrawerOpen(false);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setSelectedId('');
      setProfile(null);
      setEditing(false);
    }, 300);
  };

  const startEditing = () => {
    if (!profile?.customer) return;
    const address = profile.customer.addresses?.find((row) => row.isDefault) || profile.customer.addresses?.[0] || {};
    setEditError('');
    setEditForm({
      name: profile.customer.name || '', phone: profile.customer.phone || '', email: profile.customer.email || '',
      street: address.street || '', area: address.area || '', city: address.city || '',
    });
    setEditing(true);
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    setEditError('');
    try {
      const { data } = await api.patch(`/api/customers/management/${selectedId}`, {
        name: editForm.name, phone: editForm.phone, email: editForm.email,
        address: { street: editForm.street, area: editForm.area, city: editForm.city },
      });
      setProfile((current) => current ? { ...current, customer: data.data } : current);
      setCustomers((current) => current.map((customer) => customer._id === selectedId
        ? { ...customer, ...data.data }
        : customer));
      setEditing(false);
    } catch (err) {
      setEditError(err.response?.data?.message || 'Could not save customer details. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const activeFilters = [from, to, outlet, orderType, customerType !== 'all', minOrders, maxOrders, minSpend, maxSpend, lastOrderFrom, lastOrderTo].filter(Boolean).length;
  const clearFilters = () => {
    setFrom(''); setTo(''); setOutlet(''); setOrderType(''); setCustomerType('all'); setSort('recent');
    setMinOrders(''); setMaxOrders(''); setMinSpend(''); setMaxSpend(''); setLastOrderFrom(''); setLastOrderTo('');
  };
  const exportRows = () => exportToCSV(customers.map((customer) => ({
    Name: customer.name || '', Phone: customer.phone || '', Email: customer.email || '',
    Address: (customer.addresses || []).map(addressLine).filter(Boolean).join(' | '),
    Orders: customer.activity?.orderCount || 0,
    'Average order value': customer.activity?.averageOrderValue || 0,
    'Total spend': customer.activity?.totalSpend || 0,
    'Last order': customer.activity?.lastOrderAt || '',
    'Customer since': customer.createdAt || '',
  })), 'customer-activity');

  const columns = [
    {
      key: 'name', header: 'Customer', className: 'whitespace-normal min-w-[190px]',
      render: (_value, customer) => (
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-xs font-bold text-indigo-700">{(customer.name || customer.phone || '?').split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span>
          <span className="min-w-0"><span className="block truncate font-semibold text-slate-900">{customer.name || 'Unnamed customer'}</span><span className="mt-0.5 block truncate text-xs text-slate-500">{customer.phone || 'No phone'}</span></span>
        </div>
      ),
    },
    { key: 'email', header: 'Email', className: 'whitespace-normal min-w-[190px]', render: (value) => value || <span className="text-slate-400">—</span> },
    { key: 'orders', header: 'Orders', align: 'right', render: (_value, row) => <span className="font-semibold text-slate-800">{row.activity?.orderCount || 0}</span> },
    { key: 'averageOrderValue', header: 'Average order', align: 'right', render: (_value, row) => money(row.activity?.averageOrderValue) },
    { key: 'totalSpend', header: 'Total spend', align: 'right', render: (_value, row) => <span className="font-semibold text-slate-900">{money(row.activity?.totalSpend)}</span> },
    { key: 'lastOrderAt', header: 'Last order', render: (_value, row) => row.activity?.lastOrderAt ? dateLabel(row.activity.lastOrderAt, true) : <span className="text-slate-400">No orders yet</span> },
    { key: 'averageOrderIntervalDays', header: 'Avg. interval', align: 'right', render: (_value, row) => row.activity?.averageOrderIntervalDays == null ? '—' : `${row.activity.averageOrderIntervalDays} days` },
  ];

  return (
    <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6 lg:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.17em] text-indigo-600">Customer management</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Customers</h1>
          <p className="mt-1 text-sm text-slate-500">Customer profiles, purchase activity, and lifetime history.</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 shadow-sm">
          <Users size={16} className="text-indigo-600" /><span className="font-semibold text-slate-900">{loading ? '…' : (summary.totalProfiles || 0).toLocaleString()}</span> profiles
        </div>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <label className="relative min-w-0 flex-1">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer, phone, email, or address…"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100" />
          </label>
          <button type="button" onClick={() => setShowFilters((value) => !value)} className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition ${showFilters ? 'border-indigo-200 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>
            <SlidersHorizontal size={16} /> Filters {activeFilters > 0 && <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[11px] text-indigo-700">{activeFilters}</span>}
          </button>
          <button type="button" onClick={exportRows} disabled={!customers.length} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"><Download size={16} /> Export CSV</button>
          {activeFilters > 0 && <button type="button" onClick={clearFilters} className="h-11 rounded-xl px-3 text-sm font-medium text-slate-500 hover:bg-slate-100">Clear filters</button>}
        </div>
        {showFilters && (
          <div className="mt-3 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
            <div className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.15em] text-slate-500"><CalendarDays size={14} /> Business day range and customer filters</div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="sm:col-span-2"><span className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-slate-500">Business day range</span><DateRangePicker from={from} to={to} onChange={(nextFrom, nextTo) => { setFrom(nextFrom); setTo(nextTo); }} /></div>
              <SelectField label="Outlet" value={outlet} onChange={setOutlet} placeholder="All outlets" options={[{ value: '', label: 'All outlets' }, ...outlets]} />
              <SelectField label="Order type" value={orderType} onChange={setOrderType} placeholder="All order types" options={[{ value: '', label: 'All order types' }, { value: 'dine-in', label: 'Dine in' }, { value: 'takeaway', label: 'Takeaway' }, { value: 'delivery', label: 'Delivery' }, { value: 'foodpanda', label: 'Foodpanda' }]} />
              <SelectField label="Customer type" value={customerType} onChange={setCustomerType} options={[{ value: 'all', label: 'All customers' }, { value: 'repeat', label: 'Repeat customers' }, { value: 'one-time', label: 'One-time customers' }]} />
              <SelectField label="Sort customers" value={sort} onChange={setSort} options={[{ value: 'orders', label: 'Most orders' }, { value: 'spend', label: 'Highest spend' }, { value: 'recent', label: 'Most recently active' }, { value: 'oldest', label: 'Oldest profiles' }, { value: 'name', label: 'Customer name' }]} />
              <Field label="Minimum orders" value={minOrders} onChange={setMinOrders} min="0" />
              <Field label="Maximum orders" value={maxOrders} onChange={setMaxOrders} min="0" />
              <Field label="Minimum spend (PKR)" value={minSpend} onChange={setMinSpend} min="0" />
              <Field label="Maximum spend (PKR)" value={maxSpend} onChange={setMaxSpend} min="0" />
              <Field label="Last order from" value={lastOrderFrom} onChange={setLastOrderFrom} type="date" />
              <Field label="Last order to" value={lastOrderTo} onChange={setLastOrderTo} type="date" />
            </div>
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Stat icon={Users} label="Unique customers" value={(summary.uniqueCustomers || 0).toLocaleString()} note="With completed, customer-linked orders" />
        <Stat icon={Repeat2} tone="emerald" label="Repeat customers" value={(summary.repeatCustomers || 0).toLocaleString()} note={`${summary.uniqueCustomers ? ((summary.repeatCustomers / summary.uniqueCustomers) * 100).toFixed(2) : '0.00'}% of customers`} />
        <Stat icon={Users} tone="blue" label="One-time customers" value={(summary.oneTimeCustomers || 0).toLocaleString()} note="Customers with one completed order" />
        <Stat icon={ShoppingBag} tone="violet" label="Average orders" value={Number(summary.averageOrders || 0).toFixed(2)} note="Per active customer in this range" />
        <Stat icon={Clock3} tone="amber" label="Avg. time between orders" value={summary.averageOrderIntervalDays == null ? '—' : `${summary.averageOrderIntervalDays} days`} note="For customers with repeat orders" />
        <Stat icon={Wallet} tone="blue" label="Total customer spend" value={money(summary.totalSpend)} note="Completed orders in selected range" />
      </section>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div><h2 className="font-semibold text-slate-900">Customer activity</h2><p className="mt-0.5 text-xs text-slate-500">Select a customer to see their profile and lifetime order history.</p></div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{pagination.total.toLocaleString()} customers</span>
        </div>
        <Table
          loading={loading}
          data={customers}
          onRowClick={(customer) => setSelectedId(customer._id)}
          emptyMessage={debouncedSearch ? 'No customer profiles match these filters.' : 'No customer profiles have been registered yet.'}
          columns={columns}
        />
        <footer className="flex flex-col gap-3 border-t border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-xs text-slate-500">Showing {pagination.total ? ((page - 1) * PAGE_SIZE) + 1 : 0}–{Math.min(page * PAGE_SIZE, pagination.total || 0)} of {pagination.total.toLocaleString()}</p>
          <div className="flex items-center gap-2 self-end sm:self-auto">
            <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40" aria-label="Previous page"><ChevronLeft size={17} /></button>
            <span className="min-w-16 text-center text-xs text-slate-500">{page} / {Math.max(1, pagination.totalPages)}</span>
            <button type="button" disabled={page >= pagination.totalPages || loading} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-200 p-2 text-slate-600 disabled:opacity-40" aria-label="Next page"><ChevronRight size={17} /></button>
          </div>
        </footer>
      </section>

      {selectedId && createPortal(<>
        <button type="button" aria-label="Close customer details" onClick={closeDrawer} className={`fixed inset-0 z-[80] h-[100dvh] cursor-default bg-slate-950/30 transition-opacity duration-300 ease-out motion-reduce:transition-none ${drawerOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />
        <aside aria-hidden={!drawerOpen} className={`fixed inset-y-0 right-0 z-[81] flex h-[100dvh] w-full max-w-2xl flex-col bg-white shadow-2xl transition-transform duration-300 ease-out motion-reduce:transition-none ${drawerOpen ? 'translate-x-0' : 'translate-x-full'}`}>
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-600">Lifetime customer profile</p><h2 className="mt-1 truncate text-xl font-bold text-slate-900">{profile?.customer?.name || 'Customer details'}</h2><p className="mt-1 flex items-center gap-2 text-sm text-slate-500"><Phone size={14} />{profile?.customer?.phone || '—'}</p></div>
            <div className="flex shrink-0 items-center gap-1">
              {canEdit && !editing && <button type="button" onClick={startEditing} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil size={14} /> Edit</button>}
              <button type="button" onClick={closeDrawer} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close customer details"><X size={19} /></button>
            </div>
          </div>
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {profileLoading ? <div className="space-y-3 animate-pulse"><div className="h-24 rounded-xl bg-slate-100" /><div className="h-40 rounded-xl bg-slate-100" /><div className="h-48 rounded-xl bg-slate-100" /></div> : profile && <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl bg-indigo-50 p-3"><p className="text-[10px] font-bold uppercase text-indigo-500">Lifetime orders</p><p className="mt-1 text-lg font-bold text-indigo-800">{profile.lifetime.orderCount}</p></div>
                <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[10px] font-bold uppercase text-emerald-600">Lifetime spend</p><p className="mt-1 truncate text-sm font-bold text-emerald-800">{money(profile.lifetime.totalSpend)}</p></div>
                <div className="rounded-xl bg-violet-50 p-3"><p className="text-[10px] font-bold uppercase text-violet-600">Avg. order</p><p className="mt-1 truncate text-sm font-bold text-violet-800">{money(profile.lifetime.averageOrderValue)}</p></div>
                <div className="rounded-xl bg-amber-50 p-3"><p className="text-[10px] font-bold uppercase text-amber-700">Avg. interval</p><p className="mt-1 truncate text-sm font-bold text-amber-800">{profile.lifetime.averageOrderIntervalDays == null ? '—' : `${profile.lifetime.averageOrderIntervalDays} days`}</p></div>
              </div>
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="text-sm font-bold text-slate-900">Customer information</h3>
                {editing ? <form onSubmit={saveProfile} className="mt-4 space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {[
                      ['name', 'Name', 'text'], ['phone', 'Phone', 'tel'], ['email', 'Email', 'email'],
                      ['street', 'Street address', 'text'], ['area', 'Area', 'text'], ['city', 'City', 'text'],
                    ].map(([key, label, type]) => <label key={key} className="block"><span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span><input type={type} value={editForm[key]} onChange={(event) => setEditForm((current) => ({ ...current, [key]: event.target.value }))} required={key === 'phone'} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100" /></label>)}
                  </div>
                  {editError && <p role="alert" className="text-sm text-rose-600">{editError}</p>}
                  <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditing(false)} disabled={savingProfile} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600">Cancel</button><button type="submit" disabled={savingProfile} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"><Save size={15} />{savingProfile ? 'Saving…' : 'Save changes'}</button></div>
                </form> : <>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Info icon={Users} label="Name" value={profile.customer.name} />
                  <Info icon={Phone} label="Phone" value={profile.customer.phone} />
                  <Info icon={Mail} label="Email" value={profile.customer.email} />
                  <Info icon={CalendarDays} label="Customer since" value={dateLabel(profile.customer.createdAt, true)} />
                  <Info icon={ShoppingBag} label="Membership card" value={profile.customer.membershipCardNumber} />
                  <Info icon={Wallet} label="Points balance" value={Number(profile.customer.pointsBalance || 0).toLocaleString()} />
                  <Info icon={Repeat2} label="Lifetime points earned" value={Number(profile.customer.lifetimePointsEarned || 0).toLocaleString()} />
                  <Info icon={Repeat2} label="Lifetime points redeemed" value={Number(profile.customer.lifetimePointsRedeemed || 0).toLocaleString()} />
                </div>
                <div className="mt-4 border-t border-slate-100 pt-4">
                  {canEdit ? <CustomerAddressBook customer={profile.customer} manageOnly label="Saved addresses" onCustomerChange={(customer) => setProfile((current) => current ? { ...current, customer } : current)} /> : <>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Saved addresses</p>
                    {profile.customer.addresses?.length ? <div className="mt-2 space-y-2">{profile.customer.addresses.map((address) => <div key={address._id} className="flex gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><MapPin size={15} className="mt-0.5 shrink-0 text-indigo-500" /><span><span className="font-semibold">{address.label || 'Address'}{address.isDefault ? ' · Default' : ''}</span><span className="mt-0.5 block text-slate-500">{addressLine(address) || 'Address details not provided'}</span></span></div>)}</div> : <p className="mt-2 text-sm text-slate-400">No saved addresses.</p>}
                  </>}
                </div>
                </>}
              </section>
              {profile.storeCredits?.length > 0 && <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-bold text-slate-900">Available store credit</h3><p className="mt-0.5 text-xs text-slate-500">Active credits that can be used at checkout</p></div><span className="rounded-lg bg-emerald-100 px-3 py-1.5 text-sm font-bold text-emerald-800">{money(profile.storeCreditBalance)}</span></div>
                <div className="mt-3 divide-y divide-emerald-100 overflow-hidden rounded-xl border border-emerald-100 bg-white">{profile.storeCredits.map((credit) => <div key={credit._id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"><div><p className="font-mono text-xs font-bold tracking-wide text-slate-800">{credit.code}</p><p className="mt-1 text-[11px] text-slate-500">Issued {money(credit.issuedAmount)}{credit.outlet?.name ? ` · ${credit.outlet.name}` : ''}</p></div><div className="text-right"><p className="text-sm font-bold text-emerald-700">{money(credit.balance)} left</p><p className="mt-1 text-[11px] text-slate-500">{credit.expiresAt ? `Expires ${dateLabel(credit.expiresAt)}` : 'No expiry'}</p></div></div>)}</div>
              </section>}
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="text-sm font-bold text-slate-900">Usually orders</h3>
                {profile.usualItems?.length ? <div className="mt-3 flex flex-wrap gap-2">{profile.usualItems.map((item) => <span key={item._id} className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700">{item._id} <span className="ml-1 text-indigo-400">{item.quantity} ordered</span></span>)}</div> : <p className="mt-2 text-sm text-slate-400">No completed order history yet.</p>}
              </section>
              <section className="overflow-hidden rounded-2xl border border-slate-200">
                <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-bold text-slate-900">Lifetime order history</h3><p className="mt-0.5 text-xs text-slate-500">Recent completed or refunded transactions</p></div>
                {profile.orders?.length ? <div className="divide-y divide-slate-100">{profile.orders.map((order, orderIndex) => <details key={order._id} open={orderIndex === 0} className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 transition hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                    <ChevronDown size={15} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{order.transactionNumber || 'Transaction'}</span><span className="mt-0.5 block truncate text-xs text-slate-500">{dateLabel(order.createdAt, true)}{order.outlet?.name ? ` · ${order.outlet.name}` : ''}</span><span className="mt-1 block truncate text-[11px] text-slate-500">{order.items?.map((item) => `${item.name || item.retailVariant?.product?.title || item.menuItem?.name || 'Item'} ×${item.qty}`).join(' · ')}</span></span>
                    <span className="shrink-0 text-right"><span className="block text-sm font-bold text-slate-900">{money(order.totalAmount)}</span><span className={`mt-0.5 block text-[10px] font-semibold uppercase ${order.status === 'refunded' ? 'text-rose-600' : 'text-emerald-600'}`}>{order.status}</span></span>
                  </summary>
                  <div className="space-y-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 pl-10">
                    {(order.orderType || order.businessDate || order.deliveryAddressText || order.deliveryAddress) && <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500"><span>{order.orderType === 'delivery' ? 'Delivery' : order.orderType === 'retail' ? 'Retail sale' : order.orderType || 'Order'}</span>{order.businessDate && <span>Business day {String(order.businessDate).slice(0, 10)}</span>}{(order.deliveryAddressText || order.deliveryAddress) && <span className="break-words">Delivery: {order.deliveryAddressText || [order.deliveryAddress?.label, order.deliveryAddress?.street, order.deliveryAddress?.area, order.deliveryAddress?.city].filter(Boolean).join(', ')}</span>}</div>}
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      {(order.items || []).map((item, itemIndex) => {
                        const image = item.retailVariant?.product?.imageUrl || item.menuItem?.imageUrl || '';
                        const name = item.name || item.retailVariant?.product?.title || item.menuItem?.name || 'Item';
                        const options = (item.optionsSnapshot || []).map((option) => `${option.name}: ${option.value}`).join(' · ');
                        return <div key={item._id || `${order._id}-${itemIndex}`} className="flex items-center gap-3 border-b border-slate-100 px-3 py-2.5 last:border-b-0">
                          <div className="h-12 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100"><CustomerOrderImage src={image} alt={name} /></div>
                          <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-800">{name}</p><p className="mt-0.5 truncate text-[10px] text-slate-500">{[options, item.skuSnapshot ? `SKU ${item.skuSnapshot}` : ''].filter(Boolean).join(' · ') || ' '}</p></div>
                          <span className="shrink-0 text-right text-[10px] text-slate-500"><span className="block">Qty {Number(item.qty || 0)}</span><span>{money(item.unitPrice)}</span></span>
                          <span className="shrink-0 text-right text-xs font-semibold text-slate-800">{money(item.lineTotal ?? Number(item.qty || 0) * Number(item.unitPrice || 0))}</span>
                        </div>;
                      })}
                    </div>
                    <div className="space-y-1 border-t border-slate-200 pt-2 text-[11px] text-slate-500">{Number(order.subtotal || 0) > 0 && <p className="flex justify-between"><span>Subtotal</span><span>{money(order.subtotal)}</span></p>}{Number(order.taxAmount || 0) > 0 && <p className="flex justify-between"><span>Tax</span><span>{money(order.taxAmount)}</span></p>}{Number(order.deliveryChargeAmount || 0) > 0 && <p className="flex justify-between"><span>Delivery charge</span><span>{money(order.deliveryChargeAmount)}</span></p>}<p className="flex justify-between border-t border-slate-200 pt-1 font-bold text-slate-800"><span>Total</span><span>{money(order.totalAmount)}</span></p></div>
                  </div>
                </details>)}</div> : <p className="px-4 py-8 text-center text-sm text-slate-400">No lifetime transactions found.</p>}
              </section>
            </>}
          </div>
        </aside>
      </>, document.body)}
    </main>
  );
};

const Info = ({ icon: Icon, label, value }) => (
  <div className="flex min-w-0 gap-2.5"><Icon size={15} className="mt-0.5 shrink-0 text-slate-400" /><div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p><p className="mt-0.5 break-words text-sm font-medium text-slate-800">{value || '—'}</p></div></div>
);

export default Customers;
