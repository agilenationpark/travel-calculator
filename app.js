// Travel Expense Calculator State
let state = {
  title: '우리 가족 여행',
  members: [],
  expenses: []
};

// Initial Sample Data (Only loaded when localStorage and URL are completely empty)
const sampleData = {
  title: '제주도 가족 여행 정산',
  members: ['엄마', '아빠', '삼촌', '고모'],
  expenses: [
    { id: 1, date: '2026-06-05', description: '첫날 흑돼지 저녁', amount: 150000, payer: '엄마', targets: ['엄마', '아빠', '삼촌', '고모'] },
    { id: 2, date: '2026-06-06', description: '렌트카 충전비', amount: 48000, payer: '삼촌', targets: ['엄마', '아빠', '삼촌', '고모'] },
    { id: 3, date: '2026-06-06', description: '삼촌이랑 고모 커피', amount: 18000, payer: '고모', targets: ['삼촌', '고모'] }
  ]
};

// --- DOM ELEMENTS ---
const tripTitleInput = document.getElementById('tripTitle');
const memberForm = document.getElementById('memberForm');
const memberNameInput = document.getElementById('memberName');
const memberList = document.getElementById('memberList');
const memberCountBadge = document.getElementById('memberCount');

const expenseForm = document.getElementById('expenseForm');
const expDateInput = document.getElementById('expDate');
const expDescInput = document.getElementById('expDescription');
const expAmountInput = document.getElementById('expAmount');
const expPayerSelect = document.getElementById('expPayer');
const splitTargetsContainer = document.getElementById('splitTargets');

const expenseTableBody = document.getElementById('expenseTableBody');
const emptyState = document.getElementById('emptyState');
const btnClearExpenses = document.getElementById('btnClearExpenses');

const statTotalSpent = document.getElementById('statTotalSpent');
const statExpenseCount = document.getElementById('statExpenseCount');
const balanceSummaryList = document.getElementById('balanceSummaryList');
const debtList = document.getElementById('debtList');

const btnShare = document.getElementById('btnShare');
const btnCopyResult = document.getElementById('btnCopyResult');
const btnExportCSV = document.getElementById('btnExportCSV');

const shareModal = document.getElementById('shareModal');
const shareUrlInput = document.getElementById('shareUrlInput');
const btnCopyUrl = document.getElementById('btnCopyUrl');
const closeModal = document.getElementById('closeModal');
const toastContainer = document.getElementById('toastContainer');

// --- APP INITIALIZATION ---
function init() {
  // Set default date to today
  const today = new Date().toISOString().split('T')[0];
  expDateInput.value = today;

  // 1. Try reading data from URL query params
  const urlParams = new URLSearchParams(window.location.search);
  const sharedData = urlParams.get('data');

  if (sharedData) {
    const decompressed = decompressState(sharedData);
    if (decompressed) {
      state = decompressed;
      showToast('공유된 지출 내역을 성공적으로 불러왔습니다!');
      // Clear URL query to prevent bookmarking outdated query strings
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } else {
    // 2. Try loading from localStorage
    const saved = localStorage.getItem('travel_calculator_state');
    if (saved) {
      try {
        state = JSON.parse(saved);
      } catch (e) {
        console.error('Error parsing local storage', e);
      }
    }
  }

  // 3. Fallback to sample data if state is empty
  if (state.members.length === 0 && state.expenses.length === 0) {
    state = JSON.parse(JSON.stringify(sampleData));
    showToast('샘플 데이터를 로드했습니다. 자유롭게 수정해 보세요!');
  }

  // Initial render
  tripTitleInput.value = state.title;
  renderMembers();
  renderExpenses();
  calculateSettlement();

  // Setup Event Listeners
  setupEventListeners();
}

// --- STATE MANAGEMENT ---
function saveToLocalStorage() {
  localStorage.setItem('travel_calculator_state', JSON.stringify(state));
}

// Compress State to Base64 String
function compressState(obj) {
  try {
    const json = JSON.stringify(obj);
    return btoa(encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (match, p1) => String.fromCharCode('0x' + p1)));
  } catch (e) {
    console.error('Compression failed:', e);
    return null;
  }
}

// Decompress State from Base64 String
function decompressState(str) {
  try {
    const decoded = atob(str).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2).join(''));
    const json = decodeURIComponent(decoded);
    return JSON.parse(json);
  } catch (e) {
    console.error('Decompression failed:', e);
    return null;
  }
}

// --- EVENT LISTENERS ---
function setupEventListeners() {
  // Trip Title change
  tripTitleInput.addEventListener('input', (e) => {
    state.title = e.target.value;
    saveToLocalStorage();
  });

  // Member Form Submit
  memberForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const newName = memberNameInput.value.trim();
    if (!newName) return;

    if (state.members.includes(newName)) {
      showToast('이미 존재하는 멤버 이름입니다.', 'danger');
      return;
    }

    state.members.push(newName);
    memberNameInput.value = '';
    
    saveToLocalStorage();
    renderMembers();
    renderExpenses(); // Re-render payment option select options
    calculateSettlement();
    showToast(`"${newName}" 멤버가 추가되었습니다.`);
  });

  // Expense Form Submit
  expenseForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const date = expDateInput.value;
    const description = expDescInput.value.trim();
    const amount = parseInt(expAmountInput.value, 10);
    const payer = expPayerSelect.value;
    
    if (state.members.length === 0) {
      showToast('지출을 입력하려면 먼저 멤버를 등록해야 합니다.', 'danger');
      return;
    }

    if (!payer) {
      showToast('결제자를 선택해 주세요.', 'danger');
      return;
    }

    // Get selected split targets
    const selectedTargets = [];
    const checkboxes = splitTargetsContainer.querySelectorAll('input[type="checkbox"]:checked');
    checkboxes.forEach(cb => selectedTargets.push(cb.value));

    if (selectedTargets.length === 0) {
      showToast('분할 대상은 최소 1명 이상 선택되어야 합니다.', 'danger');
      return;
    }

    const newExpense = {
      id: Date.now(),
      date,
      description,
      amount,
      payer,
      targets: selectedTargets
    };

    state.expenses.push(newExpense);
    
    // Reset inputs but keep date and payer for quick multi-entry
    expDescInput.value = '';
    expAmountInput.value = '';

    saveToLocalStorage();
    renderExpenses();
    calculateSettlement();
    showToast('새로운 지출 내역이 추가되었습니다.');
  });

  // Clear Expenses Action
  btnClearExpenses.addEventListener('click', () => {
    if (confirm('모든 지출 내역을 삭제하시겠습니까? 멤버 정보는 유지됩니다.')) {
      state.expenses = [];
      saveToLocalStorage();
      renderExpenses();
      calculateSettlement();
      showToast('모든 지출 내역이 삭제되었습니다.');
    }
  });

  // Copy result text
  btnCopyResult.addEventListener('click', () => {
    const text = generateSettlementResultText();
    copyTextToClipboard(text, '정산 결과 텍스트가 클립보드에 복사되었습니다.');
  });

  // Export to CSV
  btnExportCSV.addEventListener('click', () => {
    exportToCSV();
  });

  // Share Modal Actions
  btnShare.addEventListener('click', () => {
    const code = compressState(state);
    if (!code) {
      showToast('공유 링크 생성에 실패했습니다.', 'danger');
      return;
    }
    const shareUrl = `${window.location.origin}${window.location.pathname}?data=${code}`;
    shareUrlInput.value = shareUrl;
    shareModal.classList.add('active');
  });

  closeModal.addEventListener('click', () => {
    shareModal.classList.remove('active');
  });

  btnCopyUrl.addEventListener('click', () => {
    shareUrlInput.select();
    copyTextToClipboard(shareUrlInput.value, '공유 링크가 클립보드에 복사되었습니다.');
    shareModal.classList.remove('active');
  });

  // Close modal when clicking outside
  window.addEventListener('click', (e) => {
    if (e.target === shareModal) {
      shareModal.classList.remove('active');
    }
  });
}

// --- RENDER FUNCTIONS ---

// Render Member lists and checkboxes
function renderMembers() {
  memberList.innerHTML = '';
  expPayerSelect.innerHTML = '<option value="" disabled selected>멤버를 선택하세요</option>';
  splitTargetsContainer.innerHTML = '';

  memberCountBadge.textContent = `${state.members.length}명`;

  state.members.forEach(member => {
    // 1. Sidebar member list
    const div = document.createElement('div');
    div.className = 'member-item';
    div.innerHTML = `
      <div class="member-name-container">
        <span>👤</span>
        <strong>${member}</strong>
      </div>
      <button class="btn-delete-member" data-name="${member}" title="멤버 삭제">
        <svg style="width:18px;height:18px" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
      </button>
    `;

    div.querySelector('.btn-delete-member').addEventListener('click', () => {
      removeMember(member);
    });
    memberList.appendChild(div);

    // 2. Add payer option dropdown
    const option = document.createElement('option');
    option.value = member;
    option.textContent = member;
    expPayerSelect.appendChild(option);

    // 3. Add split target checkboxes
    const label = document.createElement('label');
    label.className = 'split-checkbox-label';
    label.innerHTML = `
      <input type="checkbox" value="${member}" checked>
      <span>${member}</span>
    `;
    // Update label highlight on state change
    label.querySelector('input').addEventListener('change', () => {
      calculateSettlement();
    });
    splitTargetsContainer.appendChild(label);
  });
}

// Remove member and update related data
function removeMember(name) {
  if (confirm(`"${name}" 멤버를 정말 삭제하시겠습니까? 관련된 결제 및 분할 대상 정보에서 제외됩니다.`)) {
    // Remove from member array
    state.members = state.members.filter(m => m !== name);

    // Filter or adjust expenses
    state.expenses = state.expenses.filter(exp => {
      // If the payer is deleted, the expense is removed
      if (exp.payer === name) {
        return false;
      }
      // Remove deleted member from target list
      exp.targets = exp.targets.filter(t => t !== name);
      // Keep expense only if there are targets left
      return exp.targets.length > 0;
    });

    saveToLocalStorage();
    renderMembers();
    renderExpenses();
    calculateSettlement();
    showToast(`"${name}" 멤버를 삭제하고 내역을 재계산했습니다.`);
  }
}

// Render Spreadsheet Table
function renderExpenses() {
  expenseTableBody.innerHTML = '';
  
  if (state.expenses.length === 0) {
    emptyState.style.display = 'flex';
    return;
  } else {
    emptyState.style.display = 'none';
  }

  // Sort expenses by date descending
  const sortedExpenses = [...state.expenses].sort((a, b) => new Date(b.date) - new Date(a.date));

  sortedExpenses.forEach(exp => {
    const tr = document.createElement('tr');
    
    // Create targets summary label
    let targetsLabel = '';
    if (exp.targets.length === state.members.length) {
      targetsLabel = '전체';
    } else {
      targetsLabel = exp.targets.join(', ');
    }

    tr.innerHTML = `
      <td>${exp.date}</td>
      <td><strong>${escapeHtml(exp.description)}</strong></td>
      <td><span style="font-family:'Outfit'">${exp.amount.toLocaleString()}</span>원</td>
      <td><span class="badge" style="background-color: var(--secondary-color)">${exp.payer}</span></td>
      <td style="font-size:0.8rem; color:var(--text-muted); text-overflow:ellipsis; overflow:hidden; white-space:nowrap;" title="${exp.targets.join(', ')}">${targetsLabel}</td>
      <td>
        <button class="btn-delete-member" data-id="${exp.id}">
          <svg style="width:16px;height:16px" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path></svg>
        </button>
      </td>
    `;

    tr.querySelector('.btn-delete-member').addEventListener('click', () => {
      deleteExpense(exp.id);
    });

    expenseTableBody.appendChild(tr);
  });
}

function deleteExpense(id) {
  state.expenses = state.expenses.filter(exp => exp.id !== id);
  saveToLocalStorage();
  renderExpenses();
  calculateSettlement();
  showToast('지출 내역이 삭제되었습니다.');
}

// --- SETTLEMENT ALGORITHM & RENDERING ---
let globalCalculatedDebts = [];
let globalBalances = {};
let globalTotalSpent = 0;

function calculateSettlement() {
  const balances = {};
  const totalPaid = {};
  const totalShouldPay = {};

  // Initialize
  state.members.forEach(member => {
    balances[member] = 0;
    totalPaid[member] = 0;
    totalShouldPay[member] = 0;
  });

  let totalSpent = 0;

  // Process all expenses
  state.expenses.forEach(exp => {
    const amount = exp.amount;
    const payer = exp.payer;
    const targets = exp.targets;

    totalSpent += amount;

    if (balances[payer] !== undefined) {
      balances[payer] += amount;
      totalPaid[payer] += amount;
    }

    if (targets && targets.length > 0) {
      const splitAmount = amount / targets.length;
      targets.forEach(target => {
        if (balances[target] !== undefined) {
          balances[target] -= splitAmount;
          totalShouldPay[target] += splitAmount;
        }
      });
    }
  });

  globalTotalSpent = totalSpent;
  globalBalances = balances;

  // Update overall stats
  statTotalSpent.textContent = `${totalSpent.toLocaleString()}원`;
  statExpenseCount.textContent = `${state.expenses.length}건`;

  // Render individual balances
  balanceSummaryList.innerHTML = '';
  if (state.members.length === 0) {
    balanceSummaryList.innerHTML = '<p class="section-desc">멤버를 추가하면 정산 상태가 노출됩니다.</p>';
  } else {
    state.members.forEach(member => {
      const net = Math.round(balances[member] || 0);
      const paid = Math.round(totalPaid[member] || 0);
      const owed = Math.round(totalShouldPay[member] || 0);

      let balanceClass = 'balance-zero';
      let balanceSign = '';
      if (net > 0) {
        balanceClass = 'balance-plus';
        balanceSign = '+';
      } else if (net < 0) {
        balanceClass = 'balance-minus';
      }

      const item = document.createElement('div');
      item.className = 'balance-item';
      item.innerHTML = `
        <div class="balance-header">
          <span>${member}</span>
          <span class="${balanceClass}">${balanceSign}${net.toLocaleString()}원</span>
        </div>
        <div class="balance-details">
          <span>지출: ${paid.toLocaleString()}원</span>
          <span>부담: ${owed.toLocaleString()}원</span>
        </div>
      `;
      balanceSummaryList.appendChild(item);
    });
  }

  // Calculate Debt Simplification Algorithm
  const creditors = [];
  const debtors = [];

  for (const member in balances) {
    const val = Math.round(balances[member]);
    if (val > 1) { // Floating point margins
      creditors.push({ name: member, amount: val });
    } else if (val < -1) {
      debtors.push({ name: member, amount: -val }); // Keep amount positive for comparison
    }
  }

  // Greedily match debtors & creditors
  const transactions = [];

  // Sort: Largest debtor first, largest creditor first
  let dIdx = 0;
  let cIdx = 0;

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];

    const transferAmount = Math.min(debtor.amount, creditor.amount);

    transactions.push({
      from: debtor.name,
      to: creditor.name,
      amount: Math.round(transferAmount)
    });

    debtor.amount -= transferAmount;
    creditor.amount -= transferAmount;

    if (debtor.amount <= 1) dIdx++;
    if (creditor.amount <= 1) cIdx++;
  }

  globalCalculatedDebts = transactions;

  // Render transactions
  debtList.innerHTML = '';
  if (transactions.length === 0) {
    debtList.innerHTML = `
      <div class="empty-state" style="padding:1.5rem">
        <p style="font-size:0.8rem">정산할 송금 내역이 없습니다.<br>모든 비용 정산이 완료된 상태입니다.</p>
      </div>
    `;
  } else {
    transactions.forEach(tx => {
      const div = document.createElement('div');
      div.className = 'debt-item';
      div.innerHTML = `
        <div class="debt-flow">
          <span>${tx.from}</span>
          <span class="debt-arrow">➔</span>
          <span>${tx.to}</span>
        </div>
        <div class="debt-amount">${tx.amount.toLocaleString()}원</div>
      `;
      debtList.appendChild(div);
    });
  }
}

// Generate Settle Result shareable text content
function generateSettlementResultText() {
  let text = `✈️ [${state.title}] 정산 결과\n\n`;
  text += `💰 총 지출 금액: ${globalTotalSpent.toLocaleString()}원\n`;
  text += `📊 총 지출 건수: ${state.expenses.length}건\n\n`;
  
  text += `📝 [개별 지출 현황]\n`;
  state.members.forEach(member => {
    const bal = Math.round(globalBalances[member] || 0);
    const sign = bal > 0 ? '+' : '';
    text += `- ${member}: ${sign}${bal.toLocaleString()}원\n`;
  });
  
  text += `\n💡 [추천 송금 방식]\n`;
  if (globalCalculatedDebts.length === 0) {
    text += `- 정산 완료 (보낼 내역 없음)\n`;
  } else {
    globalCalculatedDebts.forEach(tx => {
      text += `- ${tx.from} ➔ ${tx.to} : ${tx.amount.toLocaleString()}원\n`;
    });
  }
  text += `\n스프레드시트에서 자세히 확인하기:\n${window.location.origin}${window.location.pathname}`;
  return text;
}

// --- UTILITY FUNCTIONS ---

// Copy text to clipboard and trigger custom Toast
function copyTextToClipboard(text, successMsg) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(successMsg);
  }).catch(err => {
    console.error('Failed to copy text: ', err);
    showToast('클립보드 복사에 실패했습니다.', 'danger');
  });
}

// Show Custom Toast Alert
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'danger' ? 'btn-glow' : ''}`;
  if (type === 'danger') {
    toast.style.backgroundColor = 'var(--danger-color)';
    toast.style.color = '#fff';
  }
  toast.textContent = message;
  toastContainer.appendChild(toast);

  // Auto remove
  setTimeout(() => {
    toast.style.animation = 'slideInUp 0.3s ease-out reverse forwards';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 2500);
}

// Excel CSV Export
function exportToCSV() {
  if (state.expenses.length === 0) {
    showToast('내보낼 지출 내역이 없습니다.', 'danger');
    return;
  }

  // BOM for Excel Korean rendering
  let csvContent = '\uFEFF';
  csvContent += '날짜,상품명/항목,금액,결제자,분할대상\n';

  state.expenses.forEach(exp => {
    const targets = exp.targets.join('; ');
    csvContent += `"${exp.date}","${exp.description.replace(/"/g, '""')}",${exp.amount},"${exp.payer}","${targets}"\n`;
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${state.title}_정산내역.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('Excel CSV 파일이 내보내졌습니다.');
}

function escapeHtml(string) {
  return String(string).replace(/[&<>"']/g, function (s) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[s];
  });
}

// Initialize on window load
window.addEventListener('DOMContentLoaded', init);
