import { useState, useEffect } from 'react';
import { X, Receipt, ChevronDown, Banknote, CreditCard, Layers, Wallet, Landmark, ShoppingBag } from 'lucide-react';
import clsx from 'clsx';
import { useGetSalesTransactionsQuery, useGetSalesTransactionByIdQuery, reportQueryOpts } from '../../store/baseApi';
import { fmt } from './ReportShared';
import { formatInTimeZone } from '../../utils/datetime';
import Portal from '../../components/UI/Portal';

const PAYMENT_META = {
  cash:         { label: 'Cash',      Icon: Banknote },
  card:         { label: 'Card',      Icon: CreditCard },
  'online-transfer': { label: 'Online Transfer', Icon: Landmark },
  'split-bill': { label: 'Split',     Icon: Layers },
  split:        { label: 'Split',     Icon: Layers },
  allowance:    { label: 'Allowance', Icon: Wallet },
};

const fmtRate = (r) => String(+Number(r || 0).toFixed(2));

export const discountRateFor = (tx) => (
  Number(tx?.discountPercent) > 0 ? Number(tx.discountPercent) : 0
);

export const serviceChargeRateFor = (tx) => {
  const explicit = Number(tx?.effectiveServiceChargeRate || tx?.serviceChargeRate || 0);
  if (explicit > 0) return explicit;
  const amount = Number(tx?.serviceChargeAmount || 0);
  const subtotal = Number(tx?.subtotal || 0);
  return amount > 0 && subtotal > 0 ? Math.round(amount / subtotal * 10000) / 100 : 0;
};

// One expandable transaction row.
export const TxnRow = ({ tx, tz }) => {
  const [open, setOpen] = useState(false);
  const { data: detailedTx, isFetching: detailFetching } = useGetSalesTransactionByIdQuery(tx?._id, {
    skip: !open || !tx?._id,
  });
  const detail = detailedTx || tx;
  const pm = PAYMENT_META[tx.paymentMethod] ?? { label: tx.paymentMethod, Icon: Banknote };
  const PmIcon = pm.Icon;
  const isRefund = tx.isRefund || tx.status === 'refunded';
  const isHeld = tx.status === 'held';
  const discountRate = discountRateFor(tx);
  const serviceRate = serviceChargeRateFor(detail);

  // Compact meta line: date · cashier · table · payment + card.
  const meta = [
    tx.createdAt
      ? formatInTimeZone(tx.createdAt, tz, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })
      : null,
    tx.cashierName || null,
    tx.customerName || tx.chargeToSalaryEmployeeName || tx.allowanceSubjectName || null,
    tx.tableNumber ? `Table ${tx.tableNumber}` : null,
    tx.orderType ? tx.orderType.replace('-', ' ') : null,
    `${pm.label}${tx.cardLast4 ? ` ****${tx.cardLast4}` : ''}`,
  ].filter(Boolean).join(' · ');

  const address = detail?.deliveryAddress
    ? [detail.deliveryAddress.label, detail.deliveryAddress.street, detail.deliveryAddress.area, detail.deliveryAddress.city].filter(Boolean).join(', ')
    : '';
  const orderType = detail?.orderType === 'retail' || detail?.orderType === 'walk-in' ? 'Walk-in' : String(detail?.orderType || '').replaceAll('-', ' ');

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-slate-50"
      >
        <ChevronDown size={16} className={clsx('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-bold text-slate-800">
              {tx.transactionNumber || '—'}
              {isRefund && <span className="ml-2 text-[10px] font-bold uppercase text-rose-600">Refund</span>}
              {isHeld && <span className="ml-2 text-[10px] font-bold uppercase text-amber-600">Held</span>}
            </p>
            <div className="shrink-0 text-right"><p className={clsx('text-sm font-bold tabular-nums', isRefund ? 'text-rose-600' : 'text-slate-900')}>PKR {fmt(tx.totalAmount)}</p><span className="text-[10px] font-bold uppercase tracking-wide text-emerald-600">{String(tx.status || 'completed').replaceAll('-', ' ')}</span></div>
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-500">{tx.createdAt ? formatInTimeZone(tx.createdAt, tz, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : '—'}{tx.cashierName ? ` · ${tx.cashierName}` : ''}{tx.customerName ? ` · ${tx.customerName}` : ''}</p>
          <p className="mt-1 truncate text-[11px] text-slate-400">{(tx.items ?? []).map((item) => `${item.name}${Number(item.qty || 0) > 1 ? ` ×${item.qty}` : ''}`).join(' · ') || meta}</p>
        </div>
      </button>

      {open && (
        <div className="border-t border-slate-100 bg-slate-50/60 px-4 pb-3 pt-2.5">
          {detailFetching && !detailedTx ? <div className="mb-2 h-16 animate-pulse rounded-xl bg-slate-100" /> : <>
          <div className="mb-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-500">
            {orderType && <span className="font-medium capitalize text-slate-600">{orderType}</span>}
            {detail.businessDate && <span>Business day {detail.businessDate}</span>}
            {address && <span className="max-w-full truncate">Delivery: {address}</span>}
            <span className="inline-flex items-center gap-1"><PmIcon size={11} />{pm.label}{detail.cardLast4 ? ` ****${detail.cardLast4}` : ''}</span>
          </div>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {(detail.items ?? []).map((it, i) => {
              const imageUrl = it.retailVariant?.product?.imageUrl || it.imageUrl || it.image || '';
              const sku = it.skuSnapshot || it.retailVariant?.sku || '';
              const optionText = (it.optionsSnapshot || []).map((option) => option.value).filter(Boolean).join(' · ') || it.variation?.name || it.variationName || it.variant || '';
              return <div key={it._id || i} className="flex items-center gap-3 px-3 py-2.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-300">{imageUrl ? <img src={imageUrl} alt={it.name || 'Product'} className="h-full w-full object-cover" loading="lazy" /> : <ShoppingBag size={18} />}</div>
                <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-800">{it.name}{optionText && !it.name?.includes(optionText) ? ` · ${optionText}` : ''}</p><p className="mt-0.5 truncate text-[10px] text-slate-500">{optionText ? `Variant: ${optionText}` : ''}{optionText && sku ? ' · ' : ''}{sku ? `SKU ${sku}` : ''}</p></div>
                <div className="shrink-0 text-right"><p className="text-[10px] text-slate-500">Qty {it.qty}</p><p className="text-[10px] tabular-nums text-slate-500">PKR {fmt(it.unitPrice)}</p></div>
                <p className="w-[88px] shrink-0 text-right text-xs font-semibold tabular-nums text-slate-800">PKR {fmt(it.lineTotal ?? it.qty * it.unitPrice)}</p>
              </div>;
            })}
          </div>

          {(detail.customerName || detail.customerPhone || detail.onlineTransferReference || detail.notes) && (
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-600 space-y-0.5">
              {(detail.customerName || detail.customerPhone) && (
                <p><span className="font-semibold text-slate-700">Customer:</span> {[detail.customerName, detail.customerPhone].filter(Boolean).join(' · ')}</p>
              )}
              {detail.onlineTransferReference && (
                <p><span className="font-semibold text-slate-700">Transfer reference:</span> {detail.onlineTransferReference}</p>
              )}
              {detail.notes && <p><span className="font-semibold text-slate-700">Notes:</span> {detail.notes}</p>}
            </div>
          )}

          <div className="mt-2 space-y-1 border-t border-slate-200 pt-2 text-xs">
            <div className="flex justify-between text-slate-500"><span>Subtotal</span><span className="tabular-nums">PKR {fmt(detail.subtotal)}</span></div>
            {detail.taxAmount > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Tax{detail.effectiveTaxRate ? ` (${fmtRate(detail.effectiveTaxRate)}%)` : ''}</span>
                <span className="tabular-nums">PKR {fmt(detail.taxAmount)}</span>
              </div>
            )}
            {detail.serviceChargeAmount > 0 && <div className="flex justify-between text-slate-500"><span>Service Charge{serviceRate > 0 ? ` (${fmtRate(serviceRate)}%)` : ''}</span><span className="tabular-nums">PKR {fmt(detail.serviceChargeAmount)}</span></div>}
            {detail.discountAmount > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>{detail.promo?.code ? `Promo ${detail.promo.code}` : `Discount${discountRate > 0 ? ` (${fmtRate(discountRate)}%)` : ''}`}</span>
                <span className="tabular-nums">− PKR {fmt(detail.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-slate-800"><span>Total</span><span className="tabular-nums">PKR {fmt(detail.totalAmount)}</span></div>
          </div>
          </>}
        </div>
      )}
    </div>
  );
};

// Slide-over drawer that lists the transactions behind a clicked report row.
// `params` carries the row's filters (from/to/outlet + period/groupBy | menuItem | cashier).
// The drawer stays mounted and animates via translate/opacity so it slides in
// and out smoothly.
const ReportDrillDrawer = ({ open, onClose, title, subtitle, params, tz }) => {
  // Retain the last params + title so content stays put while the panel slides
  // out (params goes null the instant the parent closes the drawer).
  const [lastParams, setLastParams] = useState(null);
  const [lastTitle, setLastTitle] = useState({ title, subtitle });
  useEffect(() => {
    if (params) setLastParams(params);
    if (title) setLastTitle({ title, subtitle });
  }, [params, title, subtitle]);
  const queryParams = params || lastParams;
  const headerTitle = title || lastTitle.title;
  const headerSubtitle = subtitle || lastTitle.subtitle;

  const { data, isFetching } = useGetSalesTransactionsQuery(queryParams, {
    skip: !queryParams,
    ...reportQueryOpts,
  });
  const transactions = data?.transactions ?? [];
  const grandTotal = transactions.reduce(
    (s, t) => s + (t.status === 'held' ? 0 : (t.isRefund || t.status === 'refunded' ? -1 : 1) * Number(t.totalAmount || 0)),
    0,
  );

  return (
    <Portal>
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={clsx(
          'fixed inset-0 bg-black/30 z-[60] transition-opacity duration-300',
          open ? 'opacity-100' : 'opacity-0 pointer-events-none',
        )}
      />
      {/* Panel */}
      <div
        className={clsx(
          'safe-area-drawer fixed top-0 right-0 h-full w-full max-w-md bg-white shadow-2xl z-[70] flex flex-col',
          'transition-transform duration-300 ease-out will-change-transform',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
        aria-hidden={!open}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-indigo-500">
              <Receipt size={12} /> Transactions
            </div>
            <h2 className="text-base font-bold text-gray-900 mt-0.5 truncate">{headerTitle}</h2>
            {headerSubtitle && <p className="text-xs text-gray-400 mt-0.5 truncate">{headerSubtitle}</p>}
          </div>
          <button onClick={onClose} className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-700" aria-label="Close transactions">
            <X size={18} />
          </button>
        </div>

        {/* Summary strip */}
        {!isFetching && transactions.length > 0 && (
          <div className="px-5 py-3 bg-slate-50/60 border-b border-gray-100 flex items-center justify-between text-sm">
            <span className="text-gray-500">
              {transactions.length} transaction{transactions.length === 1 ? '' : 's'}{data?.truncated ? ' (first 500)' : ''}
            </span>
            <span className="font-bold text-gray-900 tabular-nums">Rs. {fmt(grandTotal)}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2">
          {isFetching ? (
            Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-14 bg-gray-100 rounded-xl animate-pulse" />)
          ) : transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center gap-2">
              <div className="w-12 h-12 rounded-2xl bg-gray-50 flex items-center justify-center">
                <Receipt size={20} className="text-gray-300" />
              </div>
              <p className="text-sm text-gray-400">No transactions for this selection.</p>
            </div>
          ) : (
            transactions.map((tx) => <TxnRow key={tx._id} tx={tx} tz={tz} />)
          )}
        </div>
      </div>
    </Portal>
  );
};

export default ReportDrillDrawer;
