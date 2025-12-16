// // dashboard page JS
(function () {
  const API_AUTH_URL = '/v1/api/auth';
  const API_USERS_URL = '/v1/api/users';
  const API_CARDS_URL = '/v1/api/cards';
  const API_TXN_URL = '/v1/api/transactions';

  function showAlert(elementId, message, type) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.textContent = message;
    el.className = `alert alert-${type} show`;
    setTimeout(() => el.classList.remove('show'), 5000);
  }

  function showLoading(elementId, show = true) {
    const el = document.getElementById(elementId);
    if (!el) return;
    el.classList.toggle('show', !!show);
  }

  function getAuthToken() { return localStorage.getItem('accessToken'); }
  function clearAuthToken() { localStorage.removeItem('accessToken'); localStorage.removeItem('refreshToken'); }

  function guard() {
    const token = getAuthToken();
    if (!token) {
      window.location.href = 'index.html';
      return false;
    }
    return true;
  }

  async function loadDashboard() {
    if (!guard()) return;
    showLoading('dashboardLoading', true);
    const token = getAuthToken();
    try {
      const resp = await fetch(`${API_USERS_URL}/me`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const ct = resp.headers.get('content-type');
      const data = ct && ct.includes('application/json') ? await resp.json() : { message: await resp.text() };
      if (resp.ok) {
        const user = data.data.user;
        document.getElementById('userName').textContent = user.name || 'User';
        document.getElementById('userEmail').textContent = user.email;
        document.getElementById('userId').textContent = user.id;
        document.getElementById('accountStatus').textContent = user.accountStatus || user.account_status || 'active';
        document.getElementById('kycStatus').textContent = user.kyc_status || 'N/A';
        document.getElementById('phoneDisplay').textContent = user.phone_number || 'N/A';
        const createdDate = new Date(user.createdAt || user.created_at);
        document.getElementById('memberSince').textContent = createdDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        
        // Update KYC badge and button visibility
        const kycBadge = document.getElementById('kycBadge');
        const verifyKycBtn = document.getElementById('verifyKycBtn');
        if (user.kyc_status === 'verified') {
          if (kycBadge) {
            kycBadge.textContent = '✓ Verified';
            kycBadge.className = 'status-badge status-active';
          }
          if (verifyKycBtn) verifyKycBtn.style.display = 'none';
        } else {
          if (kycBadge) {
            kycBadge.textContent = 'KYC In Progress';
            kycBadge.className = 'status-badge status-pending';
          }
          if (verifyKycBtn) verifyKycBtn.style.display = 'block';
        }
      } else {
        showAlert('dashboardAlert', data.message || 'Session expired. Please login again.', 'error');
        setTimeout(() => logout(true), 1000);
      }
    } catch (err) {
      console.error('Dashboard error:', err);
      showAlert('dashboardAlert', err.message || 'Failed to load dashboard data.', 'error');
    } finally {
      showLoading('dashboardLoading', false);
    }
  }

  // Transactions: fetch and render
  async function loadTransactions() {
    if (!guard()) return;
    showLoading('transactionsLoading', true);
    const token = getAuthToken();
    try {
      const resp = await fetch(API_TXN_URL, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const ct = resp.headers.get('content-type');
      const data = ct && ct.includes('application/json') ? await resp.json() : { message: await resp.text() };
      if (resp.ok) {
        const transactions = (data.data && data.data.transactions) || [];
        renderTransactions(transactions);
      } else {
        showAlert('transactionsAlert', data.message || 'Failed to load transactions', 'error');
      }
    } catch (err) {
      console.error('Transactions error:', err);
      showAlert('transactionsAlert', err.message || 'Failed to load transactions', 'error');
    } finally {
      showLoading('transactionsLoading', false);
    }
  }

  function renderTransactions(transactions) {
    const tbody = document.getElementById('transactionsBody');
    const table = document.getElementById('transactionsTable');
    const noData = document.getElementById('transactionsNoData');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!transactions || transactions.length === 0) {
      if (table) table.style.display = 'none';
      if (noData) noData.style.display = 'block';
      return;
    }
    if (table) table.style.display = 'table';
    if (noData) noData.style.display = 'none';

    transactions.forEach(t => {
      const tr = document.createElement('tr');
      const date = new Date(t.timestamp || t.created_at || t.createdAt || Date.now());
      tr.innerHTML = `
        <td style="padding:10px; vertical-align:top;">${date.toLocaleString()}</td>
        <td style="padding:10px; vertical-align:top;">${t.merchant_name || '-'}</td>
        <td style="padding:10px; text-align:right; padding-right:12px; vertical-align:top;">${t.amount != null ? Number(t.amount).toFixed(2) : '-'}</td>
        <td style="padding:10px; vertical-align:top;">${t.transaction_type || '-'}</td>
        <td style="padding:10px; vertical-align:top;">${t.status || '-'}</td>
        <td style="padding:10px; vertical-align:top;">${t.description || ''}</td>
        <td style="padding:10px; vertical-align:top;">
          ${t.status !== 'completed' ? `<button class="btn txn-complete" data-id="${t.id}" style="background:#007bff;color:#fff;margin-right:6px;">Complete</button>` : ''}
          <button class="btn txn-delete" data-id="${t.id}" style="background:#dc3545;color:#fff;">Delete</button>
        </td>
      `;
      tbody.appendChild(tr);
    });

    // Actions: event delegation
    tbody.removeEventListener('click', handleTxnClick);
    tbody.addEventListener('click', handleTxnClick);
  }

  function handleTxnClick(e) {
    const target = e.target;
    if (target.matches('.txn-delete')) {
      const id = target.dataset.id;
      if (confirm('Delete this transaction?')) deleteTransaction(id);
    }
    if (target.matches('.txn-complete')) {
      const id = target.dataset.id;
      if (confirm('Mark transaction as completed?')) updateTransaction(id, { status: 'completed' });
    }
  }

  async function createTransaction(formData) {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const resp = await fetch(API_TXN_URL, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await resp.json();
      if (resp.ok) {
        showAlert('transactionsAlert', 'Transaction created', 'success');
        await loadTransactions();
      } else {
        showAlert('transactionsAlert', data.message || 'Failed to create transaction', 'error');
      }
    } catch (err) {
      console.error('Create txn error', err);
      showAlert('transactionsAlert', err.message || 'Failed to create transaction', 'error');
    }
  }

  async function deleteTransaction(id) {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const resp = await fetch(`${API_TXN_URL}/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const data = await resp.json();
      if (resp.ok) {
        showAlert('transactionsAlert', 'Transaction deleted', 'success');
        await loadTransactions();
      } else {
        showAlert('transactionsAlert', data.message || 'Failed to delete transaction', 'error');
      }
    } catch (err) {
      console.error('Delete txn error', err);
      showAlert('transactionsAlert', err.message || 'Failed to delete transaction', 'error');
    }
  }

  async function updateTransaction(id, updates) {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const resp = await fetch(`${API_TXN_URL}/${id}`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await resp.json();
      if (resp.ok) {
        showAlert('transactionsAlert', 'Transaction updated', 'success');
        await loadTransactions();
      } else {
        showAlert('transactionsAlert', data.message || 'Failed to update transaction', 'error');
      }
    } catch (err) {
      console.error('Update txn error', err);
      showAlert('transactionsAlert', err.message || 'Failed to update transaction', 'error');
    }
  }

  // Cards: load, render, create, delete, freeze/unfreeze
  async function loadCards() {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const resp = await fetch(API_CARDS_URL, { method: 'GET', headers: { 'Authorization': `Bearer ${token}` } });
      const data = await resp.json();
      if (resp.ok) {
        const cards = data.data && data.data.cards ? data.data.cards : [];
        renderCards(cards);
      } else {
        showAlert('cardsAlert', data.message || 'Failed to load cards', 'error');
      }
    } catch (err) {
      console.error('Load cards error', err);
      showAlert('cardsAlert', err.message || 'Failed to load cards', 'error');
    }
  }

  function renderCards(cards) {
    const tbody = document.getElementById('cardsBody');
    const noData = document.getElementById('cardsNoData');
    const txnSelect = document.getElementById('txnCardSelect');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (!cards || cards.length === 0) {
      if (txnSelect) {
        txnSelect.innerHTML = '<option value=\"\">Select card</option>';
      }
      if (noData) noData.style.display = 'block';
      return;
    }
    if (noData) noData.style.display = 'none';

    // populate txn card select
    if (txnSelect) {
      txnSelect.innerHTML = '<option value=\"\">Select card</option>' + cards.map(c => `<option value=\"${c.id}\">${c.card_nickname || c.last_four || c.id}</option>`).join('');
    }

    cards.forEach(c => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="padding:10px;">${c.card_nickname || ('****' + (c.last_four || '').slice(-4))}</td>
        <td style="padding:10px;">${c.card_brand || ''}</td>
        <td style="padding:10px;">${c.current_balance != null ? Number(c.current_balance).toFixed(2) : '0.00'}</td>
        <td style="padding:10px;">${c.card_status}</td>
        <td style="padding:10px;">
          <button class="btn card-delete" data-id="${c.id}" style="background:#dc3545;color:#fff;margin-right:6px;">Delete</button>
          ${c.card_status !== 'frozen' ? `<button class="btn card-freeze" data-id="${c.id}" style="background:#ffc107;color:#000;margin-right:6px;">Freeze</button>` : `<button class="btn card-unfreeze" data-id="${c.id}" style="background:#28a745;color:#fff;margin-right:6px;">Unfreeze</button>`}
        </td>
      `;
      tbody.appendChild(tr);
    });

    // attach event delegation
    tbody.removeEventListener('click', handleCardClick);
    tbody.addEventListener('click', handleCardClick);
  }

  function handleCardClick(e) {
    const target = e.target;
    if (target.matches('.card-delete')) {
      const id = target.dataset.id;
      if (confirm('Delete this card?')) deleteCard(id);
    }
    if (target.matches('.card-freeze')) {
      const id = target.dataset.id;
      if (confirm('Freeze this card?')) toggleFreeze(id, true);
    }
    if (target.matches('.card-unfreeze')) {
      const id = target.dataset.id;
      if (confirm('Unfreeze this card?')) toggleFreeze(id, false);
    }
  }

  async function createCard(payload) {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const resp = await fetch(API_CARDS_URL, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (resp.ok) {
        showAlert('cardsAlert', 'Card created', 'success');
        await loadCards();
        await loadTransactions();
      } else {
        showAlert('cardsAlert', data.message || 'Failed to create card', 'error');
      }
    } catch (err) {
      console.error('Create card error', err);
      showAlert('cardsAlert', err.message || 'Failed to create card', 'error');
    }
  }

  async function deleteCard(id) {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const resp = await fetch(`${API_CARDS_URL}/${id}`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } });
      const data = await resp.json();
      if (resp.ok) {
        showAlert('cardsAlert', 'Card deleted', 'success');
        await loadCards();
      } else {
        showAlert('cardsAlert', data.message || 'Failed to delete card', 'error');
      }
    } catch (err) {
      console.error('Delete card error', err);
      showAlert('cardsAlert', err.message || 'Failed to delete card', 'error');
    }
  }

  async function toggleFreeze(id, freeze = true) {
    if (!guard()) return;
    const token = getAuthToken();
    try {
      const url = `${API_CARDS_URL}/${id}/${freeze ? 'freeze' : 'unfreeze'}`;
      const resp = await fetch(url, { method: 'POST', headers: { 'Authorization': `Bearer ${token}` } });
      const data = await resp.json();
      if (resp.ok) {
        showAlert('cardsAlert', freeze ? 'Card frozen' : 'Card unfrozen', 'success');
        await loadCards();
      } else {
        showAlert('cardsAlert', data.message || 'Failed to update card', 'error');
      }
    } catch (err) {
      console.error('Toggle freeze error', err);
      showAlert('cardsAlert', err.message || 'Failed to update card', 'error');
    }
  }

  async function logout(skipServer = false) {
    const token = getAuthToken();
    try {
      if (!skipServer && token) {
        await fetch(`${API_AUTH_URL}/logout`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        });
      }
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      clearAuthToken();
      window.location.href = 'index.html';
    }
  }

  window.addEventListener('DOMContentLoaded', async () => {
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', () => logout(false));
    
    // Store current user ID for KYC verification
    const token = getAuthToken();
    let currentUserId = null;
    if (guard()) {
      try {
        const resp = await fetch(`${API_USERS_URL}/me`, { 
          method: 'GET', 
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' } 
        });
        if (resp.ok) {
          const data = await resp.json();
          currentUserId = data.data.user.id;
        }
      } catch (e) { console.error('Error getting user ID:', e); }
    }
    
    await loadDashboard();
    await loadTransactions();
    await loadCards();

    // KYC verification handler
    const verifyKycBtn = document.getElementById('verifyKycBtn');
    if (verifyKycBtn && currentUserId) {
      verifyKycBtn.addEventListener('click', async () => {
        if (confirm('Verify KYC for your account?')) {
          try {
            const resp = await fetch(`${API_USERS_URL}/${currentUserId}/verify-kyc`, {
              method: 'PATCH',
              headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
            });
            const data = await resp.json();
            if (resp.ok) {
              showAlert('dashboardAlert', 'KYC verified successfully!', 'success');
              await loadDashboard();
            } else {
              showAlert('dashboardAlert', data.message || 'Failed to verify KYC', 'error');
            }
          } catch (err) {
            console.error('KYC verification error:', err);
            showAlert('dashboardAlert', err.message || 'Failed to verify KYC', 'error');
          }
        }
      });
    }

    // Create transaction form handler
    const createTxnForm = document.getElementById('createTransactionForm');
    if (createTxnForm) {
      createTxnForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const cardId = document.getElementById('txnCardSelect').value;
        const merchantName = document.getElementById('txnMerchant').value;
        const amount = parseFloat(document.getElementById('txnAmount').value);
        const description = document.getElementById('txnDescription').value;
        if (!cardId || !merchantName || !amount) {
          showAlert('transactionsAlert', 'Please fill required fields', 'error');
          return;
        }
        createTransaction({ cardId, merchantName, amount, description });
        createTxnForm.reset();
      });
    }

    // Card create/show handler
    const showCreateCardBtn = document.getElementById('showCreateCardBtn');
    const createCardBox = document.getElementById('createCardBox');
    if (showCreateCardBtn && createCardBox) {
      showCreateCardBtn.addEventListener('click', () => {
        createCardBox.style.display = createCardBox.style.display === 'none' ? 'block' : 'none';
      });
    }

    const createCardForm = document.getElementById('createCardForm');
    if (createCardForm) {
      createCardForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const payload = {
          cardNickname: document.getElementById('cardNickname').value || null,
          cardBrand: document.getElementById('cardBrand').value,
          expiryMonth: parseInt(document.getElementById('expiryMonth').value) || 12,
          expiryYear: parseInt(document.getElementById('expiryYear').value) || new Date().getFullYear() + 3,
          currency: document.getElementById('cardCurrency').value || 'USD'
        };
        createCard(payload);
        createCardForm.reset();
        createCardBox.style.display = 'none';
      });
    }
  });
})();