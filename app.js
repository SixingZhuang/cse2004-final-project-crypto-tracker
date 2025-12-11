// ==========================================
// CryptoVault - Cryptocurrency Portfolio Tracker
// ==========================================

// API Configuration
const API_BASE = 'https://api.coingecko.com/api/v3';
const CACHE_DURATION = 60000; // 1 minute cache

// Application State
const state = {
    portfolio: JSON.parse(localStorage.getItem('cryptoPortfolio')) || [],
    transactions: JSON.parse(localStorage.getItem('cryptoTransactions')) || [],
    marketData: [],
    coinList: [],
    currentPage: 1,
    coinsPerPage: 20,
    selectedCoin: null,
    priceCache: {},
    theme: localStorage.getItem('theme') || 'dark',
    sortBy: 'value'
};

// Chart instances
let portfolioChart = null;
let allocationChart = null;
let coinDetailChart = null;

// ==========================================
// Utility Functions
// ==========================================

function formatCurrency(value, decimals = 2) {
    if (value === null || value === undefined || isNaN(value)) return '$0.00';
    
    if (Math.abs(value) >= 1e9) {
        return '$' + (value / 1e9).toFixed(2) + 'B';
    }
    if (Math.abs(value) >= 1e6) {
        return '$' + (value / 1e6).toFixed(2) + 'M';
    }
    
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    }).format(value);
}

function formatNumber(value, decimals = 2) {
    if (value === null || value === undefined || isNaN(value)) return '0';
    
    if (Math.abs(value) >= 1e9) {
        return (value / 1e9).toFixed(2) + 'B';
    }
    if (Math.abs(value) >= 1e6) {
        return (value / 1e6).toFixed(2) + 'M';
    }
    
    return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: decimals
    }).format(value);
}

function formatPercent(value) {
    if (value === null || value === undefined || isNaN(value)) return '0.00%';
    const sign = value >= 0 ? '+' : '';
    return sign + value.toFixed(2) + '%';
}

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
}

function formatDateTime(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    
    const icon = type === 'success' 
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6L9 17l-5-5"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M15 9l-6 6M9 9l6 6"/></svg>';
    
    toast.innerHTML = `
        <div class="toast-icon">${icon}</div>
        <span class="toast-message">${message}</span>
    `;
    
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.classList.add('removing');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

function saveToLocalStorage() {
    localStorage.setItem('cryptoPortfolio', JSON.stringify(state.portfolio));
    localStorage.setItem('cryptoTransactions', JSON.stringify(state.transactions));
}

// ==========================================
// API Functions
// ==========================================

async function fetchWithCache(url, cacheKey) {
    const now = Date.now();
    if (state.priceCache[cacheKey] && (now - state.priceCache[cacheKey].timestamp < CACHE_DURATION)) {
        return state.priceCache[cacheKey].data;
    }
    
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('API request failed');
        const data = await response.json();
        
        state.priceCache[cacheKey] = {
            data: data,
            timestamp: now
        };
        
        return data;
    } catch (error) {
        console.error('API Error:', error);
        throw error;
    }
}

async function fetchCoinList() {
    try {
        const data = await fetchWithCache(
            `${API_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false`,
            'coinList'
        );
        state.coinList = data;
        return data;
    } catch (error) {
        console.error('Failed to fetch coin list:', error);
        return [];
    }
}

async function fetchMarketData(page = 1) {
    try {
        const data = await fetchWithCache(
            `${API_BASE}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${state.coinsPerPage}&page=${page}&sparkline=true&price_change_percentage=7d`,
            `markets_${page}`
        );
        state.marketData = data;
        return data;
    } catch (error) {
        console.error('Failed to fetch market data:', error);
        return [];
    }
}

async function fetchCoinPrices(coinIds) {
    if (!coinIds.length) return {};
    
    try {
        const data = await fetchWithCache(
            `${API_BASE}/simple/price?ids=${coinIds.join(',')}&vs_currencies=usd&include_24hr_change=true`,
            `prices_${coinIds.join('_')}`
        );
        return data;
    } catch (error) {
        console.error('Failed to fetch coin prices:', error);
        return {};
    }
}

async function fetchCoinDetails(coinId) {
    try {
        const data = await fetchWithCache(
            `${API_BASE}/coins/${coinId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`,
            `coin_${coinId}`
        );
        return data;
    } catch (error) {
        console.error('Failed to fetch coin details:', error);
        return null;
    }
}

async function fetchCoinChart(coinId, days = 7) {
    try {
        const data = await fetchWithCache(
            `${API_BASE}/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`,
            `chart_${coinId}_${days}`
        );
        return data;
    } catch (error) {
        console.error('Failed to fetch coin chart:', error);
        return null;
    }
}

async function fetchGlobalData() {
    try {
        const data = await fetchWithCache(`${API_BASE}/global`, 'global');
        return data.data;
    } catch (error) {
        console.error('Failed to fetch global data:', error);
        return null;
    }
}

// ==========================================
// Portfolio Functions
// ==========================================

function calculatePortfolio() {
    const holdings = {};
    
    // Calculate holdings from transactions
    state.transactions.forEach(tx => {
        if (!holdings[tx.coinId]) {
            holdings[tx.coinId] = {
                coinId: tx.coinId,
                name: tx.coinName,
                symbol: tx.coinSymbol,
                image: tx.coinImage,
                amount: 0,
                totalCost: 0
            };
        }
        
        if (tx.type === 'buy') {
            holdings[tx.coinId].amount += tx.amount;
            holdings[tx.coinId].totalCost += tx.amount * tx.pricePerCoin;
        } else {
            holdings[tx.coinId].amount -= tx.amount;
            holdings[tx.coinId].totalCost -= tx.amount * tx.pricePerCoin;
        }
    });
    
    // Remove zero or negative holdings
    Object.keys(holdings).forEach(key => {
        if (holdings[key].amount <= 0) {
            delete holdings[key];
        }
    });
    
    state.portfolio = Object.values(holdings);
    return state.portfolio;
}

async function updatePortfolioWithPrices() {
    if (state.portfolio.length === 0) return;
    
    const coinIds = state.portfolio.map(h => h.coinId);
    const prices = await fetchCoinPrices(coinIds);
    
    state.portfolio = state.portfolio.map(holding => {
        const priceData = prices[holding.coinId];
        if (priceData) {
            const currentPrice = priceData.usd;
            const currentValue = holding.amount * currentPrice;
            const profitLoss = currentValue - holding.totalCost;
            const profitLossPercent = holding.totalCost > 0 ? (profitLoss / holding.totalCost) * 100 : 0;
            const avgCost = holding.amount > 0 ? holding.totalCost / holding.amount : 0;
            
            return {
                ...holding,
                currentPrice,
                currentValue,
                profitLoss,
                profitLossPercent,
                avgCost,
                change24h: priceData.usd_24h_change || 0
            };
        }
        return holding;
    });
    
    saveToLocalStorage();
}

function getTotalPortfolioValue() {
    return state.portfolio.reduce((sum, h) => sum + (h.currentValue || 0), 0);
}

function getTotalInvested() {
    return state.portfolio.reduce((sum, h) => sum + (h.totalCost || 0), 0);
}

function getTotalProfitLoss() {
    return getTotalPortfolioValue() - getTotalInvested();
}

function getROI() {
    const invested = getTotalInvested();
    if (invested === 0) return 0;
    return (getTotalProfitLoss() / invested) * 100;
}

function getBestPerformer() {
    if (state.portfolio.length === 0) return null;
    return state.portfolio.reduce((best, holding) => {
        if (!best || (holding.profitLossPercent || 0) > (best.profitLossPercent || 0)) {
            return holding;
        }
        return best;
    }, null);
}

// ==========================================
// UI Rendering Functions
// ==========================================

function renderPortfolioOverview() {
    const totalValue = getTotalPortfolioValue();
    const profitLoss = getTotalProfitLoss();
    const invested = getTotalInvested();
    const roi = getROI();
    const profitPercent = invested > 0 ? (profitLoss / invested) * 100 : 0;
    const bestPerformer = getBestPerformer();
    
    // Update total value
    document.getElementById('totalValue').textContent = formatCurrency(totalValue);
    
    // Update change
    const changeEl = document.getElementById('totalChange');
    changeEl.className = `portfolio-change ${profitLoss >= 0 ? 'positive' : 'negative'}`;
    changeEl.innerHTML = `
        <span class="change-amount">${profitLoss >= 0 ? '+' : ''}${formatCurrency(profitLoss)}</span>
        <span class="change-percent">(${formatPercent(profitPercent)})</span>
        <span class="change-period">All Time</span>
    `;
    
    // Update quick stats
    document.getElementById('totalProfit').textContent = `${profitLoss >= 0 ? '+' : ''}${formatCurrency(profitLoss)}`;
    const profitBadge = document.getElementById('profitBadge');
    profitBadge.textContent = formatPercent(profitPercent);
    profitBadge.className = `stat-badge ${profitLoss >= 0 ? 'positive' : 'negative'}`;
    
    document.getElementById('totalInvested').textContent = formatCurrency(invested);
    document.getElementById('totalROI').textContent = formatPercent(roi);
    
    if (bestPerformer) {
        document.getElementById('bestPerformer').textContent = bestPerformer.symbol.toUpperCase();
        const badge = document.getElementById('bestPerformerBadge');
        badge.textContent = formatPercent(bestPerformer.profitLossPercent || 0);
        badge.className = `stat-badge ${(bestPerformer.profitLossPercent || 0) >= 0 ? 'positive' : 'negative'}`;
    } else {
        document.getElementById('bestPerformer').textContent = '--';
        document.getElementById('bestPerformerBadge').textContent = '+0%';
    }
}

function renderHoldings() {
    const container = document.getElementById('holdingsContainer');
    const emptyState = document.getElementById('emptyHoldings');
    
    if (state.portfolio.length === 0) {
        container.innerHTML = '';
        container.appendChild(emptyState);
        emptyState.style.display = 'block';
        return;
    }
    
    emptyState.style.display = 'none';
    
    // Sort holdings
    let sortedHoldings = [...state.portfolio];
    switch (state.sortBy) {
        case 'value':
            sortedHoldings.sort((a, b) => (b.currentValue || 0) - (a.currentValue || 0));
            break;
        case 'profit':
            sortedHoldings.sort((a, b) => (b.profitLoss || 0) - (a.profitLoss || 0));
            break;
        case 'change':
            sortedHoldings.sort((a, b) => (b.change24h || 0) - (a.change24h || 0));
            break;
        case 'name':
            sortedHoldings.sort((a, b) => a.name.localeCompare(b.name));
            break;
    }
    
    container.innerHTML = sortedHoldings.map(holding => `
        <div class="holding-card" data-coin-id="${holding.coinId}">
            <div class="holding-main">
                <div class="holding-coin">
                    <img src="${holding.image}" alt="${holding.name}">
                    <div class="coin-info">
                        <h4>${holding.name}</h4>
                        <span>${holding.symbol}</span>
                    </div>
                </div>
                <div class="holding-cell">
                    <div class="label">Holdings</div>
                    <div class="value">${formatNumber(holding.amount, 6)}</div>
                    <div class="secondary">${formatCurrency(holding.currentValue || 0)}</div>
                </div>
                <div class="holding-cell">
                    <div class="label">Avg Cost</div>
                    <div class="value">${formatCurrency(holding.avgCost || 0, 4)}</div>
                    <div class="secondary">Current: ${formatCurrency(holding.currentPrice || 0, 4)}</div>
                </div>
                <div class="holding-cell ${(holding.profitLoss || 0) >= 0 ? 'positive' : 'negative'}">
                    <div class="label">Profit/Loss</div>
                    <div class="value">${(holding.profitLoss || 0) >= 0 ? '+' : ''}${formatCurrency(holding.profitLoss || 0)}</div>
                    <div class="secondary">${formatPercent(holding.profitLossPercent || 0)}</div>
                </div>
                <div class="holding-cell ${(holding.change24h || 0) >= 0 ? 'positive' : 'negative'}">
                    <div class="label">24h Change</div>
                    <div class="value">${formatPercent(holding.change24h || 0)}</div>
                </div>
                <div class="holding-expand">
                    <button class="expand-btn">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M6 9l6 6 6-6"/>
                        </svg>
                    </button>
                </div>
            </div>
            <div class="holding-details">
                <div class="details-grid">
                    <div class="detail-item">
                        <div class="label">Current Price</div>
                        <div class="value">${formatCurrency(holding.currentPrice || 0, 4)}</div>
                    </div>
                    <div class="detail-item">
                        <div class="label">Total Value</div>
                        <div class="value">${formatCurrency(holding.currentValue || 0)}</div>
                    </div>
                    <div class="detail-item">
                        <div class="label">Total Cost</div>
                        <div class="value">${formatCurrency(holding.totalCost || 0)}</div>
                    </div>
                    <div class="detail-item">
                        <div class="label">Portfolio %</div>
                        <div class="value">${((holding.currentValue || 0) / getTotalPortfolioValue() * 100).toFixed(2)}%</div>
                    </div>
                </div>
                <div class="holding-actions">
                    <button class="buy-btn" data-action="buy">+ Buy More</button>
                    <button class="sell-btn" data-action="sell">- Sell</button>
                    <button class="delete-btn" data-action="delete">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                        </svg>
                    </button>
                </div>
            </div>
        </div>
    `).join('');
    
    // Add event listeners
    container.querySelectorAll('.holding-card').forEach(card => {
        const expandBtn = card.querySelector('.expand-btn');
        expandBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            card.classList.toggle('expanded');
        });
        
        card.querySelector('.buy-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            const coinId = card.dataset.coinId;
            openTransactionModal('buy', coinId);
        });
        
        card.querySelector('.sell-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            const coinId = card.dataset.coinId;
            openTransactionModal('sell', coinId);
        });
        
        card.querySelector('.delete-btn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            const coinId = card.dataset.coinId;
            deleteHolding(coinId);
        });
        
        card.addEventListener('click', () => {
            openCoinDetail(card.dataset.coinId);
        });
    });
}

function renderRecentTransactions() {
    const container = document.getElementById('recentTransactions');
    const recentTx = state.transactions.slice(-5).reverse();
    
    if (recentTx.length === 0) {
        container.innerHTML = '<div class="empty-transactions">No transactions yet</div>';
        return;
    }
    
    container.innerHTML = recentTx.map(tx => `
        <div class="recent-item">
            <div class="recent-item-icon ${tx.type}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    ${tx.type === 'buy' 
                        ? '<path d="M12 5v14M5 12h14"/>' 
                        : '<path d="M5 12h14"/>'}
                </svg>
            </div>
            <div class="recent-item-info">
                <h4>${tx.type.charAt(0).toUpperCase() + tx.type.slice(1)} ${tx.coinSymbol.toUpperCase()}</h4>
                <span>${formatDate(tx.date)}</span>
            </div>
            <div class="recent-item-amount">
                <div class="value">${tx.type === 'buy' ? '-' : '+'}${formatCurrency(tx.amount * tx.pricePerCoin)}</div>
                <div class="coins">${formatNumber(tx.amount, 6)} ${tx.coinSymbol.toUpperCase()}</div>
            </div>
        </div>
    `).join('');
}

function renderAllocationChart() {
    const ctx = document.getElementById('allocationChart');
    if (!ctx) return;
    
    if (state.portfolio.length === 0) {
        if (allocationChart) {
            allocationChart.destroy();
            allocationChart = null;
        }
        document.getElementById('allocationLegend').innerHTML = '';
        return;
    }
    
    const sortedHoldings = [...state.portfolio].sort((a, b) => (b.currentValue || 0) - (a.currentValue || 0));
    const totalValue = getTotalPortfolioValue();
    
    const colors = [
        '#00d9ff', '#00ff94', '#fbbf24', '#f472b6', '#a78bfa',
        '#34d399', '#60a5fa', '#f87171', '#facc15', '#4ade80'
    ];
    
    const data = sortedHoldings.map((h, i) => ({
        label: h.symbol.toUpperCase(),
        value: h.currentValue || 0,
        color: colors[i % colors.length]
    }));
    
    if (allocationChart) {
        allocationChart.destroy();
    }
    
    allocationChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: data.map(d => d.label),
            datasets: [{
                data: data.map(d => d.value),
                backgroundColor: data.map(d => d.color),
                borderWidth: 0,
                hoverOffset: 10
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            cutout: '70%',
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const value = context.raw;
                            const percent = ((value / totalValue) * 100).toFixed(1);
                            return `${context.label}: ${formatCurrency(value)} (${percent}%)`;
                        }
                    }
                }
            }
        }
    });
    
    // Render legend
    const legendContainer = document.getElementById('allocationLegend');
    legendContainer.innerHTML = data.map(d => `
        <div class="legend-item">
            <div class="legend-color" style="background: ${d.color}"></div>
            <span>${d.label} (${((d.value / totalValue) * 100).toFixed(1)}%)</span>
        </div>
    `).join('');
}

async function renderPortfolioChart(days = 7) {
    const ctx = document.getElementById('portfolioChart');
    if (!ctx) return;
    
    if (state.portfolio.length === 0) {
        if (portfolioChart) {
            portfolioChart.destroy();
            portfolioChart = null;
        }
        return;
    }
    
    // Generate sample portfolio history data (in a real app, you'd track historical values)
    const now = Date.now();
    const dayMs = 86400000;
    const labels = [];
    const values = [];
    
    const totalValue = getTotalPortfolioValue();
    const volatility = 0.03; // 3% daily volatility for demo
    
    for (let i = days; i >= 0; i--) {
        const date = new Date(now - (i * dayMs));
        labels.push(date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
        
        // Simulate historical values with random walk
        const randomChange = (Math.random() - 0.5) * 2 * volatility;
        const factor = 1 + randomChange * (i / days);
        values.push(totalValue * factor);
    }
    
    // Ensure last value matches current total
    values[values.length - 1] = totalValue;
    
    if (portfolioChart) {
        portfolioChart.destroy();
    }
    
    const gradient = ctx.getContext('2d').createLinearGradient(0, 0, 0, 200);
    gradient.addColorStop(0, 'rgba(0, 217, 255, 0.3)');
    gradient.addColorStop(1, 'rgba(0, 217, 255, 0)');
    
    portfolioChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Portfolio Value',
                data: values,
                borderColor: '#00d9ff',
                backgroundColor: gradient,
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: 0,
                pointHoverRadius: 6,
                pointHoverBackgroundColor: '#00d9ff',
                pointHoverBorderColor: '#fff',
                pointHoverBorderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: 'rgba(17, 24, 39, 0.95)',
                    titleColor: '#fff',
                    bodyColor: '#9ca3af',
                    borderColor: 'rgba(255, 255, 255, 0.1)',
                    borderWidth: 1,
                    cornerRadius: 8,
                    padding: 12,
                    callbacks: {
                        label: function(context) {
                            return formatCurrency(context.raw);
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#6b7280',
                        font: {
                            size: 11
                        }
                    }
                },
                y: {
                    grid: {
                        color: 'rgba(255, 255, 255, 0.05)'
                    },
                    ticks: {
                        color: '#6b7280',
                        font: {
                            size: 11
                        },
                        callback: function(value) {
                            return formatCurrency(value, 0);
                        }
                    }
                }
            }
        }
    });
}

// ==========================================
// Markets Page Functions
// ==========================================

async function renderMarkets() {
    const tbody = document.getElementById('marketsTableBody');
    tbody.innerHTML = '<tr><td colspan="8" class="loading">Loading markets...</td></tr>';
    
    try {
        const data = await fetchMarketData(state.currentPage);
        const globalData = await fetchGlobalData();
        
        // Update global stats
        if (globalData) {
            document.getElementById('globalMarketCap').textContent = formatCurrency(globalData.total_market_cap.usd);
            document.getElementById('globalVolume').textContent = formatCurrency(globalData.total_volume.usd);
            document.getElementById('btcDominance').textContent = globalData.market_cap_percentage.btc.toFixed(1) + '%';
        }
        
        tbody.innerHTML = data.map((coin, index) => {
            const rank = (state.currentPage - 1) * state.coinsPerPage + index + 1;
            const change24h = coin.price_change_percentage_24h || 0;
            const change7d = coin.price_change_percentage_7d_in_currency || 0;
            
            return `
                <tr data-coin-id="${coin.id}">
                    <td>${rank}</td>
                    <td>
                        <div class="coin-cell">
                            <img src="${coin.image}" alt="${coin.name}">
                            <div class="coin-cell-info">
                                <h4>${coin.name}</h4>
                                <span>${coin.symbol}</span>
                            </div>
                        </div>
                    </td>
                    <td class="price-cell">${formatCurrency(coin.current_price, coin.current_price < 1 ? 6 : 2)}</td>
                    <td class="change-cell ${change24h >= 0 ? 'positive' : 'negative'}">${formatPercent(change24h)}</td>
                    <td class="change-cell hide-mobile ${change7d >= 0 ? 'positive' : 'negative'}">${formatPercent(change7d)}</td>
                    <td class="hide-tablet">${formatCurrency(coin.market_cap, 0)}</td>
                    <td class="sparkline-cell hide-tablet">
                        <canvas id="sparkline-${coin.id}"></canvas>
                    </td>
                    <td class="action-cell">
                        <button class="add-coin-btn">+ Add</button>
                    </td>
                </tr>
            `;
        }).join('');
        
        // Render sparklines
        data.forEach(coin => {
            if (coin.sparkline_in_7d?.price) {
                renderSparkline(coin.id, coin.sparkline_in_7d.price, coin.price_change_percentage_7d_in_currency >= 0);
            }
        });
        
        // Add event listeners
        tbody.querySelectorAll('tr').forEach(row => {
            row.addEventListener('click', (e) => {
                if (!e.target.closest('.add-coin-btn')) {
                    openCoinDetail(row.dataset.coinId);
                }
            });
            
            row.querySelector('.add-coin-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                openTransactionModal('buy', row.dataset.coinId);
            });
        });
        
        // Update pagination
        document.getElementById('currentPage').textContent = state.currentPage;
        document.getElementById('prevPage').disabled = state.currentPage === 1;
        document.getElementById('totalPages').textContent = 50; 
        
    } catch (error) {
        tbody.innerHTML = '<tr><td colspan="8" class="error">Failed to load market data. Please try again.</td></tr>';
    }
}

function renderSparkline(coinId, data, isPositive) {
    const canvas = document.getElementById(`sparkline-${coinId}`);
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    const color = isPositive ? '#10b981' : '#ef4444';
    
    // Sample data for performance
    const sampledData = data.filter((_, i) => i % 6 === 0);
    
    new Chart(ctx, {
        type: 'line',
        data: {
            labels: sampledData.map((_, i) => i),
            datasets: [{
                data: sampledData,
                borderColor: color,
                borderWidth: 1.5,
                fill: false,
                tension: 0.4,
                pointRadius: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { enabled: false }
            },
            scales: {
                x: { display: false },
                y: { display: false }
            }
        }
    });
}

// ==========================================
// Transactions Page Functions
// ==========================================

function renderTransactions() {
    const container = document.getElementById('transactionsList');
    let filteredTx = [...state.transactions];
    
    // Apply filters
    const typeFilter = document.getElementById('filterType').value;
    const coinFilter = document.getElementById('filterCoin').value;
    const dateFilter = document.getElementById('filterDate').value;
    
    if (typeFilter !== 'all') {
        filteredTx = filteredTx.filter(tx => tx.type === typeFilter);
    }
    
    if (coinFilter !== 'all') {
        filteredTx = filteredTx.filter(tx => tx.coinId === coinFilter);
    }
    
    if (dateFilter !== 'all') {
        const days = parseInt(dateFilter);
        const cutoff = Date.now() - (days * 86400000);
        filteredTx = filteredTx.filter(tx => new Date(tx.date).getTime() >= cutoff);
    }
    
    // Sort by date (newest first)
    filteredTx.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    if (filteredTx.length === 0) {
        container.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">
                    <svg viewBox="0 0 80 80" fill="none">
                        <rect x="10" y="20" width="60" height="45" rx="4" stroke="currentColor" stroke-width="2"/>
                        <path d="M10 35h60M25 50h30M25 58h20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                    </svg>
                </div>
                <h3>No Transactions</h3>
                <p>Your transaction history will appear here</p>
            </div>
        `;
        return;
    }
    
    container.innerHTML = filteredTx.map(tx => `
        <div class="transaction-item" data-tx-id="${tx.id}">
            <div class="transaction-type-icon ${tx.type}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    ${tx.type === 'buy' 
                        ? '<path d="M12 5v14M5 12h14"/>' 
                        : '<path d="M5 12h14"/>'}
                </svg>
            </div>
            <div class="transaction-coin">
                <img src="${tx.coinImage}" alt="${tx.coinName}">
                <div class="transaction-coin-info">
                    <h4>${tx.type.charAt(0).toUpperCase() + tx.type.slice(1)} ${tx.coinName}</h4>
                    <span>${formatDateTime(tx.date)}</span>
                </div>
            </div>
            <div class="transaction-details">
                <div class="transaction-detail">
                    <div class="label">Amount</div>
                    <div class="value">${formatNumber(tx.amount, 6)} ${tx.coinSymbol.toUpperCase()}</div>
                </div>
                <div class="transaction-detail">
                    <div class="label">Price</div>
                    <div class="value">${formatCurrency(tx.pricePerCoin, 4)}</div>
                </div>
                <div class="transaction-detail">
                    <div class="label">Total</div>
                    <div class="value">${formatCurrency(tx.amount * tx.pricePerCoin)}</div>
                </div>
            </div>
            <div class="transaction-actions">
                <button class="delete-tx-btn" title="Delete transaction">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                    </svg>
                </button>
            </div>
        </div>
    `).join('');
    
    // Add delete event listeners
    container.querySelectorAll('.delete-tx-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const item = e.target.closest('.transaction-item');
            const txId = item.dataset.txId;
            deleteTransaction(txId);
        });
    });
}

function updateCoinFilter() {
    const select = document.getElementById('filterCoin');
    const uniqueCoins = [...new Set(state.transactions.map(tx => tx.coinId))];
    
    select.innerHTML = '<option value="all">All Coins</option>' + 
        uniqueCoins.map(coinId => {
            const tx = state.transactions.find(t => t.coinId === coinId);
            return `<option value="${coinId}">${tx.coinName} (${tx.coinSymbol.toUpperCase()})</option>`;
        }).join('');
}

// ==========================================
// Modal Functions
// ==========================================

async function openTransactionModal(type = 'buy', coinId = null) {
    const modal = document.getElementById('modalOverlay');
    const form = document.getElementById('transactionForm');
    
    // Reset form
    form.reset();
    document.getElementById('selectedCoinId').value = '';
    document.getElementById('selectedCoinDisplay').style.display = 'none';
    document.getElementById('coinSearchInput').style.display = 'block';
    document.getElementById('summaryTotal').textContent = '$0.00';
    
    // Set transaction type
    document.querySelectorAll('.form-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.type === type);
    });
    
    // Set current date/time
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    document.getElementById('transactionDate').value = now.toISOString().slice(0, 16);
    
    // Pre-select coin if provided
    if (coinId) {
        const coin = state.coinList.find(c => c.id === coinId) || 
                    state.portfolio.find(h => h.coinId === coinId);
        if (coin) {
            selectCoin({
                id: coin.id || coin.coinId,
                name: coin.name,
                symbol: coin.symbol,
                image: coin.image,
                current_price: coin.current_price || coin.currentPrice
            });
        }
    }
    
    modal.classList.add('active');
    
    // Fetch coin list if empty
    if (state.coinList.length === 0) {
        await fetchCoinList();
    }
}

function closeTransactionModal() {
    document.getElementById('modalOverlay').classList.remove('active');
}

function selectCoin(coin) {
    state.selectedCoin = coin;
    
    document.getElementById('selectedCoinId').value = coin.id;
    document.getElementById('coinSearchInput').style.display = 'none';
    document.getElementById('coinDropdown').classList.remove('active');
    
    const display = document.getElementById('selectedCoinDisplay');
    display.style.display = 'flex';
    display.querySelector('.coin-icon').src = coin.image;
    display.querySelector('.coin-name').textContent = `${coin.name} (${coin.symbol.toUpperCase()})`;
    
    // Update price if available
    if (coin.current_price) {
        document.getElementById('pricePerCoin').value = coin.current_price;
        updateTransactionSummary();
    }
}

function clearSelectedCoin() {
    state.selectedCoin = null;
    document.getElementById('selectedCoinId').value = '';
    document.getElementById('selectedCoinDisplay').style.display = 'none';
    document.getElementById('coinSearchInput').style.display = 'block';
    document.getElementById('coinSearchInput').value = '';
    document.getElementById('pricePerCoin').value = '';
    updateTransactionSummary();
}

function filterCoins(searchTerm) {
    const dropdown = document.getElementById('coinDropdown');
    
    if (!searchTerm.trim()) {
        dropdown.classList.remove('active');
        return;
    }
    
    const filtered = state.coinList
        .filter(coin => 
            coin.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            coin.symbol.toLowerCase().includes(searchTerm.toLowerCase())
        )
        .slice(0, 10);
    
    if (filtered.length === 0) {
        dropdown.innerHTML = '<div class="coin-option" style="cursor: default;">No coins found</div>';
    } else {
        dropdown.innerHTML = filtered.map(coin => `
            <div class="coin-option" data-coin='${JSON.stringify({
                id: coin.id,
                name: coin.name,
                symbol: coin.symbol,
                image: coin.image,
                current_price: coin.current_price
            })}'>
                <img src="${coin.image}" alt="${coin.name}">
                <div class="coin-option-info">
                    <h4>${coin.name}</h4>
                    <span>${coin.symbol}</span>
                </div>
                <div class="coin-option-price">${formatCurrency(coin.current_price, coin.current_price < 1 ? 6 : 2)}</div>
            </div>
        `).join('');
        
        dropdown.querySelectorAll('.coin-option[data-coin]').forEach(option => {
            option.addEventListener('click', () => {
                const coin = JSON.parse(option.dataset.coin);
                selectCoin(coin);
            });
        });
    }
    
    dropdown.classList.add('active');
}

function updateTransactionSummary() {
    const amount = parseFloat(document.getElementById('amount').value) || 0;
    const price = parseFloat(document.getElementById('pricePerCoin').value) || 0;
    const total = amount * price;
    document.getElementById('summaryTotal').textContent = formatCurrency(total);
}

function addTransaction(e) {
    e.preventDefault();
    
    const type = document.querySelector('.form-tab.active').dataset.type;
    const coinId = document.getElementById('selectedCoinId').value;
    const amount = parseFloat(document.getElementById('amount').value);
    const pricePerCoin = parseFloat(document.getElementById('pricePerCoin').value);
    const date = document.getElementById('transactionDate').value;
    const notes = document.getElementById('notes').value;
    
    if (!coinId || !amount || !pricePerCoin) {
        showToast('Please fill in all required fields', 'error');
        return;
    }
    
    // Check if selling more than owned
    if (type === 'sell') {
        const holding = state.portfolio.find(h => h.coinId === coinId);
        if (!holding || holding.amount < amount) {
            showToast('Insufficient holdings for this sale', 'error');
            return;
        }
    }
    
    const transaction = {
        id: Date.now().toString(),
        type,
        coinId,
        coinName: state.selectedCoin.name,
        coinSymbol: state.selectedCoin.symbol,
        coinImage: state.selectedCoin.image,
        amount,
        pricePerCoin,
        date,
        notes
    };
    
    state.transactions.push(transaction);
    saveToLocalStorage();
    
    // Recalculate portfolio
    calculatePortfolio();
    updatePortfolioWithPrices().then(() => {
        renderPortfolioOverview();
        renderHoldings();
        renderAllocationChart();
        renderPortfolioChart();
        renderRecentTransactions();
        updateCoinFilter();
    });
    
    closeTransactionModal();
    showToast(`${type === 'buy' ? 'Bought' : 'Sold'} ${amount} ${state.selectedCoin.symbol.toUpperCase()} successfully!`);
}

function deleteTransaction(txId) {
    if (!confirm('Are you sure you want to delete this transaction?')) return;
    
    state.transactions = state.transactions.filter(tx => tx.id !== txId);
    saveToLocalStorage();
    
    calculatePortfolio();
    updatePortfolioWithPrices().then(() => {
        renderPortfolioOverview();
        renderHoldings();
        renderAllocationChart();
        renderPortfolioChart();
        renderRecentTransactions();
        renderTransactions();
        updateCoinFilter();
    });
    
    showToast('Transaction deleted');
}

function deleteHolding(coinId) {
    if (!confirm('This will delete all transactions for this coin. Are you sure?')) return;
    
    state.transactions = state.transactions.filter(tx => tx.coinId !== coinId);
    saveToLocalStorage();
    
    calculatePortfolio();
    updatePortfolioWithPrices().then(() => {
        renderPortfolioOverview();
        renderHoldings();
        renderAllocationChart();
        renderPortfolioChart();
        renderRecentTransactions();
        updateCoinFilter();
    });
    
    showToast('Holding deleted');
}

// ==========================================
// Coin Detail Modal Functions
// ==========================================

async function openCoinDetail(coinId) {
    const modal = document.getElementById('coinDetailOverlay');
    modal.classList.add('active');
    
    // Show loading state
    document.getElementById('detailCoinName').textContent = 'Loading...';
    document.getElementById('detailPrice').textContent = '';
    
    try {
        const coin = await fetchCoinDetails(coinId);
        if (!coin) throw new Error('Coin not found');
        
        // Update header
        document.getElementById('detailCoinIcon').src = coin.image.large;
        document.getElementById('detailCoinName').textContent = coin.name;
        document.getElementById('detailCoinSymbol').textContent = coin.symbol.toUpperCase();
        
        // Update price
        const currentPrice = coin.market_data.current_price.usd;
        const change24h = coin.market_data.price_change_percentage_24h || 0;
        const change24hValue = coin.market_data.price_change_24h || 0;
        
        document.getElementById('detailPrice').textContent = formatCurrency(currentPrice, currentPrice < 1 ? 6 : 2);
        
        const changeEl = document.getElementById('detailChange');
        changeEl.className = `coin-price-change ${change24h >= 0 ? 'positive' : 'negative'}`;
        changeEl.innerHTML = `
            <span class="change-value">${change24h >= 0 ? '+' : ''}${formatCurrency(change24hValue)}</span>
            <span class="change-percent">(${formatPercent(change24h)})</span>
        `;
        
        // Update stats
        document.getElementById('detailMarketCap').textContent = formatCurrency(coin.market_data.market_cap.usd);
        document.getElementById('detailVolume').textContent = formatCurrency(coin.market_data.total_volume.usd);
        document.getElementById('detailSupply').textContent = formatNumber(coin.market_data.circulating_supply) + ' ' + coin.symbol.toUpperCase();
        document.getElementById('detailATH').textContent = formatCurrency(coin.market_data.ath.usd);
        document.getElementById('detailATL').textContent = formatCurrency(coin.market_data.atl.usd);
        
        const change7d = coin.market_data.price_change_percentage_7d || 0;
        const change7dEl = document.getElementById('detail7dChange');
        change7dEl.textContent = formatPercent(change7d);
        change7dEl.style.color = change7d >= 0 ? 'var(--positive)' : 'var(--negative)';
        
        // Store coin info for add transaction button
        state.selectedCoin = {
            id: coin.id,
            name: coin.name,
            symbol: coin.symbol,
            image: coin.image.large,
            current_price: currentPrice
        };
        
        // Render chart
        renderCoinDetailChart(coinId, 7);
        
    } catch (error) {
        console.error('Failed to load coin details:', error);
        showToast('Failed to load coin details', 'error');
        modal.classList.remove('active');
    }
}

function closeCoinDetailModal() {
    document.getElementById('coinDetailOverlay').classList.remove('active');
}

async function renderCoinDetailChart(coinId, days = 7) {
    const ctx = document.getElementById('coinDetailChart');
    if (!ctx) return;
    
    try {
        const data = await fetchCoinChart(coinId, days);
        if (!data || !data.prices) return;
        
        const prices = data.prices;
        const labels = prices.map(p => {
            const date = new Date(p[0]);
            if (days <= 1) {
                return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
            }
            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        });
        const values = prices.map(p => p[1]);
        
        if (coinDetailChart) {
            coinDetailChart.destroy();
        }
        
        const isPositive = values[values.length - 1] >= values[0];
        const color = isPositive ? '#10b981' : '#ef4444';
        
        const gradient = ctx.getContext('2d').createLinearGradient(0, 0, 0, 200);
        gradient.addColorStop(0, isPositive ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        coinDetailChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    data: values,
                    borderColor: color,
                    backgroundColor: gradient,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 0,
                    pointHoverRadius: 6,
                    pointHoverBackgroundColor: color,
                    pointHoverBorderColor: '#fff',
                    pointHoverBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    intersect: false,
                    mode: 'index'
                },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: 'rgba(17, 24, 39, 0.95)',
                        titleColor: '#fff',
                        bodyColor: '#9ca3af',
                        borderColor: 'rgba(255, 255, 255, 0.1)',
                        borderWidth: 1,
                        cornerRadius: 8,
                        padding: 12,
                        callbacks: {
                            label: function(context) {
                                return formatCurrency(context.raw, context.raw < 1 ? 6 : 2);
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        display: true,
                        grid: { display: false },
                        ticks: {
                            color: '#6b7280',
                            font: { size: 10 },
                            maxTicksLimit: 6
                        }
                    },
                    y: {
                        display: true,
                        grid: { color: 'rgba(255, 255, 255, 0.05)' },
                        ticks: {
                            color: '#6b7280',
                            font: { size: 10 },
                            callback: (value) => formatCurrency(value, value < 1 ? 4 : 0)
                        }
                    }
                }
            }
        });
        
    } catch (error) {
        console.error('Failed to render coin chart:', error);
    }
}

// ==========================================
// Navigation & Page Functions
// ==========================================

function navigateToPage(pageName) {
    // Update active states
    document.querySelectorAll('.nav-btn, .mobile-nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.page === pageName);
    });
    
    // Show/hide pages
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
    });
    document.getElementById(`${pageName}Page`).classList.add('active');
    
    // Load page-specific data
    if (pageName === 'markets') {
        renderMarkets();
    } else if (pageName === 'transactions') {
        updateCoinFilter();
        renderTransactions();
    }
}

function toggleTheme() {
    const newTheme = state.theme === 'dark' ? 'light' : 'dark';
    state.theme = newTheme;
    localStorage.setItem('theme', newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
}

// ==========================================
// Event Listeners
// ==========================================

function initEventListeners() {
    // Navigation
    document.querySelectorAll('.nav-btn, .mobile-nav-btn').forEach(btn => {
        btn.addEventListener('click', () => navigateToPage(btn.dataset.page));
    });
    
    document.querySelectorAll('.view-all-btn').forEach(btn => {
        btn.addEventListener('click', () => navigateToPage(btn.dataset.page));
    });
    
    // Theme toggle
    document.getElementById('themeToggle').addEventListener('click', toggleTheme);
    
    // Add transaction buttons
    document.getElementById('openAddTransaction').addEventListener('click', () => openTransactionModal());
    document.getElementById('addTransactionBtn2').addEventListener('click', () => openTransactionModal());
    document.getElementById('emptyAddBtn')?.addEventListener('click', () => openTransactionModal());
    
    // Modal controls
    document.getElementById('closeModal').addEventListener('click', closeTransactionModal);
    document.getElementById('cancelTransaction').addEventListener('click', closeTransactionModal);
    document.getElementById('modalOverlay').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeTransactionModal();
    });
    
    // Transaction form
    document.getElementById('transactionForm').addEventListener('submit', addTransaction);
    
    document.querySelectorAll('.form-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.form-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
        });
    });
    
    // Coin search
    const coinSearchInput = document.getElementById('coinSearchInput');
    coinSearchInput.addEventListener('input', debounce((e) => filterCoins(e.target.value), 300));
    coinSearchInput.addEventListener('focus', () => {
        if (coinSearchInput.value.trim()) {
            filterCoins(coinSearchInput.value);
        }
    });
    
    document.getElementById('selectedCoinDisplay').querySelector('.clear-coin').addEventListener('click', clearSelectedCoin);
    
    // Use current price button
    document.getElementById('useCurrentPrice').addEventListener('click', async () => {
        if (state.selectedCoin && state.selectedCoin.current_price) {
            document.getElementById('pricePerCoin').value = state.selectedCoin.current_price;
            updateTransactionSummary();
        }
    });
    
    // Transaction summary update
    document.getElementById('amount').addEventListener('input', updateTransactionSummary);
    document.getElementById('pricePerCoin').addEventListener('input', updateTransactionSummary);
    
    // Coin detail modal
    document.getElementById('closeCoinDetail').addEventListener('click', closeCoinDetailModal);
    document.getElementById('coinDetailOverlay').addEventListener('click', (e) => {
        if (e.target === e.currentTarget) closeCoinDetailModal();
    });
    
    document.getElementById('addFromDetail').addEventListener('click', () => {
        closeCoinDetailModal();
        if (state.selectedCoin) {
            openTransactionModal('buy', state.selectedCoin.id);
        }
    });
    
    // Coin detail chart time selector
    document.querySelectorAll('#coinDetailModal .time-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            document.querySelectorAll('#coinDetailModal .time-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            if (state.selectedCoin) {
                await renderCoinDetailChart(state.selectedCoin.id, parseInt(btn.dataset.range));
            }
        });
    });
    
    // Portfolio chart time selector
    document.querySelectorAll('.chart-container .time-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.chart-container .time-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderPortfolioChart(parseInt(btn.dataset.range));
        });
    });
    
    // Sort dropdown
    const sortBtn = document.getElementById('sortBtn');
    const sortMenu = document.getElementById('sortMenu');
    
    sortBtn.addEventListener('click', () => {
        sortMenu.classList.toggle('active');
    });
    
    document.querySelectorAll('.dropdown-item').forEach(item => {
        item.addEventListener('click', () => {
            document.querySelectorAll('.dropdown-item').forEach(i => i.classList.remove('active'));
            item.classList.add('active');
            state.sortBy = item.dataset.sort;
            sortBtn.querySelector('span').textContent = `Sort by: ${item.textContent}`;
            sortMenu.classList.remove('active');
            renderHoldings();
        });
    });
    
    // Close dropdown when clicking outside
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.sort-dropdown')) {
            sortMenu.classList.remove('active');
        }
        if (!e.target.closest('.coin-select-wrapper')) {
            document.getElementById('coinDropdown').classList.remove('active');
        }
    });
    
    // Market search
    document.getElementById('marketSearch').addEventListener('input', debounce(async (e) => {
        const searchTerm = e.target.value.toLowerCase();
        const tbody = document.getElementById('marketsTableBody');
        const rows = tbody.querySelectorAll('tr');
        
        rows.forEach(row => {
            const coinName = row.querySelector('.coin-cell-info h4')?.textContent.toLowerCase() || '';
            const coinSymbol = row.querySelector('.coin-cell-info span')?.textContent.toLowerCase() || '';
            
            if (coinName.includes(searchTerm) || coinSymbol.includes(searchTerm)) {
                row.style.display = '';
            } else {
                row.style.display = 'none';
            }
        });
    }, 300));
    
    // Pagination
    document.getElementById('prevPage').addEventListener('click', () => {
        if (state.currentPage > 1) {
            state.currentPage--;
            renderMarkets();
        }
    });
    
    document.getElementById('nextPage').addEventListener('click', () => {
        state.currentPage++;
        renderMarkets();
    });
    
    // Transaction filters
    ['filterType', 'filterCoin', 'filterDate'].forEach(id => {
        document.getElementById(id).addEventListener('change', renderTransactions);
    });
    
    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeTransactionModal();
            closeCoinDetailModal();
        }
    });
}

// ==========================================
// Initialization
// ==========================================

async function init() {
    // Set theme
    document.documentElement.setAttribute('data-theme', state.theme);
    
    // Calculate portfolio from saved transactions
    calculatePortfolio();
    
    // Fetch initial data
    await Promise.all([
        fetchCoinList(),
        updatePortfolioWithPrices()
    ]);
    
    // Render dashboard
    renderPortfolioOverview();
    renderHoldings();
    renderAllocationChart();
    renderPortfolioChart();
    renderRecentTransactions();
    
    // Initialize event listeners
    initEventListeners();
    
    // Hide loading screen
    setTimeout(() => {
        document.getElementById('loadingScreen').classList.add('hidden');
    }, 500);
    
    // Auto-refresh prices every minute
    setInterval(async () => {
        await updatePortfolioWithPrices();
        renderPortfolioOverview();
        renderHoldings();
    }, 60000);
}

// Start the app
document.addEventListener('DOMContentLoaded', init);
