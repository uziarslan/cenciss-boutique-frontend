import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Printer, RefreshCw, Search, RotateCcw, ShoppingBag, Store, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import api from '../api/axios';
import FloatingSelect from '../../../../components/UI/FloatingSelect';
import FloatingInput from '../../../../components/UI/FloatingInput';
import SearchableSelect from '../../../../components/UI/SearchableSelect';
import CustomerRegistrationForm from '../../../../components/UI/CustomerRegistrationForm';
import CustomerAddressBook from '../../../../components/UI/CustomerAddressBook';
import { useReceiptPrint } from '../components/Print/ReceiptPrintProvider';

const money = (amount) => `PKR ${Number(amount || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const requestId = () => globalThis.crypto?.randomUUID?.() || `return-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const ProductImage = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  return src && !failed
    ? <img src={src} alt={alt || ''} loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
    : <span className="grid h-full w-full place-items-center bg-slate-100 text-slate-400"><Store size={20} /></span>;
};

const BoutiqueReturnsScreen = () => {
  const navigate = useNavigate();
  const cashier = useSelector((state) => state.auth.cashier);
  const requestReceiptPrint = useReceiptPrint();
  const [transactionNumber, setTransactionNumber] = useState('');
  const [saleSuggestions, setSaleSuggestions] = useState([]);
  const [saleSearchLoading, setSaleSearchLoading] = useState(false);
  const [sale, setSale] = useState(null);
  const [lines, setLines] = useState({});
  const [refundMethod, setRefundMethod] = useState('store-credit');
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customers, setCustomers] = useState([]);
  const [customerSearchLoading, setCustomerSearchLoading] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', email: '', street: '', area: '', city: '' });
  const [savingCustomerProfile, setSavingCustomerProfile] = useState(false);
  const [exchangeCustomerMode, setExchangeCustomerMode] = useState('search');
  const [mode, setMode] = useState('exchange');
  const [lookupMethod, setLookupMethod] = useState('receipt');
  const [customerSales, setCustomerSales] = useState([]);
  const [customerCredits, setCustomerCredits] = useState([]);
  const [replacementSearch, setReplacementSearch] = useState('');
  const [replacementResults, setReplacementResults] = useState([]);
  const [replacementSearchLoading, setReplacementSearchLoading] = useState(false);
  const [replacementLines, setReplacementLines] = useState({});
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [cashTendered, setCashTendered] = useState('');
  const receiptOptions = useMemo(() => saleSuggestions.map((row) => ({
    value: row.transactionNumber,
    label: row.transactionNumber,
    meta: `${row.customer?.name || 'Walk-in'} · ${new Date(row.createdAt).toLocaleDateString()} · ${money(row.totalAmount)}`,
  })), [saleSuggestions]);
  const customerOptions = useMemo(() => customers.map((customer) => ({
    value: customer._id,
    label: customer.name || 'Customer',
    meta: [customer.phone, customer.email].filter(Boolean).join(' · '),
  })), [customers]);
  const replacementOptions = useMemo(() => replacementResults.map((variant) => ({
    value: variant._id,
    label: `${variant.product?.title || 'Product'}${variant.title && variant.title !== 'Default Title' ? ' · ' + variant.title : ''}`,
    meta: `${variant.sku || 'No SKU'} · ${variant.available ?? 0} available · ${money(variant.price)}`,
  })), [replacementResults]);

  const selectedLines = useMemo(() => Object.entries(lines).filter(([, line]) => Number(line.quantity) > 0), [lines]);
  const estimatedRefund = useMemo(() => selectedLines.reduce((sum, [index, line]) => {
    const source = sale?.items?.find((item) => item.index === Number(index));
    return sum + Number(source?.unitRefund || 0) * Number(line.quantity || 0);
  }, 0), [sale, selectedLines]);
  const selectedReplacements = Object.values(replacementLines).filter((line) => Number(line.quantity) > 0);
  const replacementTotal = selectedReplacements.reduce((sum, line) => sum + Number(line.variant.price || 0) * Number(line.quantity || 0), 0);
  const amountDue = Math.max(0, Math.round((replacementTotal - estimatedRefund + Number.EPSILON) * 100) / 100);
  const creditBalance = Math.max(0, Math.round((estimatedRefund - replacementTotal + Number.EPSILON) * 100) / 100);
  const exchangeWindowDays = Number(sale?.outlet?.retailExchangeWindowDays ?? 30);
  const exchangeExpired = sale && (!exchangeWindowDays || Date.now() > new Date(sale.createdAt).getTime() + exchangeWindowDays * 86400000);

  const openExchangeReceipt = (printData) => {
    const exchange = printData.exchange || {};
    const storeCredit = exchange.storeCreditIssued || null;
    const replacementItems = printData.replacementItems || [];
    const amountCollected = Number(exchange.amountCollected || 0);
    return requestReceiptPrint({
      outletName: printData.outletName || sale?.outlet?.name || 'Boutique outlet',
      cashierName: cashier?.name || 'Cashier',
      transaction: {
        transactionNumber: exchange.exchangeNumber || 'Exchange',
        createdAt: exchange.createdAt || new Date().toISOString(),
        status: 'completed',
        orderType: 'retail',
        customer: printData.customer || exchange.customer || null,
        subtotal: Number(exchange.replacementValue || 0),
        totalAmount: Number(exchange.replacementValue || 0),
        discountAmount: 0,
        taxAmount: 0,
        serviceChargeAmount: 0,
        paymentMethod: amountCollected > 0 ? (printData.paymentMethod || exchange.paymentMethod || 'cash') : storeCredit ? 'store-credit' : 'cash',
        cashTendered: Number(printData.cashTendered || 0),
        storeCreditRedeemed: 0,
        items: replacementItems.map((item) => ({
          name: item.name,
          sku: item.sku,
          qty: Number(item.quantity || 0),
          unitPrice: Number(item.unitPrice || 0),
          lineTotal: Number(item.lineTotal || 0),
        })),
        exchangeReceipt: {
          exchangeNumber: exchange.exchangeNumber || '',
          originalReceipt: printData.originalReceipt || '',
          replacementReceipt: exchange.replacementSale?.transactionNumber || '',
          returnedItems: printData.returnedItems || [],
          returnedValue: Number(exchange.returnedValue || 0),
          replacementItems,
          replacementValue: Number(exchange.replacementValue || 0),
          amountCollected,
          paymentMethod: printData.paymentMethod || exchange.paymentMethod || 'cash',
          cashTendered: Number(printData.cashTendered || 0),
          storeCreditIssued: storeCredit,
          reason: printData.reason || '',
        },
      },
    });
  };

  useEffect(() => {
    const query = customerQuery.trim();
    if (query.length < 3) {
      setCustomers([]);
      setCustomerSearchLoading(false);
      return undefined;
    }
    let active = true;
    setCustomers([]);
    setCustomerSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await api.get('/api/customers/search', { params: { q: query } });
        if (active) setCustomers(response.data?.data || []);
      } catch {
        if (active) setCustomers([]);
      } finally {
        if (active) setCustomerSearchLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [customerQuery]);

  useEffect(() => {
    const query = transactionNumber.trim();
    if (sale?.transactionNumber === query) {
      setSaleSuggestions([]);
      setSaleSearchLoading(false);
      return undefined;
    }
    if (query.length < 3) {
      setSaleSuggestions([]);
      setSaleSearchLoading(false);
      return undefined;
    }
    let active = true;
    setSaleSuggestions([]);
    setSaleSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await api.get('/api/pos/retail-returnable', { params: { q: query } });
        if (active) {
          setSaleSuggestions(response.data?.data?.sales || []);
        }
      } catch {
        if (active) setSaleSuggestions([]);
      } finally {
        if (active) setSaleSearchLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [transactionNumber, mode, sale?.transactionNumber]);

  useEffect(() => {
    const query = replacementSearch.trim();
    if (!sale?.outlet?._id || mode !== 'exchange' || query.length < 2) {
      setReplacementResults([]);
      setReplacementSearchLoading(false);
      return undefined;
    }
    let active = true;
    setReplacementResults([]);
    setReplacementSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await api.get('/api/shopify/catalog', { params: { q: query, outletId: sale.outlet._id, limit: 30, stock: 'in' } });
        if (active) {
          setReplacementResults(response.data?.data?.items || []);
        }
      } catch {
        if (active) setReplacementResults([]);
      } finally {
        if (active) setReplacementSearchLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [replacementSearch, sale?.outlet?._id, mode]);

  const lookupSale = async (event) => {
    event.preventDefault();
    if (!transactionNumber.trim()) return;
    setWorking(true);
    setReceipt(null);
    try {
      const response = await api.get('/api/pos/retail-returnable', { params: { transactionNumber: transactionNumber.trim() } });
      const data = response.data?.data?.sale;
      await chooseSale(data);
      if (!data) toast.error('Sale could not be found.');
    } catch (error) {
      setSale(null);
      toast.error(error.response?.data?.message || 'Could not find this POS sale. Shopify orders must be refunded in Shopify.');
    } finally { setWorking(false); }
  };

  const setLine = (index, changes) => setLines((current) => ({ ...current, [index]: { ...current[index], ...changes } }));

  const selectCustomer = async (customer) => {
    setSelectedCustomer(customer);
    const defaultAddress = (customer?.addresses || []).find((address) => address.isDefault) || customer?.addresses?.[0] || null;
    setSelectedAddressId(defaultAddress?._id ? String(defaultAddress._id) : '');
    setCustomers([]);
    setCustomerQuery('');
    if (!customer?._id) return;
    try {
      const creditsResponse = await api.get(`/api/customers/${customer._id}/store-credits`);
      setCustomerCredits(creditsResponse.data?.data || []);
    } catch { setCustomerCredits([]); }
    if (mode !== 'exchange' || !customer?._id) return;
    try {
      const response = await api.get('/api/pos/retail-returnable', { params: { customerId: customer._id } });
      setCustomerSales(response.data?.data?.sales || []);
    } catch (error) { toast.error(error.response?.data?.message || 'Could not find this customer’s boutique purchases.'); }
  };

  const chooseSale = async (data) => {
    setSale(data || null);
    setSaleSuggestions([]);
    setCustomerSales([]);
    setReplacementLines({});
    setReplacementSearch('');
    setReplacementResults([]);
    setLines(Object.fromEntries((data?.items || []).map((item) => [item.index, { quantity: 0, restock: true, condition: 'resalable' }])));
    if (data?.customer) await selectCustomer(data.customer);
  };

  const addReplacement = (variant) => {
    setReplacementLines((current) => ({
      ...current,
      [variant._id]: current[variant._id]
        ? { ...current[variant._id], quantity: Math.min(Number(variant.available ?? 9999), Number(current[variant._id].quantity) + 1) }
        : { variant, quantity: 1 },
    }));
    setReplacementSearch('');
  };

  const submitExchange = async () => {
    if (!sale || !selectedLines.length || !selectedReplacements.length) return toast.error('Choose a returned item and a replacement item.');
    if (creditBalance > 0 && !selectedCustomer) return toast.error('Select a customer profile to receive the remaining value as store credit.');
    if (exchangeExpired) return toast.error('This sale is outside the boutique exchange period.');
    if (reason.trim().length < 3) return toast.error('Enter an exchange reason.');
    if (paymentMethod === 'cash' && Number(cashTendered || amountDue) < amountDue) return toast.error('Cash received is less than the balance due.');
    setWorking(true);
    try {
      const response = await api.post('/api/pos/retail-exchanges', {
        clientExchangeId: requestId(), saleTransactionId: sale._id, customerId: selectedCustomer?._id,
        reason: reason.trim(), paymentMethod, cashTendered: cashTendered || amountDue,
        returnedLines: selectedLines.map(([index, line]) => ({ originalSaleItemIndex: Number(index), quantity: Number(line.quantity) })),
        replacementLines: selectedReplacements.map((line) => ({ variantId: line.variant._id, quantity: Number(line.quantity) })),
      });
      const exchange = response.data?.data?.exchange || {};
      const printData = {
        exchange,
        originalReceipt: sale.transactionNumber,
        outletName: sale.outlet?.name || 'Boutique outlet',
        customer: selectedCustomer || sale.customer || null,
        reason: reason.trim(),
        paymentMethod,
        cashTendered: paymentMethod === 'cash' ? Number(cashTendered || amountDue) : 0,
        returnedItems: selectedLines.map(([index, line]) => {
          const item = sale.items.find((candidate) => candidate.index === Number(index));
          return { name: item?.name || 'Returned item', sku: item?.sku || item?.barcode || '', quantity: Number(line.quantity), unitPrice: Number(item?.unitRefund || 0), lineTotal: Number(item?.unitRefund || 0) * Number(line.quantity) };
        }),
        replacementItems: selectedReplacements.map((line) => ({
          name: `${line.variant.product?.title || 'Product'}${line.variant.title && line.variant.title !== 'Default Title' ? ' · ' + line.variant.title : ''}`,
          sku: line.variant.sku || '',
          quantity: Number(line.quantity),
          unitPrice: Number(line.variant.price || 0),
          lineTotal: Number(line.variant.price || 0) * Number(line.quantity),
        })),
      };
      setReceipt({ ...exchange, kind: 'exchange', printData });
      void openExchangeReceipt(printData);
      toast.success('Exchange recorded. Inventory sync to Shopify is queued.');
      setSale(null); setLines({}); setReplacementLines({}); setTransactionNumber(''); setReason(''); setCustomerSales([]);
    } catch (error) { toast.error(error.response?.data?.message || 'Exchange could not be recorded.'); }
    finally { setWorking(false); }
  };

  const createCustomer = async () => {
    if (!newCustomer.phone.trim()) return toast.error('Enter a phone number for the customer profile.');
    setSavingCustomerProfile(true);
    try {
      const response = await api.post('/api/customers', newCustomer);
      let customer = response.data?.data || null;
      if (customer && (newCustomer.street.trim() || newCustomer.area.trim() || newCustomer.city.trim())) {
        const addressResponse = await api.post(`/api/customers/${customer._id}/addresses`, {
          label: 'Home', street: newCustomer.street, area: newCustomer.area, city: newCustomer.city, isDefault: true,
        });
        customer = { ...customer, addresses: addressResponse.data?.data || [] };
      }
      await selectCustomer(customer);
      setCustomers([]);
      toast.success('Customer profile saved.');
    } catch (error) { toast.error(error.response?.data?.message || 'Could not save customer profile.'); }
    finally { setSavingCustomerProfile(false); }
  };

  const submitReturn = async () => {
    if (!sale || selectedLines.length === 0) return toast.error('Choose at least one quantity to return.');
    if (reason.trim().length < 3) return toast.error('Enter a return reason.');
    setWorking(true);
    try {
      const response = await api.post('/api/pos/retail-returns', {
        clientReturnId: requestId(),
        saleTransactionId: sale._id,
        refundMethod,
        customerId: refundMethod === 'store-credit' ? selectedCustomer?._id : undefined,
        reason: reason.trim(),
        lines: selectedLines.map(([index, line]) => ({ originalSaleItemIndex: Number(index), ...line })),
      });
      setReceipt(response.data?.data?.return || null);
      toast.success('Return recorded.');
      setSale(null);
      setLines({});
      setTransactionNumber('');
      setReason('');
            setSelectedCustomer(null); setSelectedAddressId('');
    } catch (error) { toast.error(error.response?.data?.message || 'Return could not be recorded.'); }
    finally { setWorking(false); }
  };

  const profileRequired = mode === 'return' && refundMethod === 'store-credit' && !selectedCustomer;
  const canSubmit = Boolean(sale && selectedLines.length && reason.trim().length >= 3 && (
    mode === 'return' ? !profileRequired : selectedReplacements.length && !exchangeExpired && (creditBalance <= 0 || selectedCustomer)
  ));
  const activeCredits = customerCredits.filter((credit) => credit.status === 'active' && Number(credit.balance) > 0);

  return (
    <main className="mx-auto max-w-7xl space-y-5 py-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-indigo-600">Boutique POS</p><h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">Returns &amp; exchanges</h1><p className="mt-1 text-sm text-slate-500">Find the original receipt, choose items, and settle the difference.</p></div>
        <button onClick={() => navigate('/terminal/pos')} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"><ArrowLeft size={16} />Back to sale</button>
      </header>

      <div className="flex gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <button type="button" onClick={() => { setMode('exchange'); setLookupMethod('receipt'); }} className={'flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold ' + (mode === 'exchange' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50')}><RotateCcw size={16} />Exchange</button>
        <button type="button" onClick={() => { setMode('return'); setLookupMethod('receipt'); }} className={'flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold ' + (mode === 'return' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50')}><ShoppingBag size={16} />Return</button>
      </div>

      {receipt && <section className="flex flex-wrap items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-emerald-700"><Check size={18} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold">{receipt.kind === 'exchange' ? 'Exchange ' + receipt.exchangeNumber + ' completed' : 'Return ' + receipt.returnNumber + ' recorded'}</p>
          <p className="mt-1 text-sm">{receipt.kind === 'exchange' ? 'Replacement value ' + money(receipt.replacementValue) : 'Refund total ' + money(receipt.refundAmount)}{receipt.amountCollected > 0 ? ' · Collected ' + money(receipt.amountCollected) : ''}</p>
          {(receipt.storeCreditIssued || receipt.storeCredit) && <p className="mt-1 text-sm">Store credit <span className="rounded bg-white px-2 py-0.5 font-mono font-bold">{receipt.storeCreditIssued?.code || receipt.storeCredit?.code}</span> · balance {money(receipt.storeCreditIssued?.balance || receipt.storeCredit?.balance)}</p>}
        </div>
        {receipt.kind === 'exchange' && receipt.printData && <button type="button" onClick={() => void openExchangeReceipt(receipt.printData)} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-bold text-emerald-800 shadow-sm hover:bg-emerald-100"><Printer size={14} />Print slip again</button>}
      </section>}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-4"><h2 className="font-bold text-slate-900">Find a purchase</h2><p className="mt-1 text-xs text-slate-500">Choose one way to look it up.</p></div>
        <div className="mb-4 flex w-fit rounded-xl bg-slate-100 p-1">
          <button type="button" onClick={() => setLookupMethod('receipt')} className={'rounded-lg px-4 py-2 text-sm font-semibold ' + (lookupMethod === 'receipt' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500')}>Receipt number</button>
          {mode === 'exchange' && <button type="button" onClick={() => setLookupMethod('customer')} className={'rounded-lg px-4 py-2 text-sm font-semibold ' + (lookupMethod === 'customer' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500')}>Customer</button>}
        </div>

        {lookupMethod === 'receipt' && <form onSubmit={lookupSale} className="flex flex-col gap-2 sm:flex-row"><div className="min-w-0 flex-1"><SearchableSelect options={receiptOptions} value={transactionNumber} onChange={(value) => { const row = saleSuggestions.find((item) => item.transactionNumber === value); if (row) { setTransactionNumber(row.transactionNumber); void chooseSale(row); } }} onSearchChange={(value) => { setTransactionNumber(value); setSale(null); setLines({}); }} placeholder="Type a POS receipt number…" searchPlaceholder="Search receipt number…" loading={saleSearchLoading} emptyMessage="No matching POS receipts." clearSearchOnOpen={false} clearSearchOnClose={false} /></div><button disabled={working || !transactionNumber.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Search size={15} />Open receipt</button></form>}

        {mode === 'exchange' && lookupMethod === 'customer' && <div className="space-y-3"><SearchableSelect options={customerOptions} value={selectedCustomer?._id || ''} onChange={(id) => { const customer = customers.find((item) => item._id === id); if (customer) void selectCustomer(customer); }} onSearchChange={setCustomerQuery} placeholder="Find a customer profile…" searchPlaceholder="Search name, phone, or email…" loading={customerSearchLoading} emptyMessage="No matching customer profile found." />
          {selectedCustomer && <div className="border-t border-slate-100 pt-3"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold text-slate-800">{selectedCustomer.name || 'Customer'} <span className="font-normal text-slate-500">· {selectedCustomer.phone}</span></p><button type="button" onClick={() => { setSelectedCustomer(null); setSelectedAddressId(''); setCustomerSales([]); }} className="text-xs font-semibold text-slate-500 hover:text-slate-800">Clear</button></div><div className="mt-3"><CustomerAddressBook customer={selectedCustomer} value={selectedAddressId} onSelectAddress={(address) => setSelectedAddressId(address?._id ? String(address._id) : '')} onCustomerChange={setSelectedCustomer} label="Customer addresses" /></div>{activeCredits.length > 0 && <p className="mt-1 text-xs text-indigo-700">{activeCredits.length} active store credit(s) on this profile</p>}{customerSales.length > 0 ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{customerSales.map((row) => <button key={row._id} type="button" onClick={() => void chooseSale(row)} className="rounded-xl border border-slate-200 p-3 text-left hover:border-indigo-300"><b className="block text-sm">{row.transactionNumber}</b><span className="text-xs text-slate-500">{new Date(row.createdAt).toLocaleDateString()} · {money(row.totalAmount)}</span></button>)}</div> : <p className="mt-2 text-xs text-slate-500">No purchases are linked to this profile yet. <button type="button" onClick={() => setLookupMethod('receipt')} className="font-bold text-indigo-700 hover:underline">Search by receipt instead.</button></p>}</div>}
        </div>}
      </section>

      {sale && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_350px]"><div className="space-y-5">
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:p-5"><div><p className="text-xs font-bold uppercase tracking-wide text-slate-400">Selected receipt</p><h2 className="mt-1 text-lg font-extrabold text-slate-950">{sale.transactionNumber}</h2><p className="mt-1 text-xs text-slate-500">{sale.customer?.name || selectedCustomer?.name || 'Walk-in customer'} · {sale.outlet?.name || 'Boutique outlet'} · {new Date(sale.createdAt).toLocaleString()}</p></div><div className="rounded-xl bg-slate-50 px-3 py-2"><p className="text-[10px] font-bold uppercase text-slate-400">Original total</p><b className="text-sm">{money(sale.totalAmount)}</b></div></div>
          {mode === 'exchange' && <div className={'mx-4 mt-4 rounded-xl p-3 text-xs ' + (exchangeExpired ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900')}>{exchangeWindowDays === 0 ? 'Exchanges are disabled for this outlet.' : exchangeExpired ? 'Outside the ' + exchangeWindowDays + '-day exchange period.' : 'Exchange window: ' + exchangeWindowDays + ' days. Cashier must refuse damaged or altered items.'}</div>}
          <div className="p-4 sm:p-5"><div className="mb-3"><h3 className="font-bold text-slate-900">2. {mode === 'exchange' ? 'Choose items to exchange' : 'Choose items to return'}</h3><p className="mt-1 text-xs text-slate-500">Select the quantity being brought back.</p></div><div className="space-y-3">{sale.items.map((item) => <article key={item.index} className="grid gap-3 rounded-2xl border border-slate-200 p-3 sm:grid-cols-[72px_minmax(0,1fr)_150px] sm:items-center"><div className="h-20 w-[72px] overflow-hidden rounded-xl bg-slate-100"><ProductImage src={item.imageUrl} alt={item.name} /></div><div className="min-w-0"><h4 className="line-clamp-2 text-sm font-bold">{item.name}</h4><p className="mt-1 truncate text-xs text-slate-500">{item.sku || item.barcode || 'No SKU'}</p><p className="mt-1 text-xs text-slate-500">{money(item.unitRefund)} / unit · {item.remainingQuantity} remaining</p></div><FloatingInput label={mode === 'exchange' ? 'Quantity to exchange' : 'Quantity to return'} type="number" min="0" max={item.remainingQuantity} step="1" disabled={item.remainingQuantity <= 0} value={lines[item.index]?.quantity ?? 0} onChange={(event) => setLine(item.index, { quantity: Math.min(item.remainingQuantity, Math.max(0, Number(event.target.value) || 0)) })} />{mode === 'return' && <div className="grid gap-3 border-t border-slate-100 pt-3 sm:col-span-3 sm:grid-cols-2"><FloatingSelect label="Item condition" options={[{ value: 'resalable', label: 'Resalable' }, { value: 'damaged', label: 'Damaged' }, { value: 'altered', label: 'Altered' }, { value: 'other', label: 'Other' }]} value={lines[item.index]?.condition || 'resalable'} onChange={(value) => setLine(item.index, { condition: value, restock: value === 'resalable' })} searchable={false} /><label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={!!lines[item.index]?.restock} disabled={lines[item.index]?.condition !== 'resalable'} onChange={(event) => setLine(item.index, { restock: event.target.checked })} />Return to sellable stock</label></div>}</article>)}</div></div>
        </section>

        {mode === 'exchange' && <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><h3 className="font-bold text-slate-900">3. Choose replacement items</h3><p className="mb-3 mt-1 text-xs text-slate-500">Search by style, size, SKU, or barcode. In-stock items only.</p><SearchableSelect options={replacementOptions} value="" onChange={(id) => { const variant = replacementResults.find((item) => item._id === id); if (variant) addReplacement(variant); }} onSearchChange={setReplacementSearch} placeholder="Choose a replacement item…" searchPlaceholder="Search by style, size, SKU, or barcode…" loading={replacementSearchLoading} emptyMessage="No in-stock products match." panelMinWidth={480} renderOption={(option) => { const variant = replacementResults.find((item) => item._id === option.value); return <span className="flex min-w-0 flex-1 items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-3"><span className="h-14 w-12 shrink-0 overflow-hidden rounded-lg bg-slate-100"><ProductImage src={variant?.product?.imageUrl} alt={variant?.product?.title} /></span><span className="min-w-0"><b className="block truncate text-sm">{option.label}</b><span className="text-xs text-slate-500">{variant?.sku || 'No SKU'} · {variant?.available ?? 0} available</span></span></span><b className="shrink-0 text-sm text-indigo-700">{money(variant?.price)}</b></span> }} />
          {selectedReplacements.length > 0 && <div className="mt-4 space-y-2">{selectedReplacements.map((line) => <article key={line.variant._id} className="flex items-center gap-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3"><span className="h-14 w-12 shrink-0 overflow-hidden rounded-lg"><ProductImage src={line.variant.product?.imageUrl} alt={line.variant.product?.title} /></span><div className="min-w-0 flex-1"><b className="block truncate text-sm">{line.variant.product?.title || 'Product'}{line.variant.title && line.variant.title !== 'Default Title' ? ' · ' + line.variant.title : ''}</b><span className="text-xs text-slate-500">{money(line.variant.price)} each · {line.variant.available ?? 0} in stock</span></div><FloatingInput label="Qty" className="w-20" aria-label="Replacement quantity" type="number" min="1" max={line.variant.available ?? 9999} value={line.quantity} onChange={(event) => setReplacementLines((current) => ({ ...current, [line.variant._id]: { ...current[line.variant._id], quantity: Math.min(Number(line.variant.available ?? 9999), Math.max(1, Number(event.target.value) || 1)) } }))} /><button type="button" onClick={() => setReplacementLines((current) => { const next = { ...current }; delete next[line.variant._id]; return next; })} aria-label="Remove replacement" className="p-2 text-slate-400 hover:text-rose-600"><X size={16} /></button></article>)}</div>}
        </section>}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20"><section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><h3 className="font-bold text-slate-900">{mode === 'exchange' ? 'Exchange summary' : 'Return summary'}</h3><div className="mt-4 space-y-3 text-sm"><div className="flex justify-between text-slate-600"><span>{mode === 'exchange' ? 'Returned item value' : 'Refund amount'}</span><b>{money(estimatedRefund)}</b></div>{mode === 'exchange' && <div className="flex justify-between text-slate-600"><span>Replacement total</span><b>{money(replacementTotal)}</b></div>}<div className="border-t border-slate-100 pt-3"><div className="flex items-center justify-between rounded-xl bg-slate-900 px-3 py-3 text-white"><span className="text-xs text-slate-300">{mode === 'return' ? 'Refund total' : amountDue > 0 ? 'Customer pays' : creditBalance > 0 ? 'Store credit due' : 'Balance'}</span><b className="text-lg">{money(mode === 'return' ? estimatedRefund : amountDue || creditBalance)}</b></div></div></div>
        <FloatingInput as="textarea" label="Reason" className="mt-4" value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} placeholder={mode === 'exchange' ? 'Size change, style change…' : 'Fit, defect, wrong item…'} />
        {mode === 'exchange' ? <div className="mt-4 space-y-3">
          {creditBalance > 0 && (
            <div className="rounded-2xl border border-indigo-100 bg-white p-3 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">Store credit</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">Choose who should receive the remaining value.</p>
                </div>
                <span className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700">{money(creditBalance)}</span>
              </div>
              {selectedCustomer ? (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <span className="min-w-0"><b className="block truncate text-sm text-slate-900">{selectedCustomer.name || 'Customer'}</b><span className="text-xs text-slate-500">{selectedCustomer.phone}</span></span>
                    <button type="button" onClick={() => { setSelectedCustomer(null); setSelectedAddressId(''); setCustomerSales([]); setCustomerCredits([]); setExchangeCustomerMode('search'); }} className="shrink-0 text-xs font-bold text-indigo-700 hover:text-indigo-900">Change</button>
                  </div>
                  <CustomerAddressBook customer={selectedCustomer} value={selectedAddressId} onSelectAddress={(address) => setSelectedAddressId(address?._id ? String(address._id) : '')} onCustomerChange={setSelectedCustomer} label="Customer addresses" />
                </div>
              ) : (
                <div className="mt-3">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                    <button type="button" onClick={() => setExchangeCustomerMode('search')} className={'rounded-lg px-2 py-2 text-xs font-semibold transition ' + (exchangeCustomerMode === 'search' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>Find customer</button>
                    <button type="button" onClick={() => { setExchangeCustomerMode('register'); setCustomerQuery(''); setCustomers([]); }} className={'rounded-lg px-2 py-2 text-xs font-semibold transition ' + (exchangeCustomerMode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>New customer</button>
                  </div>
                  {exchangeCustomerMode === 'search' ? (
                    <div className="pt-3"><SearchableSelect options={customerOptions} value="" onChange={(id) => { const customer = customers.find((item) => item._id === id); if (customer) void selectCustomer(customer); }} onSearchChange={setCustomerQuery} placeholder="Find customer profile…" searchPlaceholder="Search name, phone, or email…" loading={customerSearchLoading} emptyMessage="No matching profile found. Choose New customer to register this walk-in." /></div>
                  ) : (
                    <CustomerRegistrationForm customer={newCustomer} onChange={(field, value) => setNewCustomer((current) => ({ ...current, [field]: value }))} onSubmit={createCustomer} saving={savingCustomerProfile} onCancel={() => setExchangeCustomerMode('search')} />
                  )}
                </div>
              )}
            </div>
          )}
          {amountDue > 0 && <><FloatingSelect label="Payment method for balance" options={[{ value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }, { value: 'online-transfer', label: 'Online transfer' }]} value={paymentMethod} onChange={setPaymentMethod} searchable={false} />{paymentMethod === 'cash' && <FloatingInput label="Cash received" type="number" min={amountDue} step="0.01" value={cashTendered} onChange={(event) => setCashTendered(event.target.value)} placeholder={String(amountDue)} />}</>}
        </div> : <div className="mt-4 space-y-3">
          {selectedCustomer && <CustomerAddressBook customer={selectedCustomer} value={selectedAddressId} onSelectAddress={(address) => setSelectedAddressId(address?._id ? String(address._id) : '')} onCustomerChange={setSelectedCustomer} label="Customer addresses" />}
          <FloatingSelect label="Refund method" options={[{ value: 'store-credit', label: 'Issue store credit' }, { value: 'cash', label: 'Cash refund' }, { value: 'card', label: 'Card refund' }, { value: 'online-transfer', label: 'Online transfer' }]} value={refundMethod} onChange={setRefundMethod} searchable={false} />
          {refundMethod === 'store-credit' && <div className="rounded-xl bg-indigo-50 p-3">
            <p className="text-xs font-bold text-indigo-950">Credit goes to a customer profile</p>
            {selectedCustomer ? <div className="mt-2 flex items-center justify-between gap-2 text-xs"><span className="font-semibold">{selectedCustomer.name || 'Customer'} · {selectedCustomer.phone}</span><button type="button" onClick={() => setSelectedCustomer(null)} className="font-bold text-indigo-700">Change</button></div> : <>
              <div className="relative mt-2"><SearchableSelect options={customerOptions} value={selectedCustomer?._id || ''} onChange={(id) => { const customer = customers.find((item) => item._id === id); if (customer) void selectCustomer(customer); }} onSearchChange={setCustomerQuery} placeholder="Find a customer profile…" searchPlaceholder="Search name, phone, or email…" loading={customerSearchLoading} emptyMessage="No matching profile. Register below if this is a new customer." /></div>
              <details className="mt-3 rounded-lg bg-white p-3"><summary className="cursor-pointer text-xs font-bold text-indigo-800">Register a new customer</summary><div className="mt-3 grid gap-3"><FloatingInput label="Name" value={newCustomer.name} onChange={(event) => setNewCustomer((current) => ({ ...current, name: event.target.value }))} /><FloatingInput label="Phone (required)" value={newCustomer.phone} onChange={(event) => setNewCustomer((current) => ({ ...current, phone: event.target.value }))} /><FloatingInput label="Email (optional)" type="email" value={newCustomer.email} onChange={(event) => setNewCustomer((current) => ({ ...current, email: event.target.value }))} /><FloatingInput label="Street address (optional)" value={newCustomer.street} onChange={(event) => setNewCustomer((current) => ({ ...current, street: event.target.value }))} /><div className="grid grid-cols-2 gap-3"><FloatingInput label="Area" value={newCustomer.area} onChange={(event) => setNewCustomer((current) => ({ ...current, area: event.target.value }))} /><FloatingInput label="City" value={newCustomer.city} onChange={(event) => setNewCustomer((current) => ({ ...current, city: event.target.value }))} /></div><button type="button" disabled={savingCustomerProfile} onClick={createCustomer} className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{savingCustomerProfile ? 'Saving customer…' : 'Save and select'}</button></div></details>
            </>}
          </div>}
        </div>}
        <button type="button" onClick={mode === 'exchange' ? submitExchange : submitReturn} disabled={working || !canSubmit} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45">{working ? <RefreshCw size={16} className="animate-spin" /> : mode === 'exchange' ? <RotateCcw size={16} /> : <Check size={16} />}{working ? 'Saving…' : mode === 'exchange' ? 'Complete exchange' : 'Record return'}</button><p className="mt-2 text-center text-[11px] text-slate-400">{mode === 'exchange' ? 'Stock changes are recorded and Shopify sync is queued.' : 'Refund and inventory changes are recorded together.'}</p>
      </section></aside></div>}

      {!sale && !receipt && <section className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center"><div><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600"><Search size={21} /></span><h2 className="mt-3 font-bold text-slate-900">Start with a receipt or customer</h2><p className="mt-1 max-w-sm text-sm text-slate-500">Search above to load the original items and continue with the {mode}.</p></div></section>}
    </main>
  );
};

export default BoutiqueReturnsScreen;
