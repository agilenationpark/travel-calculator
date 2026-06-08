// Import Yjs and WebSocket Provider from CDN
import * as Y from 'https://esm.sh/yjs@13';
import { WebsocketProvider } from 'https://esm.sh/y-websocket@1.5';

// --- ROOM CONFIGURATION (Serverless Sync Room) ---
const urlParams = new URLSearchParams(window.location.search);
let room = urlParams.get('room');

if (!room) {
  // Try loading from LocalStorage, otherwise generate a random one
  room = localStorage.getItem('travel_calculator_room');
  if (!room || room === 'undefined') {
    room = 'camping-' + Math.random().toString(36).substring(2, 8);
  }
  localStorage.setItem('travel_calculator_room', room);
  
  // Rewrite URL with room query parameter
  const newUrl = `${window.location.origin}${window.location.pathname}?room=${room}`;
  window.history.replaceState({}, document.title, newUrl);
} else {
  localStorage.setItem('travel_calculator_room', room);
}

// --- YJS SHARED STATE INITIALIZATION ---
const ydoc = new Y.Doc();
// Connecting to a public free websocket broker
const provider = new WebsocketProvider('wss://demos.yjs.dev', `travel-calc-collab-${room}`, ydoc);

const yexpenses = ydoc.getArray('expenses');
const ymembers = ydoc.getArray('members');
const ymeta = ydoc.getMap('meta');

// Fallback Initial State (If room is brand new)
const initialMembers = ['윤선', '슬기', '윤아', '선미', '혜진'];

// Local Cache Backup (In case public WebSocket room is cleared)
const getLocalBackup = () => {
  const saved = localStorage.getItem(`travel_backup_${room}`);
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch(e) {
      console.error(e);
    }
  }
  return null;
};

const saveLocalBackup = (members, expenses, title, lastPayer, lastDate) => {
  localStorage.setItem(`travel_backup_${room}`, JSON.stringify({
    members, expenses, title, lastPayer, lastDate
  }));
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

const btnCopyResult = document.getElementById('btnCopyResult');
const btnExportCSV = document.getElementById('btnExportCSV');
const toastContainer = document.getElementById('toastContainer');

// Filter Elements
const filterMemberSelect = document.getElementById('filterMember');
const filterDateInput = document.getElementById('filterDate');
const btnResetFilter = document.getElementById('btnResetFilter');

// Filter values state
let filterMemberValue = '';
let filterDateValue = '';

// --- HELPER TO GET CURRENT STATE ---
function getAppState() {
  return {
    title: ymeta.get('title') || '제천 캠핑 정산',
    members: ymembers.toArray(),
    expenses: yexpenses.toArray(),
    lastPayer: ymeta.get('lastPayer') || '',
    lastDate: ymeta.get('lastDate') || ''
  };
}

// --- APP INITIALIZATION ---
provider.on('sync', (isSynced) => {
  if (isSynced) {
    // If room is empty, check if we have local backup or default members
    if (ymembers.length === 0) {
      const backup = getLocalBackup();
      if (backup && backup.members && backup.members.length > 0) {
        // Restore from LocalStorage backup
        ymembers.push(backup.members);
        if (backup.expenses && backup.expenses.length > 0) {
          yexpenses.push(backup.expenses);
        }
        ymeta.set('title', backup.title || '제천 캠핑 정산');
        ymeta.set('lastPayer', backup.lastPayer || '');
        ymeta.set('lastDate', backup.lastDate || '');
        showToast('로컬 백업 데이터를 기반으로 실시간 룸을 동기화했습니다!');
      } else {
        // Load default members
        ymembers.push(initialMembers);
        ymeta.set('title', '제천 캠핑 정산');
        
        // Add sample expenses for fresh rooms
        yexpenses.push([
          { id: 1, date: '2026-06-05', description: '첫날 장보기', amount: 150000, payer: '윤선', targets: ['윤선', '슬기', '윤아', '선미', '혜진'] },
          { id: 2, date: '2026-06-06', description: '캠핑장 추가비', amount: 50000, payer: '슬기', targets: ['윤선', '슬기', '윤아', '선미', '혜진'] },
          { id: 3, date: '2026-06-06', description: '카페 커피', amount: 30000, payer: '윤아', targets: ['윤선', '슬기', '윤아', '선미', '혜진'] }
        ]);
        ymeta.set('lastPayer', '윤아');
        ymeta.set('lastDate', '2026-06-06');
        showToast('실시간 공동 정산 룸이 시작되었습니다. 링크를 공유해보세요!');
      }
    } else {
      showToast('실시간 공동 작업 세션에 연결되었습니다!');
    }

    // Set Default input Date
    const today = new Date().toISOString().split('T')[0];
    const state = getAppState();
    expDateInput.value = state.lastDate || today;

    // Initial Render
    tripTitleInput.value = state.title;
    renderMembers();
    updateFilterDropdown();
    renderExpenses();
    calculateSettlement();
  }
});

// Setup Observers for real-time collaboration updates
ymembers.observe(() => {
  renderMembers();
  updateFilterDropdown();
  renderExpenses();
  calculateSettlement();
  backupStateLocally();
});

yexpenses.observe(() => {
  renderExpenses();
  calculateSettlement();
  backupStateLocally();
});

ymeta.observe(() => {
  const state = getAppState();
  tripTitleInput.value = state.title;
  if (state.lastDate) expDateInput.value = state.lastDate;
  if (state.lastPayer && state.members.includes(state.lastPayer)) {
    expPayerSelect.value = state.lastPayer;
  }
  calculateSettlement();
  backupStateLocally();
});

// Save a backup locally on edits
function backupStateLocally() {
  const state = getAppState();
  saveLocalBackup(state.members, state.expenses, state.title, state.lastPayer, state.lastDate);
}

// --- INITIALIZE LISTENERS ---
function initListeners() {
  // Title edits sync
  tripTitleInput.addEventListener('input', (e) => {
    ymeta.set('title', e.target.value);
  });

  // Member Form Submit
  memberForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const newName = memberNameInput.value.trim();
    if (!newName) return;

    const state = getAppState();
    if (state.members.includes(newName)) {
      showToast('이미 존재하는 멤버 이름입니다.', 'danger');
      return;
    }

    ymembers.push([newName]);
    memberNameInput.value = '';
    showToast(`"${newName}" 멤버가 추가되었습니다.`);
  });

  // Expense Form Submit
  expenseForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const date = expDateInput.value;
    const description = expDescInput.value.trim();
    const amount = parseInt(expAmountInput.value, 10);
    const payer = expPayerSelect.value;
    
    const state = getAppState();
    if (state.members.length === 0) {
      showToast('지출을 입력하려면 먼저 멤버를 등록해야 합니다.', 'danger');
      return;
    }

    if (!payer) {
      showToast('결제자를 선택해 주세요.', 'danger');
      return;
    }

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

    yexpenses.push([newExpense]);
    ymeta.set('lastPayer', payer);
    ymeta.set('lastDate', date);
    
    expDescInput.value = '';
    expAmountInput.value = '';
    showToast('새로운 지출 내역이 추가되었습니다.');
  });

  // Clear Expenses
  btnClearExpenses.addEventListener('click', () => {
    if (confirm('모든 지출 내역을 삭제하시겠습니까? 멤버 정보는 유지됩니다.')) {
      yexpenses.delete(0, yexpenses.length);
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

  // Filter Listeners
  filterMemberSelect.addEventListener('change', (e) => {
    filterMemberValue = e.target.value;
    renderExpenses();
  });

  filterDateInput.addEventListener('change', (e) => {
    filterDateValue = e.target.value;
    renderExpenses();
  });

  btnResetFilter.addEventListener('click', () => {
    filterMemberSelect.value = '';
    filterDateInput.value = '';
    filterMemberValue = '';
    filterDateValue = '';
    renderExpenses();
    showToast('필터 조회가 초기화되었습니다.');
  });
}

// --- RENDER FUNCTIONS ---

// Render Member Panel
function renderMembers() {
  memberList.innerHTML = '';
  expPayerSelect.innerHTML = '<option value="" disabled selected>멤버를 선택하세요</option>';
  splitTargetsContainer.innerHTML = '';

  const state = getAppState();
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
      <button class="btn-delete-member" title="멤버 삭제">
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
    label.querySelector('input').addEventListener('change', () => {
      calculateSettlement();
    });
    splitTargetsContainer.appendChild(label);
  });

  // Restore Payer select value if valid
  if (state.lastPayer && state.members.includes(state.lastPayer)) {
    expPayerSelect.value = state.lastPayer;
  }
}

// Update filter members dropdown options
function updateFilterDropdown() {
  const state = getAppState();
  const currentValue = filterMemberSelect.value;
  
  filterMemberSelect.innerHTML = '<option value="">전체 멤버</option>';
  state.members.forEach(member => {
    const opt = document.createElement('option');
    opt.value = member;
    opt.textContent = member;
    filterMemberSelect.appendChild(opt);
  });
  
  if (state.members.includes(currentValue)) {
    filterMemberSelect.value = currentValue;
  } else {
    filterMemberValue = '';
  }
}

// Remove member from shared state
function removeMember(name) {
  if (confirm(`"${name}" 멤버를 정말 삭제하시겠습니까? 관련 내역에서 제외됩니다.`)) {
    const state = getAppState();
    
    // Find index in ymembers
    const mIndex = state.members.indexOf(name);
    if (mIndex !== -1) {
      ymembers.delete(mIndex, 1);
    }

    // Filter and adjust yexpenses
    const updatedExpenses = state.expenses.filter(exp => {
      if (exp.payer === name) return false;
      exp.targets = exp.targets.filter(t => t !== name);
      return exp.targets.length > 0;
    });

    // Replace shared expenses array
    yexpenses.delete(0, yexpenses.length);
    if (updatedExpenses.length > 0) {
      yexpenses.push(updatedExpenses);
    }
    
    showToast(`"${name}" 멤버를 삭제하고 내역을 동기화했습니다.`);
  }
}

// Render Spreadsheet (with filtering)
function renderExpenses() {
  expenseTableBody.innerHTML = '';
  const state = getAppState();

  let filteredExpenses = [...state.expenses];

  // Apply Payer filter
  if (filterMemberValue) {
    filteredExpenses = filteredExpenses.filter(exp => exp.payer === filterMemberValue);
  }
  // Apply Date filter
  if (filterDateValue) {
    filteredExpenses = filteredExpenses.filter(exp => exp.date === filterDateValue);
  }
  
  if (filteredExpenses.length === 0) {
    emptyState.style.display = 'flex';
    return;
  } else {
    emptyState.style.display = 'none';
  }

  // Sort expenses by date descending
  filteredExpenses.sort((a, b) => new Date(b.date) - new Date(a.date));

  filteredExpenses.forEach(exp => {
    const tr = document.createElement('tr');
    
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
        <button class="btn-delete-member" title="지출 삭제">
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
  const state = getAppState();
  const index = state.expenses.findIndex(exp => exp.id === id);
  if (index !== -1) {
    yexpenses.delete(index, 1);
    showToast('지출 내역이 삭제되었습니다.');
  }
}

// --- SETTLEMENT CALCULATIONS ---
let globalCalculatedDebts = [];
let globalBalances = {};
let globalTotalSpent = 0;

function calculateSettlement() {
  const state = getAppState();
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

  // Process all expenses (independent of UI filters to show true settlements)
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
    if (val > 1) {
      creditors.push({ name: member, amount: val });
    } else if (val < -1) {
      debtors.push({ name: member, amount: -val });
    }
  }

  const transactions = [];
  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  let dIdx = 0;
  let cIdx = 0;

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
  const state = getAppState();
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
  text += `\n실시간으로 함께 확인 및 입력하기:\n${window.location.href}`;
  return text;
}

// --- UTILITY FUNCTIONS ---
function copyTextToClipboard(text, successMsg) {
  navigator.clipboard.writeText(text).then(() => {
    showToast(successMsg);
  }).catch(err => {
    console.error('Failed to copy: ', err);
    showToast('클립보드 복사에 실패했습니다.', 'danger');
  });
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'danger' ? 'btn-glow' : ''}`;
  if (type === 'danger') {
    toast.style.backgroundColor = 'var(--danger-color)';
    toast.style.color = '#fff';
  }
  toast.textContent = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideInUp 0.3s ease-out reverse forwards';
    setTimeout(() => {
      toast.remove();
    }, 300);
  }, 2500);
}

function exportToCSV() {
  const state = getAppState();
  if (state.expenses.length === 0) {
    showToast('내보낼 지출 내역이 없습니다.', 'danger');
    return;
  }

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

// Initialise execution
window.addEventListener('DOMContentLoaded', () => {
  initListeners();
});
