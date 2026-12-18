const STORAGE_KEY = 'le_mie_spese_tx_v1';
const ACCOUNTS = ['Intesa', 'Revolut', 'Portafoglio', 'Risparmi'];

let transactions = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]').map((tx) => ({
  ...tx,
  account: tx.account === 'Contanti' ? 'Portafoglio' : tx.account,
  toAccount: tx.toAccount === 'Contanti' ? 'Portafoglio' : tx.toAccount
}));

// Elementi DOM
const monthFilter = document.getElementById('monthFilter');
const searchFilter = document.getElementById('searchFilter');
const accountFilter = document.getElementById('accountFilter');
const txList = document.getElementById('txList');
const emptyState = document.getElementById('emptyState');

const incomeLabel = document.getElementById('incomeLabel');
const expenseLabel = document.getElementById('expenseLabel');
const balanceLabel = document.getElementById('balanceLabel');
const totalIncomeEl = document.getElementById('totalIncome');
const totalExpenseEl = document.getElementById('totalExpense');
const netBalanceEl = document.getElementById('netBalance');
const accountsGrid = document.getElementById('accountsGrid');

const txFormSection = document.getElementById('txFormSection');
const txForm = document.getElementById('txForm');
const formTitle = document.getElementById('formTitle');
const toggleFormBtn = document.getElementById('toggleFormBtn');
const cancelFormBtn = document.getElementById('cancelFormBtn');
const deleteFormBtn = document.getElementById('deleteFormBtn');
const csvInput = document.getElementById('csvInput');
const exportCsvBtn = document.getElementById('exportCsvBtn');

const txTypeSelect = document.getElementById('txType');
const txAccountLabel = document.getElementById('txAccountLabel');
const txToAccountLabel = document.getElementById('txToAccountLabel');
const txCategoryLabel = document.getElementById('txCategoryLabel');

// Imposta mese corrente di default
const now = new Date();
monthFilter.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function formatCurrency(val) {
  return new Intl.NumberFormat('it-IT', {
    style: 'currency',
    currency: 'EUR',
    useGrouping: true
  }).format(val);
}

function formatDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function makeFingerprint(tx) {
  return `${tx.date.slice(0, 10)}|${tx.desc.trim().toLowerCase()}|${Number(tx.amount).toFixed(2)}|${tx.type}`;
}

function syncTypeUI() {
  const isTrf = txTypeSelect.value === 'trasferimento';
  txToAccountLabel.classList.toggle('hidden', !isTrf);
  txCategoryLabel.classList.toggle('hidden', isTrf);
  txAccountLabel.firstChild.textContent = isTrf ? 'Da contenitore ' : 'Contenitore ';
}

txTypeSelect.addEventListener('change', syncTypeUI);

window.toggleAccountFilter = (accName) => {
  accountFilter.value = accountFilter.value === accName ? '' : accName;
  render();
};

function render() {
  const selectedMonth = monthFilter.value;
  const search = searchFilter.value.trim().toLowerCase();
  const acc = accountFilter.value;

  // 1. Calcolo saldi TOTALI (storico completo) per ogni contenitore
  const balances = {};
  ACCOUNTS.forEach((a) => (balances[a] = 0));

  transactions.forEach((tx) => {
    const amt = Number(tx.amount);
    if (tx.type === 'entrata') {
      balances[tx.account] = (balances[tx.account] || 0) + amt;
    } else if (tx.type === 'uscita') {
      balances[tx.account] = (balances[tx.account] || 0) - amt;
    } else if (tx.type === 'trasferimento') {
      balances[tx.account] = (balances[tx.account] || 0) - amt;
      if (tx.toAccount) {
        balances[tx.toAccount] = (balances[tx.toAccount] || 0) + amt;
      }
    }
  });

  const totalPositive = ACCOUNTS.reduce((sum, a) => sum + Math.max(0, balances[a] || 0), 0);

  accountsGrid.innerHTML = ACCOUNTS.map((a) => {
    const bal = balances[a] || 0;
    const pct = totalPositive > 0 ? Math.round((Math.max(0, bal) / totalPositive) * 100) : 0;
    const isActive = acc === a ? 'active' : '';
    return `
      <div class="account-pill ${isActive}" onclick="toggleAccountFilter('${a}')">
        <div class="acc-top">
          <span class="acc-name">${a}</span>
          <span class="acc-pct">${pct}%</span>
        </div>
        <span class="acc-val">${formatCurrency(bal)}</span>
      </div>
    `;
  }).join('');

  // 2. Filtraggio transazioni
  const filtered = transactions
    .filter((tx) => (!selectedMonth || tx.date.startsWith(selectedMonth)))
    .filter((tx) => (!acc || tx.account === acc || tx.toAccount === acc))
    .filter((tx) => (!search || tx.desc.toLowerCase().includes(search) || (tx.category || '').toLowerCase().includes(search)))
    .sort((a, b) => b.date.localeCompare(a.date));

  // 3. Calcolo Entrate / Uscite / Totale
  let income = 0;
  let expense = 0;
  filtered.forEach((tx) => {
    const amt = Number(tx.amount);
    if (!acc) {
      if (tx.type === 'entrata') income += amt;
      else if (tx.type === 'uscita') expense += amt;
    } else {
      if (tx.type === 'entrata' && tx.account === acc) income += amt;
      else if (tx.type === 'uscita' && tx.account === acc) expense += amt;
      else if (tx.type === 'trasferimento') {
        if (tx.toAccount === acc) income += amt;
        if (tx.account === acc) expense += amt;
      }
    }
  });

  const labelSuffix = acc ? `(${acc})` : '(Tutti)';
  incomeLabel.textContent = `Entrate ${labelSuffix}`;
  expenseLabel.textContent = `Uscite ${labelSuffix}`;
  balanceLabel.textContent = `Totale ${labelSuffix}`;

  totalIncomeEl.textContent = `+${formatCurrency(income)}`;
  totalExpenseEl.textContent = `-${formatCurrency(expense)}`;
  const net = income - expense;
  netBalanceEl.textContent = `${net >= 0 ? '+' : ''}${formatCurrency(net)}`;

  // 4. Render lista mobile
  txList.innerHTML = '';
  if (filtered.length === 0) {
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  filtered.forEach((tx) => {
    const div = document.createElement('div');
    div.className = 'tx-item';
    div.onclick = () => window.editTx(tx.id);

    let sign = '-', cls = 'amt-out', accText = tx.account, catText = tx.category;
    if (tx.type === 'entrata') {
      sign = '+';
      cls = 'amt-in';
    } else if (tx.type === 'trasferimento') {
      sign = '⇄ ';
      cls = 'amt-trf';
      accText = `${tx.account} → ${tx.toAccount || ''}`;
      catText = 'Giroconto';
    }

    div.innerHTML = `
      <div class="tx-left">
        <span class="tx-desc">${tx.desc}</span>
        <span class="tx-meta">${formatDate(tx.date)} · ${accText} · ${catText}</span>
      </div>
      <span class="tx-right ${cls}">${sign}${formatCurrency(Number(tx.amount))}</span>
    `;
    txList.appendChild(div);
  });
}

// Apertura / chiusura form
toggleFormBtn.addEventListener('click', () => {
  txForm.reset();
  document.getElementById('txId').value = '';
  const localNow = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  document.getElementById('txDate').value = localNow;
  formTitle.textContent = 'Nuova transazione';
  deleteFormBtn.classList.add('hidden');
  syncTypeUI();
  txFormSection.classList.remove('hidden');
  txFormSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

cancelFormBtn.addEventListener('click', () => {
  txFormSection.classList.add('hidden');
});

deleteFormBtn.addEventListener('click', () => {
  const id = document.getElementById('txId').value;
  if (!id || !confirm('Eliminare questa transazione?')) return;
  transactions = transactions.filter((t) => t.id !== id);
  save();
  txFormSection.classList.add('hidden');
  render();
});

// Salvataggio form
txForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('txId').value;
  const type = document.getElementById('txType').value;
  const account = document.getElementById('txAccount').value;
  const toAccount = type === 'trasferimento' ? document.getElementById('txToAccount').value : '';

  if (type === 'trasferimento' && account === toAccount) {
    alert('Per un trasferimento scegli due contenitori diversi.');
    return;
  }

  const tx = {
    id: id || crypto.randomUUID(),
    date: document.getElementById('txDate').value,
    type,
    desc: document.getElementById('txDesc').value.trim(),
    amount: parseFloat(document.getElementById('txAmount').value),
    account,
    toAccount,
    category: type === 'trasferimento' ? 'Giroconto' : document.getElementById('txCategory').value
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
  document.getElementById('txToAccount').value = tx.toAccount || 'Revolut';
  document.getElementById('txCategory').value = tx.category === 'Giroconto' ? 'Altro' : tx.category;
  syncTypeUI();
  formTitle.textContent = 'Modifica transazione';
  deleteFormBtn.classList.remove('hidden');
  txFormSection.classList.remove('hidden');
  txFormSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// Esporta CSV
exportCsvBtn.addEventListener('click', () => {
  const header = 'Data,Descrizione,Contenitore,VersoContenitore,Categoria,Tipologia,Importo\n';
  const rows = transactions.map((t) =>
    `"${t.date}","${t.desc.replace(/"/g, '""')}","${t.account}","${t.toAccount || ''}","${t.category}","${t.type}",${t.type === 'uscita' ? '-' : ''}${t.amount}`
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
      let date, desc, account, toAccount = '', category, typeRaw, amountRaw;
      if (cols.length >= 7) {
        [date, desc, account, toAccount, category, typeRaw, amountRaw] = cols;
      } else {
        [date, desc, account, category, typeRaw, amountRaw] = cols;
      }

      if (account === 'Contanti') account = 'Portafoglio';
      if (toAccount === 'Contanti') toAccount = 'Portafoglio';

      const amount = Math.abs(parseFloat(amountRaw.replace(',', '.')));
      if (!date || !desc || isNaN(amount)) return;

      const tLow = typeRaw.toLowerCase();
      let type = 'uscita';
      if (tLow.includes('trasferimento') || tLow.includes('giroconto')) type = 'trasferimento';
      else if (tLow.includes('entrata') || (parseFloat(amountRaw.replace(',', '.')) > 0 && !tLow.includes('uscita'))) type = 'entrata';

      const tx = {
        id: crypto.randomUUID(),
        date,
        desc,
        account: account || 'Revolut',
        toAccount: type === 'trasferimento' ? (toAccount || '') : '',
        category: type === 'trasferimento' ? 'Giroconto' : (category || 'Altro'),
        type,
        amount
      };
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
syncTypeUI();
render();

// Registrazione Service Worker per uso offline
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}