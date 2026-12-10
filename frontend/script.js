const form = document.getElementById('car-form');
const submitBtn = document.getElementById('submit-btn');
const predictedPrice = document.getElementById('predicted-price');
const priceRange = document.getElementById('price-range');
const rangeBarWrap = document.getElementById('range-bar-wrap');
const rangeLowLabel = document.getElementById('range-low-label');
const rangeHighLabel = document.getElementById('range-high-label');
const statusMessage = document.getElementById('status-message');
const apiStatus = document.getElementById('api-status');
const apiStatusText = apiStatus.querySelector('.status-text');
const dealBox = document.getElementById('deal-box');
const dealBadge = document.getElementById('deal-badge');
const dealDetail = document.getElementById('deal-detail');
const metaCarAge = document.getElementById('meta-car-age');
const metaMileageYr = document.getElementById('meta-mileage-yr');
const metaModelName = document.getElementById('meta-model-name');
const benchmarksSection = document.getElementById('benchmarks-section');
const metricsTableBody = document.querySelector('#metrics-table tbody');
const importanceBars = document.getElementById('importance-bars');
const splitTabs = document.querySelectorAll('.split-tab');
const presetButtons = document.querySelectorAll('.preset-btn');

let allMetricsRows = [];

const PRESETS = {
  camry: {
    year: 2019,
    manufacturer: 'toyota',
    model: 'camry',
    type: 'sedan',
    size: 'mid-size',
    paint_color: 'silver',
    odometer: 65000,
    condition: 'good',
    cylinders: '4 cylinders',
    fuel: 'gas',
    transmission: 'automatic',
    drive: 'fwd',
    title_status: 'clean',
    state: 'ca',
    asking_price: 15500,
  },
  f150: {
    year: 2021,
    manufacturer: 'ford',
    model: 'f-150',
    type: 'truck',
    size: 'full-size',
    paint_color: 'white',
    odometer: 42000,
    condition: 'excellent',
    cylinders: '8 cylinders',
    fuel: 'gas',
    transmission: 'automatic',
    drive: '4wd',
    title_status: 'clean',
    state: 'tx',
    asking_price: 34000,
  },
  civic: {
    year: 2017,
    manufacturer: 'honda',
    model: 'civic',
    type: 'sedan',
    size: 'compact',
    paint_color: 'grey',
    odometer: 78000,
    condition: 'good',
    cylinders: '4 cylinders',
    fuel: 'gas',
    transmission: 'automatic',
    drive: 'fwd',
    title_status: 'clean',
    state: 'fl',
    asking_price: 18500,
  },
};

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

function resolveApiBase() {
  const params = new URLSearchParams(window.location.search);
  const override = params.get('api');
  if (override) {
    return override.replace(/\/$/, '');
  }
  const { hostname, port } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '8080') {
    return '/api';
  }
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return 'http://127.0.0.1:5000';
  }
  return 'http://localhost:5000';
}

const API_BASE = resolveApiBase();

async function loadHealthAndMeta() {
  try {
    const healthRes = await fetch(`${API_BASE}/health`);
    if (!healthRes.ok) {
      throw new Error('API unavailable');
    }
    const health = await healthRes.json();
    apiStatusText.textContent = health.artifacts_loaded ? 'API Online' : 'Model Not Loaded';
    apiStatus.classList.toggle('online', Boolean(health.artifacts_loaded));
    apiStatus.classList.toggle('offline', !health.artifacts_loaded);

    const metaRes = await fetch(`${API_BASE}/meta`);
    if (metaRes.ok) {
      const meta = await metaRes.json();
      if (Array.isArray(meta.metrics_table) && meta.metrics_table.length > 0) {
        allMetricsRows = meta.metrics_table;
        renderMetricsTable('all');
        benchmarksSection.classList.remove('hidden');
      }
      if (meta.feature_importances) {
        renderFeatureImportances(meta.feature_importances);
      }
    }
  } catch {
    apiStatusText.textContent = 'API Offline';
    apiStatus.classList.add('offline');
  }
}

function renderMetricsTable(splitFilter) {
  metricsTableBody.innerHTML = '';
  const rows =
    splitFilter === 'all'
      ? allMetricsRows
      : allMetricsRows.filter((row) => row.split === splitFilter);

  rows.forEach((row) => {
    const tr = document.createElement('tr');
    if (row.model === 'Random Forest') {
      tr.classList.add('best-row');
    }
    tr.innerHTML = `
      <td>${row.split}</td>
      <td>${row.model}</td>
      <td class="num">${currencyFormatter.format(row.mae)}</td>
      <td class="num">${currencyFormatter.format(row.rmse)}</td>
      <td class="num">${Number(row.r2).toFixed(4)}</td>
    `;
    metricsTableBody.appendChild(tr);
  });
}

function renderFeatureImportances(importances) {
  importanceBars.innerHTML = '';
  const entries = Object.entries(importances).slice(0, 9);
  if (entries.length === 0) return;

  const maxVal = Math.max(...entries.map(([, v]) => v), 0.01);
  entries.forEach(([name, value]) => {
    const pct = (value * 100).toFixed(1);
    const widthPct = Math.round((value / maxVal) * 100);
    const isNew = name === 'mileage_per_year';
    const row = document.createElement('div');
    row.className = 'imp-row';
    row.innerHTML = `
      <div class="imp-head">
        <span class="imp-name label-with-badge">
          ${name}
          ${isNew ? '<span class="new-badge new-badge-sm">New</span>' : ''}
        </span>
        <span class="imp-pct">${pct}%</span>
      </div>
      <div class="imp-track">
        <div class="imp-fill" style="width: ${widthPct}%"></div>
      </div>
    `;
    importanceBars.appendChild(row);
  });
}

function renderDealRating(deal) {
  if (!deal) {
    dealBox.classList.add('hidden');
    return;
  }

  dealBox.classList.remove('hidden');
  dealBadge.textContent = deal.label;
  dealBadge.className = 'deal-badge';

  if (deal.label === 'Good Deal') {
    dealBadge.classList.add('good');
  } else if (deal.label === 'Overpriced') {
    dealBadge.classList.add('overpriced');
  } else {
    dealBadge.classList.add('fair');
  }

  const absPct = Math.abs(deal.difference_pct).toFixed(1);
  const direction = deal.difference >= 0 ? 'above' : 'below';
  dealDetail.textContent = `Asking price (${currencyFormatter.format(
    deal.asking_price
  )}) is ${absPct}% ${direction} estimated fair market value.`;
}

splitTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    splitTabs.forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    renderMetricsTable(tab.dataset.split);
  });
});

presetButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = PRESETS[btn.dataset.preset];
    if (!preset) return;
    Object.entries(preset).forEach(([key, val]) => {
      const el = form.elements.namedItem(key);
      if (el) el.value = val;
    });
  });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  const formData = new FormData(form);
  const payload = Object.fromEntries(formData.entries());
  payload.year = Number(payload.year);
  payload.odometer = Number(payload.odometer);

  if (payload.asking_price) {
    payload.asking_price = Number(payload.asking_price);
  } else {
    delete payload.asking_price;
  }

  submitBtn.disabled = true;
  statusMessage.textContent = 'Running ensemble valuation...';

  try {
    const response = await fetch(`${API_BASE}/predict`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Prediction failed.');
    }

    predictedPrice.textContent = currencyFormatter.format(Number(data.predicted_price));
    priceRange.textContent = `20th - 80th percentile spread: ${currencyFormatter.format(
      data.price_low
    )} to ${currencyFormatter.format(data.price_high)}`;
    rangeLowLabel.textContent = currencyFormatter.format(data.price_low);
    rangeHighLabel.textContent = currencyFormatter.format(data.price_high);
    rangeBarWrap.classList.remove('hidden');

    metaCarAge.textContent = `${data.car_age} yrs`;
    metaMileageYr.textContent = `${numberFormatter.format(data.mileage_per_year)} mi/yr`;
    metaModelName.textContent = data.model_name || 'Random Forest';

    renderDealRating(data.deal_rating);
    statusMessage.textContent = 'Valuation completed using serialized Random Forest ensemble.';
  } catch (error) {
    statusMessage.textContent = error.message || 'Unable to reach prediction API.';
    predictedPrice.textContent = '--';
    priceRange.textContent = 'Submit vehicle details to generate valuation range.';
    rangeBarWrap.classList.add('hidden');
    dealBox.classList.add('hidden');
  } finally {
    submitBtn.disabled = false;
  }
});

loadHealthAndMeta();
