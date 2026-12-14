import FloatingInput from './FloatingInput';

const CustomerRegistrationForm = ({ customer, onChange, onSubmit, saving, onCancel }) => (
  <div className="space-y-3 pt-3">
    <div className="grid grid-cols-2 gap-2.5">
      <FloatingInput label="Name" value={customer.name} onChange={(event) => onChange('name', event.target.value)} />
      <FloatingInput label="Phone (required)" inputMode="tel" value={customer.phone} onChange={(event) => onChange('phone', event.target.value)} />
    </div>
    <FloatingInput label="Email (optional)" type="email" value={customer.email} onChange={(event) => onChange('email', event.target.value)} />
    <details className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">Add address <span className="font-normal text-slate-400">· optional</span></summary>
      <div className="mt-3 space-y-3">
        <FloatingInput label="Street address" value={customer.street} onChange={(event) => onChange('street', event.target.value)} />
        <div className="grid grid-cols-2 gap-2.5">
          <FloatingInput label="Area" value={customer.area} onChange={(event) => onChange('area', event.target.value)} />
          <FloatingInput label="City" value={customer.city} onChange={(event) => onChange('city', event.target.value)} />
        </div>
      </div>
    </details>
    <div className="flex gap-2 pt-1">
      <button type="button" onClick={onCancel} className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">Back to search</button>
      <button type="button" disabled={saving} onClick={onSubmit} className="flex-1 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60">{saving ? 'Saving…' : 'Save customer'}</button>
    </div>
  </div>
);

export default CustomerRegistrationForm;
