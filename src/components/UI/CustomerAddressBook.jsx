import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { MapPin, Pencil, Plus, X } from 'lucide-react';
import api from '../../pages/POSTerminal/_legacy/api/axios';
import FloatingInput from './FloatingInput';
import FloatingSelect from './FloatingSelect';

export const formatCustomerAddress = (address) => [address?.street, address?.area, address?.city]
  .map((part) => String(part || '').trim())
  .filter(Boolean)
  .join(', ');

const CustomerAddressBook = ({
  customer,
  value = '',
  onSelectAddress,
  onCustomerChange,
  allowOneTimeAddress = false,
  oneTimeAddress = '',
  onOneTimeAddressChange,
  label = 'Customer address',
  manageOnly = false,
}) => {
  const [adding, setAdding] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState('');
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ label: 'Home', street: '', area: '', city: '', isDefault: false });
  const addresses = Array.isArray(customer?.addresses) ? customer.addresses : [];
  const options = useMemo(() => [
    ...addresses.map((address) => ({
      value: String(address._id),
      label: `${address.label || 'Address'}${address.isDefault ? ' · Default' : ''}`,
      meta: formatCustomerAddress(address),
    })),
    ...(customer?._id ? [{ value: '__add_customer_address__', label: '+ Add address to customer profile' }] : []),
    ...(allowOneTimeAddress ? [{ value: '__one_time_address__', label: 'Enter a one-time delivery address' }] : []),
  ], [addresses, customer?._id, allowOneTimeAddress]);
  const selectedValue = value || (allowOneTimeAddress && !customer?._id ? '__one_time_address__' : '');

  const select = (nextValue) => {
    if (nextValue === '__add_customer_address__') {
      setEditingAddressId('');
      setDraft({ label: 'Home', street: '', area: '', city: '', isDefault: addresses.length === 0 });
      setAdding(true);
      return;
    }
    if (nextValue === '__one_time_address__') {
      onSelectAddress?.(null);
      return;
    }
    const address = addresses.find((row) => String(row._id) === String(nextValue));
    onSelectAddress?.(address || null);
  };

  const editAddress = (address) => {
    setDraft({
      label: address.label || 'Home',
      street: address.street || '',
      area: address.area || '',
      city: address.city || '',
      isDefault: !!address.isDefault,
    });
    setEditingAddressId(String(address._id));
    setAdding(true);
  };

  const saveAddress = async () => {
    if (!customer?._id) return toast.error('Select a customer profile before saving an address.');
    if (!draft.label.trim() || !draft.street.trim()) return toast.error('Enter an address label and street address.');
    setSaving(true);
    try {
      const addressData = {
        label: draft.label.trim(),
        street: draft.street.trim(),
        area: draft.area.trim(),
        city: draft.city.trim(),
        isDefault: draft.isDefault || (!editingAddressId && addresses.length === 0),
      };
      const response = editingAddressId
        ? await api.patch(`/api/customers/${customer._id}/addresses/${editingAddressId}`, addressData)
        : await api.post(`/api/customers/${customer._id}/addresses`, addressData);
      const updatedCustomer = { ...customer, addresses: response.data?.data || [] };
      onCustomerChange?.(updatedCustomer);
      const savedAddress = updatedCustomer.addresses.find((row) => String(row._id) === String(editingAddressId))
        || updatedCustomer.addresses.at(-1);
      if (!manageOnly) onSelectAddress?.(savedAddress || null);
      setAdding(false);
      setEditingAddressId('');
      toast.success(editingAddressId ? 'Address updated.' : 'Address saved to customer profile.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not save this address.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-2">
      {manageOnly ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-600">{label}</p>
            <button type="button" onClick={() => select('__add_customer_address__')} className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-indigo-700 hover:bg-indigo-50"><Plus size={13} />Add address</button>
          </div>
          {addresses.length ? <div className="space-y-2">{addresses.map((address) => (
            <div key={address._id} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <MapPin size={15} className="mt-0.5 shrink-0 text-indigo-600" />
              <div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-800">{address.label || 'Address'}{address.isDefault ? <span className="ml-1.5 text-[10px] font-semibold text-indigo-600">Default</span> : null}</p><p className="mt-0.5 text-xs text-slate-500">{formatCustomerAddress(address) || 'Address details not provided'}</p></div>
              <button type="button" onClick={() => editAddress(address)} aria-label={`Edit ${address.label || 'address'}`} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-indigo-700"><Pencil size={12} />Edit</button>
            </div>
          ))}</div> : <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-500">No saved addresses yet.</p>}
        </div>
      ) : <FloatingSelect
        label={label}
        options={options}
        value={selectedValue}
        onChange={select}
        placeholder={customer?._id ? 'Choose a saved address…' : 'Enter a one-time address…'}
        searchable
        containerClassName="text-xs"
      />}
      {!manageOnly && customer?._id && addresses.some((address) => String(address._id) === String(selectedValue)) && (
        <button type="button" onClick={() => editAddress(addresses.find((address) => String(address._id) === String(selectedValue)))} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"><Pencil size={12} />Edit selected address</button>
      )}
      {allowOneTimeAddress && selectedValue === '__one_time_address__' && (
        <FloatingInput
          label="One-time delivery address"
          value={oneTimeAddress}
          onChange={(event) => onOneTimeAddressChange?.(event.target.value)}
        />
      )}
      {adding && (
        <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
          <div className="grid grid-cols-2 gap-2">
            <FloatingInput label="Address label" value={draft.label} onChange={(event) => setDraft((current) => ({ ...current, label: event.target.value }))} placeholder="Home, Work…" />
            <FloatingInput label="Street address" value={draft.street} onChange={(event) => setDraft((current) => ({ ...current, street: event.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <FloatingInput label="Area" value={draft.area} onChange={(event) => setDraft((current) => ({ ...current, area: event.target.value }))} />
            <FloatingInput label="City" value={draft.city} onChange={(event) => setDraft((current) => ({ ...current, city: event.target.value }))} />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            <input type="checkbox" checked={draft.isDefault} onChange={(event) => setDraft((current) => ({ ...current, isDefault: event.target.checked }))} />
            Set as customer’s default address
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setAdding(false); setEditingAddressId(''); }} disabled={saving} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"><X size={12} />Cancel</button>
            <button type="button" onClick={() => void saveAddress()} disabled={saving} className="flex-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save address'}</button>
          </div>
        </div>
      )}
      {!customer?._id && !allowOneTimeAddress && <p className="text-[11px] text-slate-500">Select a customer profile to choose or save their addresses.</p>}
    </div>
  );
};

export default CustomerAddressBook;
