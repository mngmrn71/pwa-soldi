const STORAGE_KEY = 'le_mie_spese_tx_v1';

let transactions = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');

// Elementi DOM
const monthFilter = document.getElementById('monthFilter');
const searchFilter = document.getElementById('searchFilter');
const accountFilter = document.getElementById('accountFilter');
const txBody = document.getElementById('txBody');
const emptyState = document.getElementById('emptyState');
const totalIncomeEl = document.getElementById('totalIncome');
const totalExpenseEl = document.getElementById('totalExpense');
const netBalanceEl = document.getElementById('netBalance');

const txFormSection = document.getElementById('txFormSection');
const txForm = document.getElementById('txForm');
const formTitle = document.getElementById('formTitle');
const toggleFormBtn = document.getElementById('toggleFormBtn');
const cancelFormBtn = document.getElementById('cancelFormBtn');
const csvInput = document.getElementById('csvInput');
const exportCsvBtn = document.getElementById('exportCsvBtn');

// Imposta mese corrente di default
const now = new Date();
monthFilter.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function formatCurrency(val) {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(val);
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function makeFingerprint(tx) {
  return `${tx.date.slice(0, 10)}|${tx.desc.trim().toLowerCase()}|${Number(tx.amount).toFixed(2)}|${tx.type}`;
}

function render() {
  const selectedMonth = monthFilter.value;
  const search = searchFilter.value.trim().toLowerCase();
  const acc = accountFilter.value;

  const filtered = transactions
    .filter((tx) => (!selectedMonth || tx.date.startsWith(selectedMonth)))
    .filter((tx) => (!acc || tx.account === acc))
    .filter((tx) => (!search || tx.desc.toLowerCase().includes(search) || tx.category.toLowerCase().includes(search)))
    .sort((a, b) => b.date.localeCompare(a.date));

  let income = 0;
  let expense = 0;
  filtered.forEach((tx) => {
    if (tx.type === 'entrata') income += Number(tx.amount);
    else expense += Number(tx.amount);
  });

  totalIncomeEl.textContent = `+${formatCurrency(income)}`;
  totalExpenseEl.textContent = `-${formatCurrency(expense)}`;
  const net = income - expense;
  netBalanceEl.textContent = `${net >= 0 ? '+' : ''}${formatCurrency(net)}`;

  txBody.innerHTML = '';
  if (filtered.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  filtered.forEach((tx) => {
    const tr = document.createElement('tr');
    const sign = tx.type === 'entrata' ? '+' : '-';
    const cls = tx.type === 'entrata' ? 'amt-in' : 'amt-out';
    tr.innerHTML = `
      <td>${formatDate(tx.date)}</td>
      <td>${tx.desc}</td>
      <td>${tx.account}</td>
      <td>${tx.category}</td>
      <td class="num ${cls}">${sign}${formatCurrency(Number(tx.amount))}</td>
      <td class="actions-col">
        <button class="btn secondary small" onclick="editTx('${tx.id}')">Modifica</button>
        <button class="btn danger small" onclick="deleteTx('${tx.id}')">Elimina</button>
      </td>
    `;
    txBody.appendChild(tr);
  });
}

// Apertura / chiusura form
toggleFormBtn.addEventListener('click', () => {
  txForm.reset();
  document.getElementById('txId').value = '';
  const localNow = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  document.getElementById('txDate').value = localNow;
  formTitle.textContent = 'Nuova transazione';
  txFormSection.classList.remove('hidden');
});

cancelFormBtn.addEventListener('click', () => {
  txFormSection.classList.add('hidden');
});

// Salvataggio form
txForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('txId').value;
  const tx = {
    id: id || crypto.randomUUID(),
    date: document.getElementById('txDate').value,
    type: document.getElementById('txType').value,
    desc: document.getElementById('txDesc').value.trim(),
    amount: parseFloat(document.getElementById('txAmount').value),
    account: document.getElementById('txAccount').value,
    category: document.getElementById('txCategory').value
  };

  if (id) {
    transactions = transactions.map((t) => (t.id === id ? tx : t));
  } else {
    transactions.push(tx);
  }
  save();
  txFormSection.classList.add('hidden');
  render();
});

window.editTx = (id) => {
  const tx = transactions.find((t) => t.id === id);
  if (!tx) return;
  document.getElementById('txId').value = tx.id;
  document.getElementById('txDate').value = tx.date;
  document.getElementById('txType').value = tx.type;
  document.getElementById('txDesc').value = tx.desc;
  document.getElementById('txAmount').value = tx.amount;
  document.getElementById('txAccount').value = tx.account;
  document.getElementById('txCategory').value = tx.category;
  formTitle.textContent = 'Modifica transazione';
  txFormSection.classList.remove('hidden');
};

window.deleteTx = (id) => {
  if (!confirm('Eliminare questa transazione?')) return;
  transactions = transactions.filter((t) => t.id !== id);
  save();
  render();
};

// Esporta CSV
exportCsvBtn.addEventListener('click', () => {
  const header = 'Data,Descrizione,Conto,Categoria,Tipologia,Importo\n';
  const rows = transactions.map((t) =>
    `"${t.date}","${t.desc.replace(/"/g, '""')}","${t.account}","${t.category}","${t.type}",${t.type === 'uscita' ? '-' : ''}${t.amount}`
  ).join('\n');
  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `spese_export_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
});

// Importa CSV base con anti-duplicati
csvInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const lines = reader.result.split(/\r?\n/).filter(Boolean);
    const existing = new Set(transactions.map(makeFingerprint));
    let added = 0;

    lines.slice(1).forEach((line) => {
      const cols = line.split(/,|;/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (cols.length < 6) return;
      const [date, desc, account, category, typeRaw, amountRaw] = cols;
      const amount = Math.abs(parseFloat(amountRaw.replace(',', '.')));
      if (!date || !desc || isNaN(amount)) return;
      const type = (typeRaw.toLowerCase().includes('entrata') || parseFloat(amountRaw.replace(',', '.')) > 0) && !typeRaw.toLowerCase().includes('uscita')
        ? 'entrata'
        : 'uscita';

      const tx = { id: crypto.randomUUID(), date, desc, account: account || 'Revolut', category: category || 'Altro', type, amount };
      const fp = makeFingerprint(tx);
      if (!existing.has(fp)) {
        transactions.push(tx);
        existing.add(fp);
        added++;
      }
    });

    save();
    render();
    alert(`Importate ${added} nuove transazioni (duplicati ignorati).`);
    csvInput.value = '';
  };
  reader.readAsText(file);
});

// Filtri live
monthFilter.addEventListener('change', render);
searchFilter.addEventListener('input', render);
accountFilter.addEventListener('change', render);

// Avvio
render();

// Registrazione Service Worker per uso offline
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}