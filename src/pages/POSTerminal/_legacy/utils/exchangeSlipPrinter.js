const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const pkr = (amount) => `PKR ${Number(amount || 0).toLocaleString('en-PK', { maximumFractionDigits: 2 })}`;

const itemRows = (items = []) => items.map((item) => `
  <tr>
    <td>${escapeHtml(item.name)}<small>${Number(item.quantity || 0)} × ${pkr(item.unitPrice)}${item.sku ? ` · ${escapeHtml(item.sku)}` : ''}</small></td>
    <td class="qty">${Number(item.quantity || 0)}</td>
    <td class="money">${pkr(item.lineTotal)}</td>
  </tr>
`).join('') || '<tr><td colspan="3" class="muted">No items</td></tr>';

export const printExchangeSlip = (data) => new Promise((resolve, reject) => {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.title = 'Exchange slip print';
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';

  const exchange = data.exchange || {};
  const credit = exchange.storeCreditIssued || null;
  const date = new Date(exchange.createdAt || Date.now()).toLocaleString();
  const customer = data.customer || exchange.customer || null;
  const returnedRows = itemRows(data.returnedItems);
  const replacementRows = itemRows(data.replacementItems);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Exchange ${escapeHtml(exchange.exchangeNumber)}</title>
    <style>
      @page { size: 80mm auto; margin: 4mm; }
      * { box-sizing: border-box; }
      body { width: 72mm; margin: 0 auto; color: #111; font: 11px Arial, sans-serif; }
      h1 { margin: 0; font-size: 18px; text-align: center; }
      h2 { margin: 7px 0 4px; font-size: 13px; text-align: center; letter-spacing: .5px; }
      p { margin: 3px 0; }
      .center { text-align: center; }
      .muted { color: #555; }
      .rule { border-top: 1px dashed #333; margin: 7px 0; }
      .meta { display: flex; justify-content: space-between; gap: 8px; margin: 3px 0; }
      .meta span:last-child { text-align: right; }
      .section { margin: 8px 0 3px; font-weight: 700; font-size: 11px; text-transform: uppercase; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 3px 0; vertical-align: top; }
      td:first-child { width: 60%; }
      td small { display: block; color: #555; margin-top: 2px; }
      .qty { width: 10%; text-align: center; }
      .money { width: 30%; text-align: right; white-space: nowrap; }
      .total { font-size: 13px; font-weight: 700; border-top: 1px solid #111; padding-top: 5px; margin-top: 5px; }
      .credit { border: 1px solid #111; padding: 7px; margin-top: 7px; text-align: center; }
      .credit-code { font: bold 14px monospace; letter-spacing: .5px; overflow-wrap: anywhere; }
      .footer { margin-top: 10px; font-size: 10px; text-align: center; }
      @media screen { body { padding: 4mm 0; } }
    </style></head><body>
      <h1>${escapeHtml(data.outletName || 'Boutique')}</h1>
      <h2>EXCHANGE SLIP</h2>
      <div class="rule"></div>
      <div class="meta"><span>Exchange #</span><strong>${escapeHtml(exchange.exchangeNumber || '—')}</strong></div>
      <div class="meta"><span>Date</span><span>${escapeHtml(date)}</span></div>
      <div class="meta"><span>Original receipt</span><span>${escapeHtml(data.originalReceipt || '—')}</span></div>
      ${exchange.replacementSale?.transactionNumber ? `<div class="meta"><span>Replacement receipt</span><span>${escapeHtml(exchange.replacementSale.transactionNumber)}</span></div>` : ''}
      ${customer ? `<div class="meta"><span>Customer</span><span>${escapeHtml(customer.name || 'Customer')}</span></div>${customer.phone ? `<div class="meta"><span>Phone</span><span>${escapeHtml(customer.phone)}</span></div>` : ''}` : '<div class="meta"><span>Customer</span><span>Walk-in</span></div>'}
      <div class="rule"></div>
      <div class="section">Returned items</div>
      <table><tbody>${returnedRows}</tbody></table>
      <div class="meta"><span>Returned value</span><strong>${pkr(exchange.returnedValue)}</strong></div>
      <div class="section">Replacement items</div>
      <table><tbody>${replacementRows}</tbody></table>
      <div class="meta"><span>Replacement total</span><strong>${pkr(exchange.replacementValue)}</strong></div>
      <div class="rule"></div>
      ${Number(exchange.amountCollected) > 0 ? `<div class="meta"><span>Collected (${escapeHtml(exchange.paymentMethod || data.paymentMethod || 'payment')})</span><strong>${pkr(exchange.amountCollected)}</strong></div>` : ''}
      ${Number(data.cashTendered) > Number(exchange.amountCollected || 0) ? `<div class="meta"><span>Cash received</span><span>${pkr(data.cashTendered)}</span></div><div class="meta"><span>Change returned</span><span>${pkr(Number(data.cashTendered) - Number(exchange.amountCollected || 0))}</span></div>` : ''}
      ${credit ? `<div class="credit"><p><strong>STORE CREDIT ISSUED</strong></p><p class="credit-code">${escapeHtml(credit.code)}</p><p>Issued: ${pkr(credit.issuedAmount || Math.max(0, Number(exchange.returnedValue || 0) - Number(exchange.replacementValue || 0)))}</p><p>Available balance: <strong>${pkr(credit.balance)}</strong></p><p class="muted">Keep this slip to use the credit.</p></div>` : ''}
      ${data.reason ? `<div class="rule"></div><p><strong>Reason:</strong> ${escapeHtml(data.reason)}</p>` : ''}
      <div class="footer">Please keep this slip for your records.</div>
    </body></html>`;

  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc) {
    frame.remove();
    reject(new Error('Could not prepare the exchange slip for printing.'));
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  frame.contentWindow?.addEventListener('afterprint', () => {
    frame.remove();
    resolve(true);
  }, { once: true });
  frame.contentWindow?.focus();
  setTimeout(() => {
    try {
      if (typeof frame.contentWindow?.print !== 'function') throw new Error('This browser cannot print the exchange slip.');
      frame.contentWindow?.print();
      setTimeout(() => {
        if (frame.isConnected) frame.remove();
        resolve(true);
      }, 1000);
    } catch (error) {
      frame.remove();
      reject(error);
    }
  }, 100);
});
