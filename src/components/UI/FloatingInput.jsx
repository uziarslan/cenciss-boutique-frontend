const FloatingInput = ({ label, icon: Icon, as: Element = 'input', className = '', ...props }) => (
  <div className={'relative min-w-0 pt-1 ' + className}>
    {label && <label className="pointer-events-none absolute left-3 top-0 z-10 -translate-y-1/2 bg-white px-1 text-[11px] font-semibold text-gray-500">{label}</label>}
    {Icon && <Icon size={14} className="pointer-events-none absolute left-3 top-[22px] z-10 -translate-y-1/2 text-gray-400" />}
    <Element {...props} className={'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-400 ' + (Icon ? 'pl-9 ' : '') + (Element === 'textarea' ? 'min-h-24 resize-y ' : '') + (props.className || '')} />
  </div>
);

export default FloatingInput;
