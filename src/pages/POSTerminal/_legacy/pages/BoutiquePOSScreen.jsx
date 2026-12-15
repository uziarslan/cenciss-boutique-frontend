import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Barcode, Check, ChevronDown, Copy, Minus, Percent, Plus, RefreshCw, Search, ShoppingBag, Tag, Trash2, UserRound, WalletCards, WifiOff, X, Truck, ClipboardList } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api/axios';
import { QUEUE_EVENT } from '../components/Layout/BoutiquePOSLayout';
import { useReceiptPrint } from '../components/Print/ReceiptPrintProvider';
import FloatingSelect from '../../../../components/UI/FloatingSelect';
import FloatingInput from '../../../../components/UI/FloatingInput';
import SearchableSelect from '../../../../components/UI/SearchableSelect';
import CustomerRegistrationForm from '../../../../components/UI/CustomerRegistrationForm';
import CustomerAddressBook, { formatCustomerAddress } from '../../../../components/UI/CustomerAddressBook';
import useQueryState from '../../../../hooks/useQueryState';
import { hasEffectivePermission } from '../../../../config/permissions';
import usePromoQuote from '../hooks/usePromoQuote';

const CATALOG_TTL = 1000 * 60 * 60 * 24 * 30;
const inputCls = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100';
const formatPKR = (value) => `PKR ${Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;
const transactionPromo = (quote) => quote ? { code: quote.code, name: quote.name, type: quote.type, value: quote.value, maxDiscount: quote.maxDiscount, amount: quote.amount } : undefined;
const variantName = (variant) => [variant.product?.title || variant.title || 'Product', variant.title && variant.title !== 'Default Title' ? variant.title : ''].filter(Boolean).join(' · ');
const catalogKey = (outletId) => `boutique_catalog_v1:${outletId || 'unknown'}`;
const queueKey = (cashierId) => `boutique_retail_queue_v1:${cashierId || 'unknown'}`;
const makeId = () => globalThis.crypto?.randomUUID?.() || `retail-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const readJson = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};

const BoutiquePOSScreen = () => {
  const session = useSelector((state) => state.session.session);
  const cashier = useSelector((state) => state.auth.cashier);
  const outletId = String(session?.outlet?._id || session?.outlet || '');
  const outletCode = String(session?.outlet?.code || cashier?.outletCode || '');
  const cashierId = String(cashier?.id || cashier?._id || '');
  const [catalog, setCatalog] = useState([]);
  const [cart, setCart] = useState([]);
  const [queue, setQueue] = useState([]);
  const [search, setSearch] = useQueryState('search', '');
  const [selectedCategory, setSelectedCategory] = useQueryState('category', 'all');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [deliveryOrderMode, setDeliveryOrderMode] = useState(false);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [selectedDeliveryAddressId, setSelectedDeliveryAddressId] = useState('');
  const [initialPaymentAmount, setInitialPaymentAmount] = useState('');
  const [initialPaymentMethod, setInitialPaymentMethod] = useState('cash');
  const [initialPaymentReference, setInitialPaymentReference] = useState('');
  const [deliveryOrders, setDeliveryOrders] = useState([]);
  const [deliveryOrdersOpen, setDeliveryOrdersOpen] = useState(false);
  const [deliveryOrderSearch, setDeliveryOrderSearch] = useState('');
  const [deliveryOrderFilter, setDeliveryOrderFilter] = useState('all');
  const [orderPaymentDrafts, setOrderPaymentDrafts] = useState({});
  const [discountMode, setDiscountMode] = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [saleCustomer, setSaleCustomer] = useState(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine);
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoInput, setPromoInput] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoRetry, setPromoRetry] = useState(0);
  const promoCartKey = JSON.stringify(cart.map((item) => ({ variantId: item.variantId, quantity: item.qty })));
  const { quote: promoQuote, error: promoError, setQuote: setPromoQuote, setError: setPromoError, signature: promoSignature } = usePromoQuote({
    code: promoCode, sessionId: session?._id, customerId: saleCustomer?._id, cartKey: promoCartKey, online, retry: promoRetry,
  });
  const clearPromo = () => { setPromoCode(''); setPromoInput(''); setPromoQuote(null); setPromoError(''); };
  const applyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    if (!code || !cart.length || !online) return;
    setDiscountValue(''); setPromoQuote(null); setPromoError(''); setPromoCode(code); setPromoRetry((n) => n + 1);
  };
  const [cashTendered, setCashTendered] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerMatches, setCustomerMatches] = useState([]);
  const [customerSearchLoading, setCustomerSearchLoading] = useState(false);
  const [customerPanelOpen, setCustomerPanelOpen] = useState(false);
  const [customerFormOpen, setCustomerFormOpen] = useState(false);
  const [customerSaving, setCustomerSaving] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', email: '', street: '', area: '', city: '' });
  const [storeCreditCode, setStoreCreditCode] = useState('');
  const [storeCreditRecord, setStoreCreditRecord] = useState(null);
  const [storeCreditUse, setStoreCreditUse] = useState('');
  const [creditPanelOpen, setCreditPanelOpen] = useState(false);
  const [discountPanelOpen, setDiscountPanelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(null);
  const requestReceiptPrint = useReceiptPrint();
  const searchRef = useRef(null);
  const customerCreditLookupRef = useRef(0);
  const promoAttemptRef = useRef(null);
  const syncQueueRef = useRef(() => {});
  const byBarcode = useMemo(() => new Map(catalog.filter((item) => item.barcode).map((item) => [String(item.barcode).toLowerCase(), item])), [catalog]);
  const customerOptions = useMemo(() => customerMatches.map((customer) => ({
    value: customer._id,
    label: customer.name || 'Customer',
    meta: [customer.phone, customer.email].filter(Boolean).join(' · '),
  })), [customerMatches]);

  const persistQueue = useCallback((next) => {
    setQueue(next);
    localStorage.setItem(queueKey(cashierId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(QUEUE_EVENT, { detail: { count: next.length } }));
  }, [cashierId]);

  const selectSaleCustomer = async (customer) => {
    const lookupId = ++customerCreditLookupRef.current;
    setSaleCustomer(customer);
    const defaultAddress = (customer?.addresses || []).find((address) => address.isDefault) || customer?.addresses?.[0] || null;
    setSelectedDeliveryAddressId(defaultAddress?._id ? String(defaultAddress._id) : '__one_time_address__');
    setDeliveryAddress(defaultAddress ? formatCustomerAddress(defaultAddress) : '');
    setStoreCreditCode('');
    setStoreCreditRecord(null);
    setStoreCreditUse('');
    if (!customer?._id) return;
    try {
      const response = await api.get(`/api/customers/${customer._id}/store-credits`);
      if (lookupId !== customerCreditLookupRef.current) return;
      const now = Date.now();
      const credit = (response.data?.data || []).find((item) => {
        const creditOutletId = String(item.outlet?._id || item.outlet || '');
        return item.status === 'active'
          && Number(item.balance || 0) > 0
          && creditOutletId === outletId
          && (!item.expiresAt || new Date(item.expiresAt).getTime() > now);
      });
      if (!credit) return;
      setStoreCreditCode(credit.code || '');
      setStoreCreditRecord(credit);
      // Keep the full balance as the requested amount so the credit automatically
      // applies up to the sale total, including items added after selecting the profile.
      setStoreCreditUse(String(credit.balance));
      setCreditPanelOpen(true);
    } catch (error) {
      if (lookupId === customerCreditLookupRef.current) {
        toast.error(error.response?.data?.message || 'Could not check this customer’s store credit.');
      }
    }
  };

  const registerCustomer = async () => {
    if (!newCustomer.phone.trim()) return toast.error('Enter the customer’s phone number to register them.');
    setCustomerSaving(true);
    try {
      const response = await api.post('/api/customers', {
        name: newCustomer.name.trim(),
        phone: newCustomer.phone.trim(),
        email: newCustomer.email.trim(),
      });
      let customer = response.data?.data || null;
      if (customer && (newCustomer.street.trim() || newCustomer.area.trim() || newCustomer.city.trim())) {
        const addressResponse = await api.post(`/api/customers/${customer._id}/addresses`, {
          label: 'Home', street: newCustomer.street.trim(), area: newCustomer.area.trim(), city: newCustomer.city.trim(), isDefault: true,
        });
        customer = { ...customer, addresses: addressResponse.data?.data || [] };
      }
      if (!customer) throw new Error('Customer profile could not be saved.');
      await selectSaleCustomer(customer);
      setCustomerQuery('');
      setCustomerMatches([]);
      setCustomerFormOpen(false);
      setNewCustomer({ name: '', phone: '', email: '', street: '', area: '', city: '' });
      toast.success('Customer registered and linked to this sale.');
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Could not register the customer.');
    } finally {
      setCustomerSaving(false);
    }
  };

  useEffect(() => {
    const query = customerQuery.trim();
    if (saleCustomer || query.length < 3) {
      setCustomerMatches([]);
      setCustomerSearchLoading(false);
      return undefined;
    }
    let active = true;
    setCustomerMatches([]);
    setCustomerSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const response = await api.get('/api/customers/search', { params: { q: query } });
        if (active) setCustomerMatches(response.data?.data || []);
      } catch {
        if (active) setCustomerMatches([]);
      } finally {
        if (active) setCustomerSearchLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [customerQuery, saleCustomer]);

  const findStoreCredit = async () => {
    if (!storeCreditCode.trim()) return;
    try {
      const response = await api.get(`/api/pos/store-credit/${encodeURIComponent(storeCreditCode.trim())}`);
      const credit = response.data?.data;
      if (credit?.customer && (!saleCustomer?._id || String(credit.customer._id || credit.customer) !== String(saleCustomer._id))) {
        return toast.error('Select the customer profile that owns this store credit before applying it.');
      }
      setStoreCreditRecord(credit);
      setStoreCreditUse(String(Math.min(amountDueBase, Number(credit?.balance || 0))));
      setCreditPanelOpen(true);
    } catch (error) { setStoreCreditRecord(null); toast.error(error.response?.data?.message || 'Store credit could not be found.'); }
  };

  const copyStoreCreditCode = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(storeCreditRecord?.code || storeCreditCode);
      toast.success('Store credit code copied.');
    } catch {
      toast.error('Could not copy the store credit code.');
    }
  };

  const refreshCatalog = useCallback(async (force = false) => {
    if (!outletId) return;
    const cached = readJson(catalogKey(outletId), null);
    if (cached?.items?.length) setCatalog(cached.items);
    if (!navigator.onLine || (!force && cached?.fetchedAt && Date.now() - cached.fetchedAt < 60_000)) return;
    try {
      const firstPage = await api.get('/api/shopify/catalog', { params: { outletId, limit: 250, page: 1 } });
      const firstData = firstPage.data?.data || {};
      const items = Array.isArray(firstData) ? firstData : [...(firstData.items || [])];
      const pages = Array.isArray(firstData) ? 1 : Number(firstData.totalPages || 1);
      for (let page = 2; page <= pages; page += 1) {
        const nextPage = await api.get('/api/shopify/catalog', { params: { outletId, limit: 250, page } });
        items.push(...(nextPage.data?.data?.items || []));
      }
      setCatalog(items);
      localStorage.setItem(catalogKey(outletId), JSON.stringify({ items, fetchedAt: Date.now() }));
      setLastRefresh(new Date());
    } catch (error) {
      if (!cached?.items?.length) toast.error(error.response?.data?.message || 'Could not load Shopify inventory.');
      else toast('Using the saved catalog. Stock may have changed while offline.', { icon: '⚠️' });
    }
  }, [outletId]);

  useEffect(() => {
    persistQueue(readJson(queueKey(cashierId), []));
  }, [cashierId, persistQueue]);

  useEffect(() => { refreshCatalog(); }, [refreshCatalog]);

  useEffect(() => {
    if (!online || !catalog.length) return;
    setCart((current) => {
      let changed = false;
      const next = current.flatMap((line) => {
        const variant = catalog.find((item) => item._id === line.variantId && (item.selectedLocationId || '') === line.shopifyLocationId);
        if (!variant || variant.tracked === false) return [line];
        const available = Math.max(0, Number(variant.available || 0));
        if (line.qty <= available && line.availableSnapshot === available) return [line];
        changed = true;
        if (available <= 0) return [];
        return [{ ...line, qty: Math.min(line.qty, available), availableSnapshot: available }];
      });
      return changed ? next : current;
    });
  }, [online, catalog]);

  useEffect(() => {
    const onlineHandler = () => { setOnline(navigator.onLine); if (navigator.onLine) refreshCatalog(true); };
    const offlineHandler = () => setOnline(false);
    window.addEventListener('online', onlineHandler);
    window.addEventListener('offline', offlineHandler);
    return () => { window.removeEventListener('online', onlineHandler); window.removeEventListener('offline', offlineHandler); };
  }, [refreshCatalog]);

  const syncQueue = useCallback(async () => {
    if (!navigator.onLine || busy || queue.length === 0) return;
    setBusy(true);
    try {
      const response = await api.post('/api/pos/retail-sync-offline', { transactions: queue.slice(0, 20) });
      const result = response.data?.data || {};
      const completed = new Set([...(result.synced || []), ...(result.skipped || [])].map((item) => item.clientTransactionId));
      const errors = new Map((result.failed || []).map((item) => [item.clientTransactionId, item.error]));
      const remaining = queue.filter((item) => !completed.has(item.clientTransactionId)).map((item) => ({
        ...item,
        syncError: errors.get(item.clientTransactionId) || item.syncError || '',
        syncAttempts: Number(item.syncAttempts || 0) + 1,
      }));
      persistQueue(remaining);
      if (completed.size) {
        toast.success(`Synced ${completed.size} offline sale${completed.size === 1 ? '' : 's'}.`);
        await refreshCatalog(true);
      }
      if (result.failed?.length) toast.error(`${result.failed.length} offline sale(s) need attention.`);
    } catch {
      // Keep queued sales on this device until the server confirms them.
    } finally {
      setBusy(false);
    }
  }, [busy, persistQueue, queue, refreshCatalog]);

  useEffect(() => { syncQueueRef.current = syncQueue; }, [syncQueue]);

  useEffect(() => {
    if (!queue.length || !online) return undefined;
    const timer = setTimeout(() => syncQueueRef.current(), 1500);
    const interval = setInterval(() => syncQueueRef.current(), 20_000);
    return () => { clearTimeout(timer); clearInterval(interval); };
  }, [online, Boolean(queue.length)]);

  const categories = useMemo(() => {
    const counts = new Map();
    catalog.forEach((item) => {
      const category = String(item.product?.productType || item.productType || '').trim() || 'Other';
      counts.set(category, (counts.get(category) || 0) + 1);
    });
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((item) => {
      const category = String(item.product?.productType || item.productType || '').trim() || 'Other';
      if (selectedCategory !== 'all' && category !== selectedCategory) return false;
      return !q || `${variantName(item)} ${item.sku || ''} ${item.barcode || ''} ${category} ${item.options?.map((option) => option.value).join(' ') || ''}`.toLowerCase().includes(q);
    });
  }, [catalog, search, selectedCategory]);

  const visibleDeliveryOrders = useMemo(() => {
    const query = deliveryOrderSearch.trim().toLowerCase();
    return deliveryOrders.filter((order) => {
      if (deliveryOrderFilter === 'due' && !(order.status !== 'completed' && Number(order.balanceDue || 0) > 0.009)) return false;
      if (deliveryOrderFilter === 'cod' && !(order.status === 'completed' && Number(order.codOutstanding || 0) > 0.009)) return false;
      if (!query) return true;
      const itemText = (order.items || []).map((item) => [
        item.name, item.skuSnapshot, item.barcodeSnapshot,
        item.retailVariant?.sku, item.retailVariant?.title, item.retailVariant?.product?.title,
        ...(item.optionsSnapshot || []).flatMap((option) => [option.name, option.value]),
      ].filter(Boolean).join(' ')).join(' ');
      return [order.transactionNumber, order.customer?.name, order.customer?.phone, order.deliveryAddressText, itemText]
        .filter(Boolean).join(' ').toLowerCase().includes(query);
    });
  }, [deliveryOrders, deliveryOrderSearch, deliveryOrderFilter]);

  const addToCart = (variant) => {
    const key = `${variant._id}:${variant.selectedLocationId || ''}`;
    const existing = cart.find((item) => item.key === key);
    const tracked = variant.tracked !== false;
    const available = Math.max(0, Number(variant.available || 0));
    if (online && tracked && Number(existing?.qty || 0) >= available) {
      toast.error(available <= 0 ? 'This product is out of stock.' : `Only ${available} unit${available === 1 ? '' : 's'} available.`);
      return;
    }
    setCart((current) => {
      const existing = current.find((item) => item.key === key);
      if (online && tracked && Number(existing?.qty || 0) >= available) return current;
      if (existing) return current.map((item) => item.key === key ? { ...item, qty: item.qty + 1 } : item);
      return [...current, {
        key,
        variantId: variant._id,
        shopifyLocationId: variant.selectedLocationId || '',
        name: variantName(variant),
        imageUrl: variant.imageUrl || variant.product?.imageUrl || '',
        sku: variant.sku || '',
        barcode: variant.barcode || '',
        unitPriceSnapshot: Number(variant.price || 0),
        availableSnapshot: Number(variant.available || 0),
        tracked: variant.tracked !== false,
        qty: 1,
      }];
    });
    if (!online && variant.tracked !== false && Number(variant.available || 0) <= 0) toast('No stock in the saved snapshot. The sale will sync as a stock conflict.', { icon: '⚠️' });
  };

  const scanOrSearch = (event) => {
    if (event.key !== 'Enter') return;
    const exact = byBarcode.get(search.trim().toLowerCase());
    if (exact) {
      addToCart(exact);
      setSearch('');
      return;
    }
    if (filteredCatalog.length === 1 && search.trim()) {
      addToCart(filteredCatalog[0]);
      setSearch('');
    }
  };

  const refreshDeliveryOrders = async () => {
    try {
      const response = await api.get('/api/pos/retail-delivery-orders');
      const rows = response.data?.data || [];
      setDeliveryOrders(rows);
      setOrderPaymentDrafts((current) => Object.fromEntries(rows.map((order) => [order._id, current[order._id] || {
        amount: String(order.status === 'completed' ? (order.codOutstanding || 0) : (order.balanceDue || 0)), method: 'cash', reference: '', paymentId: makeId(),
      }])));
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not load delivery orders.');
    }
  };

  const addOrderPayment = async (order) => {
    const draft = orderPaymentDrafts[order._id] || {};
    if (!(Number(draft.amount) > 0)) return toast.error('Enter a payment amount.');
    setBusy(true);
    try {
      await api.post(`/api/pos/retail-delivery-orders/${order._id}/payments`, {
        paymentId: draft.paymentId || makeId(), amount: Number(draft.amount), method: draft.method, reference: draft.reference,
      });
      toast.success('Payment added to the order.');
      setOrderPaymentDrafts((current) => ({ ...current, [order._id]: { ...(current[order._id] || draft), paymentId: makeId() } }));
      await refreshDeliveryOrders();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not record payment.');
    } finally { setBusy(false); }
  };

  const completeDeliverySale = async (order) => {
    setBusy(true);
    try {
      const response = await api.post(`/api/pos/retail-delivery-orders/${order._id}/complete`);
      const completedOrder = response.data?.data || order;
      toast.success('Order marked as a sale; inventory has been updated.');
      void requestReceiptPrint({
        outletName: session?.outlet?.name || 'Boutique outlet',
        cashierName: cashier?.name || 'Cashier',
        transaction: {
          ...completedOrder,
          status: 'completed',
          orderType: 'delivery',
          deliveryAddressText: completedOrder.deliveryAddressText || order.deliveryAddressText || '',
          amountPaid: Number(completedOrder.amountPaid ?? order.totalAmount ?? 0),
          balanceDue: 0,
          items: (completedOrder.items || order.items || []).map((item) => ({
            name: item.name || item.retailVariant?.product?.title || 'Product',
            sku: item.skuSnapshot || item.retailVariant?.sku || '',
            barcode: item.barcodeSnapshot || item.retailVariant?.barcode || '',
            qty: Number(item.qty || 0),
            unitPrice: Number(item.unitPrice || 0),
            lineTotal: Number(item.lineTotal ?? Number(item.unitPrice || 0) * Number(item.qty || 0)),
            variation: item.variation,
            taxAmount: Number(item.taxAmount || 0),
            taxRate: Number(item.taxRate || 0),
            serviceChargeAmount: Number(item.serviceChargeAmount || 0),
            serviceChargeRate: Number(item.serviceChargeRate || 0),
          })),
        },
      });
      await refreshDeliveryOrders();
      await refreshCatalog(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not complete this delivery sale.');
    } finally { setBusy(false); }
  };

  const recordCodRemittance = async (order) => {
    const draft = orderPaymentDrafts[order._id] || {};
    if (!(Number(draft.amount) > 0)) return toast.error('Enter the COD amount received from the courier.');
    setBusy(true);
    try {
      await api.post(`/api/pos/retail-delivery-orders/${order._id}/cod-remittance`, { amount: Number(draft.amount), reference: draft.reference });
      toast.success('Courier COD remittance recorded.');
      await refreshDeliveryOrders();
    } catch (error) { toast.error(error.response?.data?.message || 'Could not record courier remittance.'); }
    finally { setBusy(false); }
  };

  const subtotal = cart.reduce((sum, item) => sum + item.unitPriceSnapshot * item.qty, 0);
  const total = Math.round((subtotal + Number.EPSILON) * 100) / 100;
  const canDiscount = cashier?.role === 'owner' || cashier?.permissions?.['pos.discount'] === true;
  const discountLimitPercent = Math.min(100, Math.max(0, Number(cashier?.posDiscountLimitPercent ?? (cashier?.role === 'owner' ? 100 : 0)) || 0));
  const maxDiscountAmount = Math.round((total * discountLimitPercent / 100 + Number.EPSILON) * 100) / 100;
  const discountInput = Math.max(0, Number(discountValue || 0));
  const discountPercent = discountMode === 'percent' ? discountInput : 0;
  const manualDiscountAmount = Math.round(((discountMode === 'percent' ? total * discountInput / 100 : discountInput) + Number.EPSILON) * 100) / 100;
  const validPromo = promoQuote?.signature === promoSignature ? promoQuote : null;
  const discountAmount = validPromo ? validPromo.amount : manualDiscountAmount;
  const discountExceedsLimit = !validPromo && manualDiscountAmount > maxDiscountAmount + 0.009;
  const canApplyPromo = Boolean(cashier && hasEffectivePermission(cashier, 'pos.applyPromo'));
  const amountDueBase = Math.max(0, Math.round((total - discountAmount + Number.EPSILON) * 100) / 100);
  const deliveryInitialAmount = deliveryOrderMode ? Math.max(0, Number(initialPaymentAmount || 0)) : 0;
  const requestedStoreCredit = storeCreditRecord ? Math.max(0, Math.min(amountDueBase, Number(storeCreditRecord.balance || 0), Number(storeCreditUse || 0))) : 0;
  // Preserve the requested cash/transfer deposit by reducing the applied credit
  // when both together would exceed the bill. Any unused credit stays on file.
  const storeCreditApplied = deliveryOrderMode
    ? Math.min(requestedStoreCredit, Math.max(0, amountDueBase - deliveryInitialAmount))
    : requestedStoreCredit;
  const amountDue = Math.max(0, Math.round((amountDueBase - storeCreditApplied - deliveryInitialAmount + Number.EPSILON) * 100) / 100);
  const totalItems = cart.reduce((sum, item) => sum + item.qty, 0);
  const cashChange = Math.max(0, Number(cashTendered || 0) - amountDue);
  const splitCashAmount = Math.max(0, Number(splitCash || 0));
  const splitCardAmount = Math.round((amountDue - splitCashAmount + Number.EPSILON) * 100) / 100;

  const checkout = async () => {
    if (!cart.length || !session?._id || !outletCode) return;
    if (promoCode && (!online || !validPromo)) return toast.error('Verify the promo code before completing this sale.');
    if (discountExceedsLimit) return toast.error(`Discount exceeds your ${discountLimitPercent}% limit (${formatPKR(maxDiscountAmount)} maximum).`);
    if (discountAmount > total || (discountAmount === total && !validPromo)) return toast.error('Discount must be less than the sale subtotal.');
    if (deliveryOrderMode && !deliveryAddress.trim()) return toast.error('Enter a delivery address before saving this order.');
    if (storeCreditApplied > 0 && !navigator.onLine) return toast.error('Store credit can only be used while online.');
    const cashValue = paymentMethod === 'split' ? splitCashAmount : paymentMethod === 'cash' ? Number(cashTendered || amountDue) : 0;
    if (!deliveryOrderMode && paymentMethod === 'cash' && cashValue < amountDue) return toast.error('Cash received is less than the amount due.');
    if (paymentMethod === 'split' && (splitCashAmount < 0 || splitCardAmount < 0)) return toast.error('Enter a valid cash portion.');
    const queuedAt = new Date().toISOString();
    if (validPromo && promoAttemptRef.current?.signature !== promoSignature) {
      promoAttemptRef.current = { signature: promoSignature, id: makeId() };
    }
    const clientTransactionId = validPromo ? promoAttemptRef.current.id : makeId();
    const sale = {
      clientTransactionId,
      customerId: saleCustomer?._id || undefined,
      storeCreditCode: storeCreditApplied > 0 ? storeCreditRecord.code : undefined,
      storeCreditAmount: storeCreditApplied || undefined,
      cashierId,
      sessionId: String(session._id),
      outletCode,
      queuedAt,
      paymentMethod,
      cashTendered: paymentMethod === 'split' ? Number(cashTendered || splitCashAmount) : cashValue,
      cashAmount: paymentMethod === 'split' ? splitCashAmount : undefined,
      cardAmount: paymentMethod === 'split' ? splitCardAmount : undefined,
      discountAmount: validPromo ? 0 : discountAmount,
      discountMode: validPromo ? 'amount' : discountMode,
      discountPercent: validPromo ? 0 : discountPercent,
      promoCode: validPromo?.code || undefined,
      cardLast4: cardLast4 || undefined,
      totalAmount: amountDue,
      items: cart.map((item) => ({
        variantId: item.variantId,
        shopifyLocationId: item.shopifyLocationId,
        quantity: item.qty,
        unitPriceSnapshot: item.unitPriceSnapshot,
      })),
      ...(deliveryOrderMode && {
        deliveryOrder: true,
        deliveryAddress: deliveryAddress.trim(),
        initialPayment: { amount: Number(initialPaymentAmount || 0), method: initialPaymentMethod, paymentId: makeId(), reference: initialPaymentReference },
      }),
    };
    const showReceipt = ({ transactionNumber, status = 'completed', offline = false, confirmed = null } = {}) => {
      const cashAmount = paymentMethod === 'split' ? splitCashAmount : paymentMethod === 'cash' ? amountDue : 0;
      const cardAmount = paymentMethod === 'split' ? splitCardAmount : paymentMethod === 'card' ? amountDue : 0;
      void requestReceiptPrint({
        outletName: session?.outlet?.name || 'Boutique outlet',
        cashierName: cashier?.name || 'Cashier',
        transaction: {
          transactionNumber,
          clientTransactionId,
          createdAt: queuedAt,
          status,
          offline,
          orderType: deliveryOrderMode ? 'delivery' : 'retail',
          deliveryAddressText: deliveryOrderMode ? deliveryAddress.trim() : '',
          paymentMethod: deliveryOrderMode ? 'delivery' : amountDue === 0 && storeCreditApplied > 0 ? 'store-credit' : paymentMethod,
          subtotal: total,
          totalAmount: amountDueBase,
          taxAmount: 0,
          serviceChargeAmount: 0,
          discountAmount,
          discountMode: validPromo?.type || discountMode,
          discountPercent: validPromo ? (validPromo.type === 'percent' ? validPromo.value : 0) : discountPercent,
          promo: transactionPromo(validPromo),
          cashTendered: Number(sale.cashTendered || 0),
          cashAmount,
          cardAmount,
          changeGiven: Math.max(0, Number(sale.cashTendered || 0) - cashAmount),
          storeCreditCode: storeCreditRecord?.code || '',
          storeCreditRedeemed: storeCreditApplied,
          deliveryPayments: deliveryOrderMode && Number(initialPaymentAmount || 0) > 0 ? [{ amount: Number(initialPaymentAmount), method: initialPaymentMethod, reference: initialPaymentReference }] : [],
          amountPaid: deliveryOrderMode ? storeCreditApplied + Number(initialPaymentAmount || 0) : undefined,
          balanceDue: deliveryOrderMode ? amountDue : undefined,
          items: cart.map((item) => ({
            name: item.name,
            sku: item.sku,
            barcode: item.barcode,
            qty: item.qty,
            unitPrice: item.unitPriceSnapshot,
            lineTotal: item.unitPriceSnapshot * item.qty,
          })),
          ...(confirmed && validPromo ? {
            subtotal: confirmed.subtotal, totalAmount: confirmed.totalAmount,
            discountAmount: confirmed.discountAmount, discountMode: confirmed.discountMode,
            discountPercent: confirmed.discountPercent, promo: confirmed.promo,
            items: (confirmed.items || []).map((item) => ({ ...item, sku: item.skuSnapshot, barcode: item.barcodeSnapshot,
              unitPrice: item.listedUnitPrice ?? item.unitPrice,
              lineTotal: (item.listedUnitPrice ?? item.unitPrice) * item.qty })),
            paymentMethod: deliveryOrderMode ? 'delivery' : confirmed.paymentMethod || paymentMethod,
            cashTendered: confirmed.cashTendered, cashAmount: confirmed.cashAmount, cardAmount: confirmed.cardAmount,
            changeGiven: confirmed.changeGiven, storeCreditRedeemed: confirmed.storeCreditRedeemed,
            storeCreditCode: confirmed.storeCreditCode, deliveryPayments: confirmed.deliveryPayments,
            amountPaid: confirmed.amountPaid, balanceDue: confirmed.balanceDue,
          } : {}),
        },
      });
    };
    setBusy(true);
    try {
      if (!navigator.onLine) throw Object.assign(new Error('offline'), { code: 'NETWORK_ERROR' });
      const response = await api.post(deliveryOrderMode ? '/api/pos/retail-delivery-orders' : '/api/pos/retail-sale', sale);
      const transaction = response.data?.data?.transaction;
      toast.success(deliveryOrderMode ? `Delivery order saved · ${transaction?.transactionNumber || ''}` : `Sale recorded · ${transaction?.transactionNumber || formatPKR(total)}`);
      showReceipt({ transactionNumber: transaction?.transactionNumber, status: transaction?.status || 'completed', confirmed: transaction });
      promoAttemptRef.current = null;
      setCart([]);
      setDiscountValue('');
      clearPromo();
      setCashTendered('');
      setSplitCash('');
      setCardLast4('');
      setDeliveryAddress(''); setInitialPaymentAmount(''); setInitialPaymentReference(''); setDeliveryOrderMode(false);
      customerCreditLookupRef.current += 1;
      setSaleCustomer(null);
      setStoreCreditCode(''); setStoreCreditRecord(null); setStoreCreditUse('');
      await refreshCatalog(true);
    } catch (error) {
      const status = error.response?.status;
      if (deliveryOrderMode) {
        toast.error(error.response?.data?.message || 'Delivery orders need a live connection so deposits and account entries are recorded safely.');
        return;
      }
      if (storeCreditApplied > 0) {
        toast.error(error.response?.data?.message || 'Store credit could not be confirmed. Go online and retry; this sale was not queued offline.');
        return;
      }
      if (promoCode) {
        if (status && status < 500) promoAttemptRef.current = null;
        toast.error(error.response?.data?.message || 'Promo could not be confirmed. This sale was not queued offline.');
        return;
      }
      if (status && status < 500) {
        toast.error(error.response?.data?.message || error.response?.data?.error || 'Sale could not be completed. Refresh stock and retry.');
      } else {
        const next = [...queue, sale];
        persistQueue(next);
        setCatalog((items) => {
          const updated = items.map((variant) => {
            const sold = cart.find((line) => line.variantId === variant._id && line.shopifyLocationId === variant.selectedLocationId);
            return sold && variant.tracked !== false ? { ...variant, available: Number(variant.available || 0) - sold.qty } : variant;
          });
          localStorage.setItem(catalogKey(outletId), JSON.stringify({ items: updated, fetchedAt: Date.now() }));
          return updated;
        });
        toast('Sale stored on this terminal and queued to sync.', { icon: '📦', duration: 5000 });
        showReceipt({ status: 'pending', offline: true });
        setCart([]);
        setCashTendered('');
        setSplitCash('');
        setCardLast4('');
        setStoreCreditCode('');
        customerCreditLookupRef.current += 1;
        setSaleCustomer(null);
        setStoreCreditRecord(null);
        setStoreCreditUse('');
      }
    } finally {
      setBusy(false);
      searchRef.current?.focus();
    }
  };

  return (
    <>
    <div className="grid min-h-[calc(100vh-4.5rem)] gap-4 py-4 lg:grid-cols-[minmax(0,1fr)_390px]">
      <section className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search size={17} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input ref={searchRef} autoFocus className={`${inputCls} pl-10`} value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={scanOrSearch} placeholder="Search products or scan a barcode" />
            <Barcode size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>
          <button onClick={() => refreshCatalog(true)} disabled={!online || busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} className={busy ? 'animate-spin' : ''} />Refresh</button>
          <button type="button" onClick={() => { setDeliveryOrdersOpen(true); void refreshDeliveryOrders(); }} disabled={!online} className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"><ClipboardList size={15} />Delivery orders</button>
        </div>
        {!!categories.length && <div className="-mt-1 mb-4 overflow-x-auto pb-1" aria-label="Filter products by category">
          <div className="flex min-w-max items-center gap-2">
            <button type="button" onClick={() => setSelectedCategory('all')} aria-pressed={selectedCategory === 'all'} className={`rounded-full border px-3.5 py-2 text-xs font-bold transition ${selectedCategory === 'all' ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700'}`}>All <span className={`ml-1 ${selectedCategory === 'all' ? 'text-indigo-100' : 'text-slate-400'}`}>{catalog.length}</span></button>
            {categories.map(([category, count]) => <button key={category} type="button" onClick={() => setSelectedCategory(category)} aria-pressed={selectedCategory === category} className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${selectedCategory === category ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700'}`}>{category}<span className={`ml-1.5 ${selectedCategory === category ? 'text-indigo-100' : 'text-slate-400'}`}>{count}</span></button>)}
          </div>
        </div>}
        {!online && <div className="mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"><WifiOff size={16} />Offline mode uses saved prices and stock. Shopify-linked stock conflicts will be listed for manager review after reconnect.</div>}
        {online && lastRefresh && <p className="mb-3 text-xs text-slate-500">Stock refreshed {lastRefresh.toLocaleTimeString()} · {catalog.length} variants</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {filteredCatalog.map((variant) => {
            const options = (variant.options || []).map((option) => option.value).filter((value) => value && value !== 'Default Title').join(' / ');
            const cartLine = cart.find((line) => line.variantId === variant._id && line.shopifyLocationId === (variant.selectedLocationId || ''));
            const atStockLimit = online && variant.tracked !== false && Number(cartLine?.qty || 0) >= Math.max(0, Number(variant.available || 0));
            return <button key={variant._id} onClick={() => addToCart(variant)} disabled={atStockLimit} title={atStockLimit ? `Only ${Number(variant.available || 0)} available` : undefined} className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50">
              <div className="aspect-[4/3] bg-slate-100">{variant.product?.imageUrl && <img src={variant.product.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
              <div className="p-3">
                <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-900">{variantName(variant)}</p>
                {options && <p className="mt-1 truncate text-xs text-slate-500">{options}</p>}
                <div className="mt-2 flex items-end justify-between gap-2"><span className="font-bold text-indigo-700">{formatPKR(variant.price)}</span><span className={`text-[11px] ${Number(variant.available) > 0 ? 'text-slate-500' : 'font-semibold text-amber-700'}`}>{variant.tracked === false ? 'Untracked' : `${variant.available} in stock`}</span></div>
                {variant.sku && <p className="mt-1 truncate text-[10px] text-slate-400">SKU {variant.sku}</p>}
              </div>
            </button>;
          })}
          {!filteredCatalog.length && <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">{catalog.length ? 'No matching products.' : 'No saved variants. Add a manual product or connect Shopify to sync the catalog.'}</div>}
        </div>
      </section>

      <aside className="flex min-h-0 flex-col overflow-visible rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-200/60 lg:sticky lg:top-20 lg:h-[calc(100dvh-6rem)] lg:overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3.5">
          <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-indigo-50 text-indigo-700"><ShoppingBag size={19} /></span><div><h2 className="text-base font-extrabold tracking-tight text-slate-900">Current sale</h2><p className="mt-0.5 text-xs text-slate-500">{totalItems} item{totalItems === 1 ? '' : 's'} across {cart.length} line{cart.length === 1 ? '' : 's'}</p></div></div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600">PKR</span>
        </div>
        <div role="region" aria-label="Products in current sale" tabIndex={0} className="max-h-[38vh] min-h-[150px] flex-none divide-y divide-slate-100 overflow-y-auto overscroll-contain px-4 lg:max-h-none lg:min-h-[min(180px,30%)] lg:flex-1">
          {cart.map((item) => <div key={item.key} className="py-3.5">
            <div className="flex items-start gap-3">
              <div className="relative grid h-16 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
                <ShoppingBag size={19} aria-hidden="true" />
                {item.imageUrl && <img src={item.imageUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />}
              </div>
              <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-bold leading-5 text-slate-900">{item.name}</p><p className="mt-1 truncate text-[11px] text-slate-500">SKU {item.sku || item.barcode || '—'}</p><p className="mt-0.5 text-[11px] text-slate-500">{formatPKR(item.unitPriceSnapshot)} each</p></div>
              <button type="button" onClick={() => setCart((current) => current.filter((line) => line.key !== item.key))} className="-mr-1 shrink-0 rounded-lg p-2 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${item.name}`}><Trash2 size={15} /></button>
            </div>
            <div className="mt-3 flex items-center justify-between"><div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1"><button onClick={() => setCart((current) => current.map((line) => line.key === item.key ? { ...line, qty: Math.max(1, line.qty - 1) } : line))} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 transition hover:bg-white hover:text-indigo-700" aria-label={`Decrease ${item.name} quantity`}><Minus size={13} /></button><span className="min-w-7 text-center text-xs font-bold tabular-nums">{item.qty}</span><button onClick={() => setCart((current) => current.map((line) => line.key === item.key && (!online || !line.tracked || line.qty < line.availableSnapshot) ? { ...line, qty: line.qty + 1 } : line))} disabled={online && item.tracked && item.qty >= item.availableSnapshot} title={online && item.tracked && item.qty >= item.availableSnapshot ? `Only ${item.availableSnapshot} available` : undefined} className="grid h-7 w-7 place-items-center rounded-md text-slate-600 transition hover:bg-white hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Increase ${item.name} quantity`}><Plus size={13} /></button></div><span className="text-sm font-extrabold tabular-nums text-slate-900">{formatPKR(item.unitPriceSnapshot * item.qty)}</span></div>
          </div>)}
          {!cart.length && <div className="grid min-h-36 place-items-center py-6 text-center"><div><span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-slate-400"><ShoppingBag size={20} /></span><p className="text-sm font-semibold text-slate-600">Your sale is empty</p><p className="mt-1 text-xs text-slate-400">Scan a barcode or choose a product to begin.</p></div></div>}
        </div>
        <div role="region" aria-label="Sale totals and payment options" tabIndex={0} className="space-y-3 border-t border-slate-200 bg-slate-50/70 p-4 lg:min-h-0 lg:max-h-[55%] lg:flex-[0_1_auto] lg:overflow-y-auto lg:overscroll-contain">
          <div className="space-y-1.5 text-sm"><div className="flex justify-between text-slate-500"><span>Subtotal</span><span className="tabular-nums">{formatPKR(total)}</span></div>{discountAmount > 0 && <div className="flex justify-between text-rose-600"><span>{validPromo ? `Promo ${validPromo.code}` : `Discount${discountMode === 'percent' ? ` (${discountPercent}%)` : ''}`}</span><span className="tabular-nums">− {formatPKR(discountAmount)}</span></div>}</div>
          <div className="flex items-end justify-between rounded-xl bg-slate-900 px-4 py-3 text-white"><span className="text-xs font-semibold text-slate-300">Amount due</span><span className="text-xl font-extrabold tracking-tight tabular-nums">{formatPKR(amountDue)}</span></div>
          <button type="button" onClick={() => setDeliveryOrderMode((value) => !value)} aria-pressed={deliveryOrderMode} className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${deliveryOrderMode ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200'}`}><Truck size={15} />{deliveryOrderMode ? 'Delivery order selected' : 'Save as delivery order'}</button>
          {deliveryOrderMode && <section className="space-y-2 rounded-xl border border-indigo-100 bg-white p-3">
            <CustomerAddressBook
              customer={saleCustomer}
              value={selectedDeliveryAddressId}
              onCustomerChange={setSaleCustomer}
              onSelectAddress={(address) => {
                setSelectedDeliveryAddressId(address?._id ? String(address._id) : '__one_time_address__');
                if (address) setDeliveryAddress(formatCustomerAddress(address));
              }}
              allowOneTimeAddress
              oneTimeAddress={deliveryAddress}
              onOneTimeAddressChange={setDeliveryAddress}
              label="Delivery address"
            />
            <p className="text-[10px] text-slate-500">Store credit and your initial payment are both applied to the order. If needed, the applied credit is reduced so the deposit never exceeds the bill. Leave the deposit at 0 for full COD.</p>
            <div className="grid grid-cols-2 gap-2"><FloatingInput label="Initial payment (PKR)" type="number" min="0" max={amountDueBase} step="0.01" value={initialPaymentAmount} onChange={(event) => setInitialPaymentAmount(event.target.value)} /><FloatingSelect label="Received by" options={[{ value: 'cash', label: 'Cash' }, { value: 'online-transfer', label: 'Online transfer' }, { value: 'cod', label: 'COD via courier' }]} value={initialPaymentMethod} onChange={setInitialPaymentMethod} searchable={false} containerClassName="text-xs" /></div>
            <FloatingInput label="Payment reference (optional)" value={initialPaymentReference} onChange={(event) => setInitialPaymentReference(event.target.value)} />
          </section>}
          {canApplyPromo && <section className="overflow-hidden rounded-xl border border-indigo-100 bg-white" aria-label="Apply promo code">
            <button type="button" onClick={() => setPromoOpen((v) => !v)} aria-expanded={promoOpen} className="flex w-full items-center justify-between px-3 py-2.5 text-left"><span className="flex items-center gap-2 text-xs font-bold text-slate-700"><Tag size={14} className="text-indigo-600" />{promoCode ? `Promo · ${promoCode}` : 'Apply promo code'}</span><ChevronDown size={15} className={`text-slate-400 transition ${promoOpen ? 'rotate-180' : ''}`} /></button>
            {promoOpen && <div className="space-y-2 border-t border-slate-100 p-3">
              {promoCode ? <>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs"><b className="text-indigo-800">{promoCode}</b><button type="button" onClick={clearPromo} className="font-semibold text-indigo-700">Remove</button></div>
                {validPromo ? <p className="text-xs font-semibold text-emerald-700">{validPromo.name} · {formatPKR(validPromo.amount)} off</p> : promoError ? <div className="text-xs text-rose-600" role="alert">{promoError} <button type="button" onClick={() => { setPromoError(''); setPromoRetry((n) => n + 1); }} className="font-bold underline">Retry</button></div> : <p className="text-xs text-slate-500">{online ? 'Checking promo for this cart…' : 'Connect to verify this promo.'}</p>}
              </> : <>
                <div className="flex gap-2"><FloatingInput label="Promo code" value={promoInput} onChange={(e) => setPromoInput(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') applyPromo(); }} /><button type="button" onClick={applyPromo} disabled={!promoInput.trim() || !cart.length || !online} className="rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white disabled:opacity-50">Apply</button></div>
                <p className="text-[11px] text-slate-500">{manualDiscountAmount > 0 ? 'Applying a promo replaces the manual discount.' : 'One promo per sale. Store credit can be used with a promo.'}</p>
              </>}
            </div>}
          </section>}
          {canDiscount && <section className="overflow-hidden rounded-xl border border-indigo-100 bg-white" aria-label="Apply sale discount">
            <button type="button" onClick={() => setDiscountPanelOpen((open) => !open)} aria-expanded={discountPanelOpen} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"><span className="flex items-center gap-2 text-xs font-bold text-slate-700"><Tag size={14} className="text-indigo-600" />{manualDiscountAmount && !promoCode ? `Discount · ${formatPKR(manualDiscountAmount)}` : 'Add a discount'}</span><ChevronDown size={15} className={`text-slate-400 transition ${discountPanelOpen ? 'rotate-180' : ''}`} /></button>
            {discountPanelOpen && promoCode && <p className="border-t border-slate-100 p-3 text-xs text-slate-500">Remove the promo code to enter a manual discount.</p>}
            {discountPanelOpen && !promoCode && <div className="space-y-2 border-t border-slate-100 p-3"><div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold text-slate-400">Up to {discountLimitPercent}% · {formatPKR(maxDiscountAmount)}</span></div>
              <div className="grid grid-cols-[auto_1fr_auto] gap-2"><div className="flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Discount type"><button type="button" onClick={() => { setDiscountMode('percent'); setDiscountValue(''); }} aria-pressed={discountMode === 'percent'} className={`grid h-9 w-10 place-items-center rounded-md text-xs font-bold ${discountMode === 'percent' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`} aria-label="Percentage discount"><Percent size={15} /></button><button type="button" onClick={() => { setDiscountMode('amount'); setDiscountValue(''); }} aria-pressed={discountMode === 'amount'} className={`rounded-md px-2 text-xs font-bold ${discountMode === 'amount' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>Rs</button></div><label className="sr-only" htmlFor="retail-sale-discount">{discountMode === 'percent' ? 'Discount percentage' : 'Discount amount in rupees'}</label><input id="retail-sale-discount" className={`${inputCls} py-2`} type="number" min="0" max={discountMode === 'percent' ? discountLimitPercent : maxDiscountAmount} step={discountMode === 'percent' ? '0.01' : '1'} value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} placeholder={discountMode === 'percent' ? '0%' : 'PKR 0'} disabled={!total} /><button type="button" onClick={() => setDiscountValue('')} disabled={!discountValue} className="rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-500 disabled:opacity-40">Clear</button></div>
              <p className={`text-[11px] ${discountExceedsLimit ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{discountExceedsLimit ? `Discount is above your limit. Maximum is ${formatPKR(maxDiscountAmount)}.` : discountAmount > 0 ? `${formatPKR(discountAmount)} discount · ${formatPKR(amountDue)} due` : `Your role limit is ${discountLimitPercent}%.`}</p>
            </div>}
          </section>}
          <section className="overflow-visible rounded-xl border border-slate-200 bg-white" aria-label="Customer profile">
            <button type="button" onClick={() => setCustomerPanelOpen((open) => !open)} aria-expanded={customerPanelOpen} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"><span className="flex min-w-0 items-center gap-2"><UserRound size={15} className="shrink-0 text-indigo-600" /><span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-700">{saleCustomer ? (saleCustomer.name || saleCustomer.phone || 'Customer selected') : 'Add customer'}</span><span className="block text-[10px] text-slate-400">{saleCustomer ? 'Receipt linked to this profile' : 'Optional · for receipt lookup and store credit'}</span></span></span><ChevronDown size={15} className={`shrink-0 text-slate-400 transition ${customerPanelOpen ? 'rotate-180' : ''}`} /></button>
            {customerPanelOpen && <div className="space-y-3 border-t border-slate-100 p-3">
              {saleCustomer ? <>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2.5 text-xs"><span className="min-w-0"><b className="block truncate text-indigo-900">{saleCustomer.name || 'Customer'}</b><span className="text-indigo-700">{saleCustomer.phone}</span></span><button type="button" onClick={() => { customerCreditLookupRef.current += 1; setSaleCustomer(null); setSelectedDeliveryAddressId('__one_time_address__'); setCustomerQuery(''); setCustomerMatches([]); setCustomerFormOpen(false); setStoreCreditRecord(null); setStoreCreditUse(''); setStoreCreditCode(''); setCreditPanelOpen(false); }} className="rounded-md p-1 text-indigo-600 hover:bg-white" aria-label="Remove selected customer"><X size={14} /></button></div>
                <CustomerAddressBook customer={saleCustomer} manageOnly label="Saved customer addresses" onCustomerChange={(customer) => {
                  setSaleCustomer(customer);
                  const selected = customer.addresses?.find((address) => String(address._id) === String(selectedDeliveryAddressId));
                  if (selected) setDeliveryAddress(formatCustomerAddress(selected));
                }} />
              </> : <>
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                  <button type="button" onClick={() => { setCustomerFormOpen(false); setNewCustomer({ name: '', phone: '', email: '', street: '', area: '', city: '' }); }} className={'rounded-lg px-2 py-2 text-xs font-semibold transition ' + (!customerFormOpen ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>Find customer</button>
                  <button type="button" onClick={() => { setCustomerFormOpen(true); setCustomerQuery(''); setCustomerMatches([]); }} className={'rounded-lg px-2 py-2 text-xs font-semibold transition ' + (customerFormOpen ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700')}>New customer</button>
                </div>
                {customerFormOpen ? (
                  <CustomerRegistrationForm customer={newCustomer} onChange={(field, value) => setNewCustomer((current) => ({ ...current, [field]: value }))} onSubmit={registerCustomer} saving={customerSaving} onCancel={() => setCustomerFormOpen(false)} />
                ) : (
                  <div className="pt-3"><SearchableSelect options={customerOptions} value="" onChange={(id) => { const customer = customerMatches.find((item) => item._id === id); if (customer) void selectSaleCustomer(customer); setCustomerQuery(''); setCustomerMatches([]); }} onSearchChange={setCustomerQuery} placeholder="Find a customer profile…" searchPlaceholder="Search name, phone, or email…" loading={customerSearchLoading} renderEmpty={(searchValue) => {
                    const query = searchValue.trim();
                    if (query.length < 3) return <p>Type at least 3 characters to search customers.</p>;
                    const isPhone = /[0-9]/.test(query) && /^[+0-9\s()-]+$/.test(query);
                    return <div><p>No matching customer profile found.</p><button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => {
                      setNewCustomer((current) => isPhone ? { ...current, phone: query } : { ...current, name: current.name || query });
                      setCustomerFormOpen(true);
                      setCustomerQuery('');
                      setCustomerMatches([]);
                    }} className="mt-2 rounded-lg bg-indigo-600 px-2.5 py-2 text-xs font-bold text-white hover:bg-indigo-700">Register “{query}” as new customer</button></div>;
                  }} /></div>
                )}
              </>}
            </div>}
          </section>
          <section className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm" aria-label="Apply customer store credit">
            <button type="button" onClick={() => setCreditPanelOpen((open) => !open)} aria-expanded={creditPanelOpen} className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600"><WalletCards size={16} /></span>
                <span className="min-w-0"><span className="block truncate text-xs font-bold text-slate-800">{storeCreditRecord ? 'Store credit' : 'Use store credit'}</span><span className="block truncate text-[10px] text-slate-500">{storeCreditRecord ? `${formatPKR(storeCreditRecord.balance)} available` : 'Apply a customer credit code'}</span></span>
              </span>
              <ChevronDown size={15} className={`shrink-0 text-slate-400 transition ${creditPanelOpen ? 'rotate-180' : ''}`} />
            </button>
            {creditPanelOpen && <div className="space-y-3 border-t border-slate-100 p-3">
              {!storeCreditRecord ? <>
                <div className="flex gap-2"><input className={`${inputCls} min-w-0 py-2.5`} value={storeCreditCode} onChange={(event) => setStoreCreditCode(event.target.value.toUpperCase())} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void findStoreCredit(); } }} placeholder="Enter credit code" /><button type="button" onClick={findStoreCredit} disabled={!storeCreditCode.trim()} className="rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50">Check</button></div>
                <p className="text-[10px] leading-4 text-slate-500">Select the customer profile first when the credit belongs to them.</p>
              </> : <>
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">Available balance</p><p className="mt-1 text-lg font-extrabold leading-none tabular-nums text-slate-900">{formatPKR(storeCreditRecord.balance)}</p></div>
                    <button type="button" onClick={() => { setStoreCreditRecord(null); setStoreCreditUse(''); setStoreCreditCode(''); }} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-rose-600" aria-label="Remove store credit"><X size={15} /></button>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white bg-white px-2.5 py-2">
                    <span className="min-w-0"><span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Credit code</span><span className="block break-all font-mono text-[11px] font-bold text-indigo-700">{storeCreditRecord.code}</span></span>
                    <button type="button" onClick={copyStoreCreditCode} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700" aria-label="Copy store credit code" title="Copy code"><Copy size={14} /></button>
                  </div>
                </div>
                {amountDueBase > 0 ? <>
                  <FloatingInput label="Maximum credit to use" type="number" min="0" max={Number(storeCreditRecord.balance || 0)} step="0.01" value={storeCreditUse} onChange={(event) => setStoreCreditUse(event.target.value)} />
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] font-semibold"><span className="text-indigo-700">{formatPKR(storeCreditApplied)} applied</span><span className={amountDue > 0 ? 'text-slate-500' : 'text-emerald-700'}>{amountDue > 0 ? `${formatPKR(amountDue)} still due` : 'Sale covered'}</span></div>
                </> : <p className="rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] leading-4 text-slate-500">Add products to the sale and available credit will apply automatically.</p>}
              </>}
            </div>}
          </section>
          {!deliveryOrderMode && <FloatingSelect label="Payment method" options={[{ value: 'cash', label: 'Cash' }, { value: 'card', label: 'Card' }, { value: 'online-transfer', label: 'Online transfer' }, { value: 'split', label: 'Split cash + card' }]} value={paymentMethod} onChange={setPaymentMethod} searchable={false} containerClassName="text-xs font-semibold text-slate-600" />}
          {!deliveryOrderMode && paymentMethod === 'cash' && <div className="grid grid-cols-[1fr_auto] items-end gap-2"><label className="block text-xs font-semibold text-slate-600">Cash received<input className={`${inputCls} mt-1 py-2.5`} type="number" min={amountDue} step="0.01" value={cashTendered} onChange={(event) => setCashTendered(event.target.value)} placeholder={String(amountDue)} /></label>{cashChange > 0 && <div className="pb-2 text-right"><p className="text-[10px] font-semibold uppercase text-slate-400">Change</p><p className="text-xs font-bold text-emerald-700">{formatPKR(cashChange)}</p></div>}</div>}
          {!deliveryOrderMode && paymentMethod === 'split' && <div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-slate-600">Cash portion<input className={`${inputCls} mt-1 py-2`} type="number" min="0" max={amountDue} step="0.01" value={splitCash} onChange={(event) => setSplitCash(event.target.value)} /></label><label className="text-xs font-semibold text-slate-600">Card portion<input className={`${inputCls} mt-1 bg-slate-100 py-2`} type="number" readOnly value={splitCardAmount} /></label></div>}
          {!deliveryOrderMode && (paymentMethod === 'card' || paymentMethod === 'split') && <label className="block text-xs font-semibold text-slate-600">Card last four <span className="font-normal text-slate-400">(optional)</span><input className={`${inputCls} mt-1 py-2.5`} inputMode="numeric" maxLength={4} value={cardLast4} onChange={(event) => setCardLast4(event.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="••••" /></label>}
          {!deliveryOrderMode && paymentMethod === 'split' && <label className="block text-xs font-semibold text-slate-600">Cash received<input className={`${inputCls} mt-1 py-2.5`} type="number" min={splitCashAmount} step="0.01" value={cashTendered} onChange={(event) => setCashTendered(event.target.value)} placeholder={String(splitCashAmount)} /></label>}
          {queue.some((item) => item.syncError) && <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">Some offline sales need attention. {queue.find((item) => item.syncError)?.syncError}</div>}
          {!!queue.length && <button onClick={syncQueue} disabled={!online || busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} />Sync {queue.length} queued sale{queue.length === 1 ? '' : 's'}</button>}
        </div>
        <div className="sticky bottom-0 z-10 shrink-0 rounded-b-2xl border-t border-slate-200 bg-slate-50 p-4 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] lg:static">
          <button type="button" onClick={checkout} disabled={!cart.length || busy || discountExceedsLimit || (promoCode && (!online || !validPromo)) || (deliveryOrderMode ? false : amountDue <= 0 && storeCreditApplied <= 0 && !validPromo)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <RefreshCw size={16} className="animate-spin" /> : deliveryOrderMode ? <Truck size={16} /> : <Check size={16} />}{busy ? 'Saving…' : deliveryOrderMode ? 'Save delivery order' : online ? 'Complete sale' : 'Save offline sale'}<span className="ml-auto tabular-nums">{formatPKR(deliveryOrderMode ? Number(initialPaymentAmount || 0) : amountDue)}</span></button>
        </div>
      </aside>
    </div>
    {deliveryOrdersOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-2 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-label="Delivery orders">
      <section className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-white/70 bg-slate-50 shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
          <div><div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-700"><Truck size={17} /></span><h2 className="text-lg font-extrabold tracking-tight text-slate-900">Delivery orders</h2><span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">{deliveryOrders.length}</span></div><p className="mt-2 text-xs text-slate-500">Find an order, view its items, record payments, and reconcile courier COD.</p></div>
          <button type="button" onClick={() => setDeliveryOrdersOpen(false)} className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800" aria-label="Close delivery orders"><X size={18} /></button>
        </header>
        <div className="space-y-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
          <div className="relative"><Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" /><input autoFocus value={deliveryOrderSearch} onChange={(event) => setDeliveryOrderSearch(event.target.value)} className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-100" placeholder="Search receipt, customer, phone, address, product, or SKU…" /></div>
          <div className="flex flex-wrap items-center gap-2">{[{ id: 'all', label: 'All orders' }, { id: 'due', label: 'Payment due' }, { id: 'cod', label: 'COD to reconcile' }].map((filter) => <button key={filter.id} type="button" onClick={() => setDeliveryOrderFilter(filter.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${deliveryOrderFilter === filter.id ? 'bg-indigo-600 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{filter.label}</button>)}<span className="ml-auto text-xs text-slate-400">{visibleDeliveryOrders.length} shown</span></div>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-5">
          {!deliveryOrders.length && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400"><ClipboardList size={21} /></span><p className="mt-3 text-sm font-bold text-slate-700">No delivery orders to show</p><p className="mt-1 text-xs text-slate-500">Unpaid delivery orders and completed orders with courier COD will appear here.</p></div>}
          {!!deliveryOrders.length && !visibleDeliveryOrders.length && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No orders match this search. Try another receipt, customer, product, or SKU.</div>}
          {visibleDeliveryOrders.map((order) => {
            const draft = orderPaymentDrafts[order._id] || { amount: '', method: 'cash', reference: '' };
            const isCompleted = order.status === 'completed';
            return <article key={order._id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3 sm:px-4">
                <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-extrabold tracking-tight text-slate-900">{order.transactionNumber}</p><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${isCompleted ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{isCompleted ? 'Sale completed' : 'Awaiting payment'}</span></div><p className="mt-0.5 truncate text-xs font-semibold text-slate-700">{order.customer?.name || 'Delivery customer'}{order.customer?.phone ? <span className="ml-1.5 font-normal text-slate-500">· {order.customer.phone}</span> : null}</p><p className="mt-0.5 truncate text-[11px] text-slate-500">{order.deliveryAddressText || 'No delivery address saved'}{order.createdAt ? <span className="ml-1.5 text-slate-400">· {new Date(order.createdAt).toLocaleDateString()}</span> : ''}</p></div>
                <div className="text-right"><p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Total</p><p className="text-base font-extrabold tabular-nums text-slate-900">{formatPKR(order.totalAmount)}</p></div>
              </div>
              <div className="border-y border-slate-100 bg-slate-50/70 px-3 py-2 sm:px-4"><div className="mb-1.5 flex items-center justify-between"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{order.items?.length || 0} item line{order.items?.length === 1 ? '' : 's'}</p></div><div className="space-y-1.5">{(order.items || []).map((item, index) => {
                const productImage = item.retailVariant?.product?.imageUrl;
                const options = (item.optionsSnapshot || item.retailVariant?.options || []).map((option) => `${option.name}: ${option.value}`).join(' · ');
                return <div key={item._id || `${item.name}-${index}`} className="flex items-center gap-2.5 rounded-lg border border-slate-100 bg-white px-2 py-1.5"><div className="h-10 w-9 shrink-0 overflow-hidden rounded-md bg-slate-100">{productImage ? <img src={productImage} alt={item.name || 'Product'} loading="lazy" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : <div className="grid h-full w-full place-items-center text-[8px] font-bold text-slate-400">No image</div>}</div><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold leading-4 text-slate-800">{item.name || item.retailVariant?.product?.title || 'Product'}</p><p className="truncate text-[9px] leading-3 text-slate-500">{[options, item.skuSnapshot || item.retailVariant?.sku ? `SKU ${item.skuSnapshot || item.retailVariant?.sku}` : ''].filter(Boolean).join(' · ') || 'No variant details'} <span className="text-slate-400">· {Number(item.qty || 0)} × {formatPKR(item.unitPrice)}</span></p></div><p className="shrink-0 text-[11px] font-bold tabular-nums text-slate-800">{formatPKR(item.lineTotal ?? Number(item.unitPrice || 0) * Number(item.qty || 0))}</p></div>;
              })}</div></div>
              <div className="p-3 sm:px-4 sm:py-3"><div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]"><span className="text-emerald-700">Paid <b>{formatPKR(order.amountPaid)}</b></span>{!isCompleted && <span className="font-bold text-rose-700">Due {formatPKR(order.balanceDue)}</span>}{isCompleted && order.codOutstanding > 0 && <span className="font-bold text-amber-700">COD to remit {formatPKR(order.codOutstanding)}</span>}</div>
                {!isCompleted && order.balanceDue > 0.009 && <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(110px,0.8fr)_minmax(150px,1fr)_minmax(150px,1fr)_auto]"><input aria-label="Payment amount" className={`${inputCls} py-2.5`} type="number" min="0.01" max={order.balanceDue} value={draft.amount} onChange={(event) => setOrderPaymentDrafts((current) => ({ ...current, [order._id]: { ...draft, amount: event.target.value } }))} placeholder="Amount" /><FloatingSelect label="Payment received" options={[{ value: 'cash', label: 'Cash' }, { value: 'online-transfer', label: 'Online transfer' }, { value: 'cod', label: 'COD via courier' }]} value={draft.method} onChange={(method) => setOrderPaymentDrafts((current) => ({ ...current, [order._id]: { ...draft, method } }))} searchable={false} containerClassName="text-xs" /><input aria-label="Payment reference" className={`${inputCls} py-2.5`} value={draft.reference || ''} onChange={(event) => setOrderPaymentDrafts((current) => ({ ...current, [order._id]: { ...draft, reference: event.target.value } }))} placeholder="Reference (optional)" /><button type="button" disabled={busy} onClick={() => void addOrderPayment(order)} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50">Record payment</button></div>}
                {!isCompleted && order.balanceDue <= 0.009 && <button type="button" disabled={busy} onClick={() => void completeDeliverySale(order)} className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50 sm:w-auto">Mark as sale · deduct stock</button>}
                {isCompleted && order.codOutstanding > 0 && <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]"><input className={`${inputCls} py-2.5`} type="number" min="0.01" max={order.codOutstanding} value={draft.amount} onChange={(event) => setOrderPaymentDrafts((current) => ({ ...current, [order._id]: { ...draft, amount: event.target.value } }))} placeholder="Courier remittance" /><button type="button" disabled={busy} onClick={() => void recordCodRemittance(order)} className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Record COD remittance</button></div>}
                {(order.deliveryPayments?.length > 0 || Number(order.storeCreditRedeemed || 0) > 0) && <details className="mt-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"><summary className="cursor-pointer text-xs font-semibold text-slate-600">Payment history ({(order.deliveryPayments?.length || 0) + (Number(order.storeCreditRedeemed || 0) > 0 ? 1 : 0)})</summary><div className="mt-2 space-y-1">{Number(order.storeCreditRedeemed || 0) > 0 && <p className="flex justify-between text-xs text-slate-500"><span>Store credit</span><span>{formatPKR(order.storeCreditRedeemed)}</span></p>}{(order.deliveryPayments || []).map((payment) => <p key={payment._id || payment.paymentId} className="flex justify-between text-xs text-slate-500"><span>{payment.method === 'cod' ? 'COD' : payment.method === 'online-transfer' ? 'Online transfer' : 'Cash'}{payment.reference ? ` · ${payment.reference}` : ''}</span><span>{formatPKR(payment.amount)}</span></p>)}</div></details>}
              </div>
            </article>;
          })}
        </div>
        <footer className="flex justify-between border-t border-slate-200 bg-white px-4 py-3 sm:px-6"><span className="self-center text-xs text-slate-400">Showing {visibleDeliveryOrders.length} of {deliveryOrders.length}</span><button type="button" onClick={() => void refreshDeliveryOrders()} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"><RefreshCw size={13} />Refresh</button></footer>
      </section>
    </div>}
    </>
  );
};

export default BoutiquePOSScreen;
