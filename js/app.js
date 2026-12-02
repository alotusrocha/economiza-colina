// =============================================================================
// Economiza Colina - Controlador Principal da Interface, Fluxo "Vi uma oferta",
// Comparador de Lista, Compartilhamento Viral e Painel Administrativo
// =============================================================================

let currentCategory = 'all';
let currentMarket = 'all';
let currentSource = 'all';
let searchQuery = '';
let currentSawOfferMode = 'photo'; // 'photo' | 'manual'
let currentAdminTab = 'review';    // 'review' | 'sources' | 'expired' | 'sponsor' | 'audit'
let currentTipPhotoDataUrl = null;
let currentTipRawOcrText = null;
let currentReportPhotoDataUrl = null;

document.addEventListener('DOMContentLoaded', () => {
  if (typeof CatalogEngine !== 'undefined') {
    CatalogEngine.initAndMigrate();
  }
  checkSharedLinkParameters();
  updateHeaderDate();
  updateAdminBadge();
  updateSourceFilterCounts();
  renderSupermarketChips();
  renderCategories();
  renderSponsoredHighlight();
  renderProducts();
  renderEncartesGallery();
  renderCommunityTips();
  setupEventListeners();
  trackPWAMode();
});

function checkSharedLinkParameters() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('ref') === 'share') {
      sessionStorage.setItem('economiza_arrived_from_share', '1');
    }
    const offerId = params.get('oferta');
    if (offerId) {
      setTimeout(() => openOfferDetailModal(offerId), 150);
    }
  } catch (e) { }
}

function trackPWAMode() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (isStandalone) {
    trackEvent('pwa_launch', { event_category: 'PWA', event_label: 'Standalone App Mode' });
  }
}

function updateHeaderDate() {
  const el = document.getElementById('topBarUpdateDate');
  if (el) {
    const now = new Date();
    const dateStr = new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      month: 'long',
      year: 'numeric'
    }).format(now);
    const cap = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
    el.textContent = `📍 Colina de Laranjeiras • ${cap}`;
  }
}

function updateAdminBadge() {
  const badge = document.getElementById('adminReviewBadge');
  if (!badge || typeof CatalogEngine === 'undefined') return;
  const revCount = CatalogEngine.state.reviewQueue.length;
  const divCount = CatalogEngine.state.offers.filter(o => o.hasOpenDivergence).length;
  const alertCount = CatalogEngine.state.collectionAlerts.length;
  const totalPending = revCount + divCount + alertCount;
  badge.textContent = totalPending;
  badge.style.display = totalPending > 0 ? 'inline-block' : 'none';
}

function trackEvent(eventName, params = {}) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, params);
  }
}

// =============================================================================
// 1. DESTAQUE PATROCINADO SEMANAL (SEÇÃO 7)
//    - Claramente identificado como "Patrocinado" com início e fim definidos.
//    - Segue a mesma validação e expiração das demais ofertas.
//    - Nunca altera a ordenação por menor preço da busca ou do comparador.
// =============================================================================

function renderSponsoredHighlight() {
  const container = document.getElementById('sponsoredHighlightContainer');
  if (!container || typeof CatalogEngine === 'undefined') return;

  const spData = CatalogEngine.getSponsoredHighlightForDisplay();
  if (!spData) {
    container.innerHTML = '';
    container.style.display = 'none';
    return;
  }

  container.style.display = 'block';
  CatalogEngine.recordSponsoredMetric('impressions');

  const { highlight, offer, product, branch, validityInfo } = spData;
  const channelBadge = offer.channel === 'app_exclusive'
    ? '📱 Exclusivo no App'
    : (offer.channel === 'online_delivery' ? '🚚 Preço Online / Entrega' : '🏪 Loja Física');

  container.innerHTML = `
    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); border: 1.5px solid #f59e0b; border-radius: 16px; padding: 14px 18px; color: white; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px; box-shadow: 0 4px 14px rgba(245, 158, 11, 0.15);">
      <div style="display: flex; align-items: center; gap: 14px; flex: 1; min-width: 260px;">
        <img src="${product.image}" alt="${product.standardName}" style="width: 56px; height: 56px; border-radius: 10px; object-fit: cover; border: 2px solid #f59e0b; background: white;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px;">
            <span style="background: #f59e0b; color: #000; font-size: 0.7rem; font-weight: 900; padding: 2px 8px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.5px;">
              ⭐ ${highlight.badgeText || 'Patrocinado'}
            </span>
            <span style="font-size: 0.74rem; color: #fcd34d; font-weight: 700;">
              ${branch.name}
            </span>
            <span style="font-size: 0.72rem; color: #94a3b8;">
              • ${channelBadge} • ${validityInfo.label}
            </span>
          </div>
          <div style="font-size: 1.02rem; font-weight: 800; color: #f8fafc;">
            ${product.standardName} <span style="font-size: 0.8rem; color: #94a3b8; font-weight: 600;">(${product.packaging})</span>
          </div>
          <div style="font-size: 0.75rem; color: #cbd5e1; margin-top: 2px;">
            Condição: <strong>${offer.conditionLabel || 'Preço normal'}</strong> • Período do destaque: ${CatalogEngine.formatDateBR(highlight.validFrom)} a ${CatalogEngine.formatDateBR(highlight.validUntil)}
          </div>
        </div>
      </div>

      <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
        <div style="text-align: right;">
          <div style="font-size: 0.7rem; color: #94a3b8;">Preço na filial</div>
          <div style="font-size: 1.35rem; font-weight: 900; color: #34d399;">${CatalogEngine.formatBRL(offer.price)}</div>
        </div>
        <div style="display: flex; gap: 6px;">
          <button onclick="CatalogEngine.recordSponsoredMetric('detailClicks'); openOfferDetailModal('${offer.id}')"
            style="background: #10b981; color: white; border: none; padding: 8px 12px; border-radius: 8px; font-weight: 800; font-size: 0.78rem; cursor: pointer;">
            🔍 Detalhes
          </button>
          <button onclick="CatalogEngine.recordSponsoredMetric('shareClicks'); openOfferDetailModal('${offer.id}', true)"
            style="background: #334155; color: white; border: 1px solid #475569; padding: 8px 10px; border-radius: 8px; font-weight: 700; font-size: 0.78rem; cursor: pointer;">
            📤 Compartilhar
          </button>
          <a href="${branch.mapsUrl || '#'}" target="_blank" rel="noopener"
            onclick="CatalogEngine.recordSponsoredMetric('directionsClicks')"
            style="background: #0284c7; color: white; text-decoration: none; padding: 8px 10px; border-radius: 8px; font-weight: 700; font-size: 0.78rem; display: flex; align-items: center;">
            🗺️ Como chegar
          </a>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 2. FILTROS DE FILIAIS, CATEGORIAS E ORIGEM
// =============================================================================

function renderSupermarketChips() {
  const container = document.getElementById('marketChipsContainer');
  if (!container) return;

  let html = `
    <button class="chip-market ${currentMarket === 'all' ? 'active' : ''}" onclick="filterByMarket('all')">
      Todas as Filiais
    </button>
  `;

  SUPERMARKETS.forEach(m => {
    html += `
      <button class="chip-market ${currentMarket === m.id ? 'active' : ''}" onclick="filterByMarket('${m.id}')">
        ${m.shortName || m.name} <span class="chip-badge">${m.badge}</span>
      </button>
    `;
  });

  container.innerHTML = html;
}

function updateSourceFilterCounts() {
  const totalCount = PRODUCTS.length;
  const encarteCount = PRODUCTS.filter(p => {
    const st = p.sourceType || (p.encarteId ? 'encarte' : 'scraper');
    return st === 'encarte' || st === 'community';
  }).length;
  const scraperCount = PRODUCTS.filter(p => (p.sourceType || (p.encarteId ? 'encarte' : 'scraper')) === 'scraper').length;
  const btnAll = document.getElementById('source-filter-all');
  const btnEncarte = document.getElementById('source-filter-encarte');
  const btnScraper = document.getElementById('source-filter-scraper');
  if (btnAll) btnAll.innerHTML = `Todas (${totalCount})`;
  if (btnEncarte) btnEncarte.innerHTML = `👤 Vizinhos & Encartes (${encarteCount})`;
  if (btnScraper) btnScraper.innerHTML = `🌐 Preço Online (${scraperCount})`;
}

function filterBySource(sourceType) {
  currentSource = sourceType;
  ['all', 'encarte', 'scraper'].forEach(s => {
    const btn = document.getElementById(`source-filter-${s}`);
    if (btn) {
      if (s === sourceType) {
        btn.classList.add('active');
        btn.style.background = '#0f172a';
        btn.style.color = 'white';
        btn.style.borderColor = '#0f172a';
      } else {
        btn.classList.remove('active');
        btn.style.background = '#f1f5f9';
        btn.style.color = '#475569';
        btn.style.borderColor = '#cbd5e1';
      }
    }
  });
  renderProducts();
}

function renderCategories() {
  const container = document.getElementById('categoriesBar');
  if (!container) return;

  let html = '';
  CATEGORIES.forEach(c => {
    html += `
      <button class="category-btn ${currentCategory === c.id ? 'active' : ''}" onclick="filterByCategory('${c.id}')">
        <span>${c.icon}</span> ${c.name}
      </button>
    `;
  });

  container.innerHTML = html;
}

const STOP_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'em', 'para', 'por', 'e', 'a', 'o', 'um', 'uma', 'kg', 'g', 'ml', 'l', 'un', 'unid', 'unidade']);

function normalizeString(str) {
  if (typeof CatalogEngine !== 'undefined') {
    return CatalogEngine.normalizeText(str);
  }
  return (str || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

function getMarketShortName(mInfo) {
  if (!mInfo) return 'Filial';
  if (mInfo.shortName) return mInfo.shortName;
  return mInfo.name.split('—')[0].trim();
}

function onSearchInput(val) {
  searchQuery = val || '';
  renderProducts();
}

// =============================================================================
// 3. RENDERIZAÇÃO DOS CARTÕES PÚBLICOS DE OFERTAS (SEÇÃO 5, 6 E 8)
//    - Mostra produto, embalagem, preço, filial, origem ("Visto por um vizinho",
//      "Encarte oficial", "Preço online"), data observada, validade e condições
//      ("Exclusivo no app", "Clube", "2 por R$ 10").
//    - Inclui "Como chegar" com endereço da filial.
//    - Inclui "Ainda está valendo", "Preço divergente" e "Compartilhar".
// =============================================================================

function renderProducts() {
  const container = document.getElementById('productsGrid');
  const countEl = document.getElementById('productCount');
  if (!container) return;

  if (typeof CatalogEngine !== 'undefined') {
    CatalogEngine.syncLegacyProductsView();
  }

  const normQuery = normalizeString(searchQuery);
  const rawTokens = normQuery.split(/\s+/).filter(t => t.length > 0);
  const mainTokens = rawTokens.filter(t => !STOP_WORDS.has(t));
  const queryTokens = mainTokens.length > 0 ? mainTokens : rawTokens;
  const isEggQuery = /\bovo\b/.test(normQuery);
  const queryHasCount = normQuery.match(/\b(12|20|30)\s*un\b/);

  let filtered = PRODUCTS.filter(product => {
    const matchesCategory = currentCategory === 'all' || product.category === currentCategory;
    const matchesMarket = currentMarket === 'all' ||
      product.prices[currentMarket] !== undefined ||
      (product.divergentBranches && product.divergentBranches[currentMarket] !== undefined);
    const pSource = product.sourceType || (product.encarteId ? 'encarte' : 'scraper');
    const matchesSource = currentSource === 'all' || pSource === currentSource || (currentSource === 'encarte' && pSource === 'community');

    let matchesSearch = true;
    if (queryTokens.length > 0) {
      const aliasesStr = (product.aliases || []).join(' ');
      const normName = normalizeString(product.name + ' ' + (product.packaging || '') + ' ' + aliasesStr);
      const normCategory = normalizeString(getCategoryName(product.category));

      // Enforce Egg Packaging & Variant separation when searching for "Ovo Dúzia" / "Ovo uma dúzia" vs 30 eggs
      if (isEggQuery && /\bovo\b/.test(normName) && queryHasCount) {
        const requestedCount = parseInt(queryHasCount[1], 10);
        if (product.quantity && Number(product.quantity) !== requestedCount) {
          return false;
        }
      }

      matchesSearch = queryTokens.every(token => normName.includes(token) || normCategory.includes(token));
    }

    return matchesCategory && matchesMarket && matchesSource && matchesSearch;
  });

  // Sort strictly by lowest valid price when searching so sponsored offers NEVER alter lowest-price ranking
  if (searchQuery.trim()) {
    filtered.sort((a, b) => {
      const minA = Object.values(a.prices).length ? Math.min(...Object.values(a.prices)) : 999999;
      const minB = Object.values(b.prices).length ? Math.min(...Object.values(b.prices)) : 999999;
      return minA - minB;
    });
  }

  if (countEl) {
    if (searchQuery.trim()) {
      countEl.textContent = `${filtered.length} ofertas vigentes para "${searchQuery.trim()}" (ordenadas pelo menor preço)`;
    } else {
      countEl.textContent = `${filtered.length} ofertas vigentes e validadas no bairro`;
    }
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 50px 20px; background: white; border-radius: 16px; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
        <div style="font-size: 3rem; margin-bottom: 12px;">🔍</div>
        <h3 style="font-size: 1.2rem; color: #0f172a; margin-bottom: 6px;">Nenhuma oferta vigente encontrada${searchQuery.trim() ? ` para "${searchQuery.trim()}"` : ''}</h3>
        <p style="color: #64748b; font-size: 0.9rem; margin-bottom: 16px;">Viu esse item no supermercado hoje? Fotografe a etiqueta ou cadastre o preço para ajudar os vizinhos!</p>
        <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
          <button onclick="openSawOfferModal('${searchQuery.trim().replace(/'/g, '')}')" style="background: #10b981; color: white; border: none; padding: 10px 20px; border-radius: 10px; font-weight: 800; cursor: pointer;">
            📸 Vi uma oferta deste produto
          </button>
          <button onclick="clearSearchFilters()" style="background: #0f172a; color: white; border: none; padding: 10px 20px; border-radius: 10px; font-weight: 700; cursor: pointer;">
            🔄 Limpar Filtros
          </button>
        </div>
      </div>
    `;
    return;
  }

  let html = '';
  filtered.forEach(product => {
    const priceEntries = Object.entries(product.prices || {});
    const sortedPrices = priceEntries.sort((a, b) => a[1] - b[1]);
    const hasValidPrices = sortedPrices.length > 0;

    const [lowestMarketId, lowestPrice] = hasValidPrices ? sortedPrices[0] : [product.offerMarketId, product.offerPrice];
    const lowestMarket = SUPERMARKETS.find(m => m.id === lowestMarketId) || SUPERMARKETS[0];
    const bestOfferObj = (product.offersMeta && product.offersMeta[lowestMarketId]) || null;
    const offerId = (bestOfferObj && bestOfferObj.id) || product.offerId || product.id;

    const avgPrice = hasValidPrices
      ? priceEntries.reduce((sum, [, val]) => sum + val, 0) / priceEntries.length
      : lowestPrice;
    const savingsPercent = hasValidPrices && avgPrice > lowestPrice
      ? Math.round(((avgPrice - lowestPrice) / avgPrice) * 100)
      : 0;

    const iconConfig = getProductIconConfig(product);

    // Clear origin badge ("Visto por um vizinho", "Encarte oficial", "Preço online")
    let sourceBadgeHTML = '';
    if (product.originBadgeLabel === '👤 Visto por um vizinho' || product.sourceType === 'community') {
      sourceBadgeHTML = `<span class="tag-encarte" style="background: #dcfce7; color: #166534; border: 1px solid #22c55e;">👤 Visto por um vizinho</span>`;
    } else if (product.originBadgeLabel === '📄 Encarte oficial' || product.sourceType === 'encarte') {
      sourceBadgeHTML = `<span class="tag-encarte" onclick="openEncarteModal(${product.encarteId || 1})" style="background: #fef3c7; color: #92400e; border: 1px solid #f59e0b; cursor: pointer;">📄 Encarte oficial</span>`;
    } else {
      sourceBadgeHTML = `<span class="tag-encarte" style="background: #e0f2fe; color: #0369a1; border: 1px solid #38bdf8;">🌐 Preço online</span>`;
    }

    // Channel & Condition badges shown alongside price
    const channelBadge = product.channel === 'app_exclusive'
      ? `<span style="background: #fae8ff; color: #86198f; font-size: 0.68rem; font-weight: 800; padding: 2px 6px; border-radius: 6px; border: 1px solid #e879f9;">📱 Exclusivo no app</span>`
      : (product.channel === 'online_delivery'
          ? `<span style="background: #e0f2fe; color: #075985; font-size: 0.68rem; font-weight: 700; padding: 2px 6px; border-radius: 6px;">🚚 Canal Online</span>`
          : `<span style="background: #ecfdf5; color: #065f46; font-size: 0.68rem; font-weight: 700; padding: 2px 6px; border-radius: 6px;">🏪 Loja física</span>`);

    const conditionBadge = product.conditionLabel && product.conditionLabel !== 'Preço normal'
      ? `<div style="font-size: 0.73rem; font-weight: 800; color: #b45309; background: #fef3c7; padding: 3px 8px; border-radius: 6px; margin-top: 4px; display: inline-block;">🏷️ ${product.conditionLabel}</div>`
      : '';

    const discountBadgeText = savingsPercent > 0 ? `🔥 -${savingsPercent}% Econ.` : `🏆 Oferta Vigente`;

    // Divergence warning banner if any branch has an open divergence on this product
    let divergenceAlertHTML = '';
    if (product.divergentBranches && Object.keys(product.divergentBranches).length > 0) {
      const divBranches = Object.keys(product.divergentBranches).map(bId => {
        const bm = SUPERMARKETS.find(m => m.id === bId);
        const divOff = product.divergentBranches[bId];
        const lastRep = divOff.divergenceReports && divOff.divergenceReports[0];
        return `${bm ? bm.shortName : bId} (relatado ${lastRep ? CatalogEngine.formatBRL(lastRep.reportedPrice) : ''})`;
      }).join(', ');
      divergenceAlertHTML = `
        <div style="background: #fef2f2; border: 1px solid #f87171; color: #991b1b; padding: 6px 10px; border-radius: 8px; font-size: 0.73rem; font-weight: 700; margin-bottom: 8px;">
          ⚠️ Preço divergente relatado em: <strong>${divBranches}</strong>. Suspenso do cálculo até revisão!
        </div>
      `;
    }

    html += `
      <div class="product-card" id="card-${product.id}">
        <div class="card-top-badges">
          <span class="tag-discount">${discountBadgeText}</span>
          ${sourceBadgeHTML}
        </div>

        <div class="product-icon-box" style="background: ${iconConfig.bg}; border-color: ${iconConfig.border}; cursor: pointer;" onclick="openOfferDetailModal('${offerId}')">
          <span class="product-icon-symbol">${iconConfig.icon}</span>
          <span class="product-icon-label" style="color: ${iconConfig.textColor};">${iconConfig.label}</span>
        </div>

        <div class="product-details">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px; margin-bottom: 6px;">
            <div class="product-category">${getCategoryName(product.category)} • <strong>${product.packaging || product.unit}</strong></div>
            <div style="font-size: 0.72rem; font-weight: 700; color: #059669; background: #d1fae5; padding: 2px 8px; border-radius: 12px;">
              🕒 ${product.validity}
            </div>
          </div>

          <h3 class="product-name" title="${product.name}" style="cursor: pointer;" onclick="openOfferDetailModal('${offerId}')">${product.name}</h3>

          ${divergenceAlertHTML}

          <div class="best-offer-box">
            <div class="best-offer-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px;">
              <span class="market-name-tag">
                🏆 ${lowestMarket.shortName || lowestMarket.name}
              </span>
              ${channelBadge}
            </div>
            <div style="display: flex; justify-content: space-between; align-items: baseline; margin-top: 4px;">
              <div class="best-price-value">${CatalogEngine.formatBRL(lowestPrice)}</div>
              <span class="unit-tag">por ${product.unit}</span>
            </div>
            ${conditionBadge}
            <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 6px; padding-top: 6px; border-top: 1px dashed rgba(16, 185, 129, 0.25); font-size: 0.72rem; color: #475569;">
              <span title="${lowestMarket.address || lowestMarket.location}">📍 ${lowestMarket.location}</span>
              <a href="${lowestMarket.mapsUrl || '#'}" target="_blank" rel="noopener" style="color: #0284c7; font-weight: 800; text-decoration: none;">🗺️ Como chegar</a>
            </div>
          </div>

          <!-- Tabela Comparativa entre Filiais -->
          <div class="price-comparison-box">
            <div class="comp-header">
              <span>Filiais com Preço Vigente</span>
              <span>Preço (${product.unit})</span>
            </div>
    `;

    if (sortedPrices.length > 0) {
      let displayPrices = sortedPrices;
      if (currentMarket !== 'all') {
        const selectedEntry = sortedPrices.find(([mId]) => mId === currentMarket);
        const otherEntries = sortedPrices.filter(([mId]) => mId !== currentMarket);
        if (selectedEntry) displayPrices = [selectedEntry, ...otherEntries];
      }

      displayPrices.forEach(([mId, price]) => {
        const mInfo = SUPERMARKETS.find(m => m.id === mId);
        const isLowest = mId === lowestMarketId;
        const isSelected = mId === currentMarket;
        const offMeta = product.offersMeta && product.offersMeta[mId];
        const chTag = offMeta && offMeta.channel === 'app_exclusive'
          ? '<span style="font-size: 0.62rem; background: #fae8ff; color: #86198f; padding: 1px 4px; border-radius: 4px; margin-left: 4px;">App</span>'
          : (offMeta && offMeta.channel === 'online_delivery'
              ? '<span style="font-size: 0.62rem; background: #e0f2fe; color: #0369a1; padding: 1px 4px; border-radius: 4px; margin-left: 4px;">Site</span>'
              : '<span style="font-size: 0.62rem; background: #dcfce7; color: #166534; padding: 1px 4px; border-radius: 4px; margin-left: 4px;">Loja</span>');

        html += `
          <div class="comp-row ${isSelected ? 'selected-market-row' : ''}" style="${isSelected ? 'background: rgba(0, 119, 182, 0.1); border-left: 3px solid #0077b6; padding-left: 6px;' : ''}">
            <span class="comp-market">
              ${mInfo ? getMarketShortName(mInfo) : mId}
              ${chTag}
              ${isLowest ? '<span style="font-size: 0.64rem; background: #10b981; color: white; padding: 1px 5px; border-radius: 4px; font-weight: 800; margin-left: 4px;">Menor</span>' : ''}
            </span>
            <span class="comp-price ${isLowest ? 'lowest' : ''}">${CatalogEngine.formatBRL(price)}</span>
          </div>
        `;
      });
    }

    const confCount = (bestOfferObj && bestOfferObj.confirmationsCount) || product.confirmationsCount || 0;

    html += `
          </div>

          <!-- Ações Comunitárias Obrigatórias: "Ainda está valendo", "Preço divergente" e "Compartilhar" -->
          <div class="community-vote-box" style="margin-top: 8px;">
            <div class="vote-box-header" style="margin-bottom: 6px;">
              <span style="font-size: 0.72rem; color: #64748b;">
                ${product.contributorName ? `👤 ${product.contributorName}` : '👤 Verificado no bairro'}
              </span>
              <button onclick="openOfferDetailModal('${offerId}')" style="background: transparent; border: none; color: #0284c7; font-size: 0.74rem; font-weight: 800; cursor: pointer; padding: 0;">
                📤 Compartilhar
              </button>
            </div>
            <div class="vote-buttons-row" style="display: flex; gap: 6px;">
              <button onclick="handleConfirmOfferCard('${offerId}')"
                title="Confirmar que esta oferta ainda está valendo na loja"
                style="flex: 1.15; background: #ecfdf5; border: 1px solid #10b981; color: #047857; padding: 6px 8px; border-radius: 8px; font-weight: 800; cursor: pointer; font-size: 0.74rem; display: flex; align-items: center; justify-content: center; gap: 4px;">
                👍 Ainda está valendo <span>(${confCount})</span>
              </button>
              <button onclick="openPriceReportModal('${product.id}', '${offerId}', '${lowestMarketId}')"
                title="Informar preço divergente e suspender este valor até revisão"
                style="flex: 1; background: #fef2f2; border: 1px solid #ef4444; color: #b91c1c; padding: 6px 8px; border-radius: 8px; font-weight: 800; cursor: pointer; font-size: 0.74rem; display: flex; align-items: center; justify-content: center; gap: 4px;">
                ⚠️ Preço divergente
              </button>
            </div>
          </div>

          <button class="btn-add-cart" onclick="cart.addItem('${product.id}');">
            🛒 Adicionar à Cesta
          </button>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

// =============================================================================
// 4. FLUXO MOBILE "VI UMA OFERTA" (FOTOGRAFAR ETIQUETA -> OCR -> CONFERIR / MANUAL)
// =============================================================================

function openSawOfferModal(prefillProductText = '', prefillBranchId = '') {
  const modal = document.getElementById('tipModal');
  if (!modal) return;

  // Reset form and show form view (hide post-publish share screen)
  const form = document.getElementById('tipForm');
  const shareScreen = document.getElementById('postPublishShareContainer');
  const tabs = document.getElementById('sawOfferModeTabs');
  if (form) {
    form.style.display = 'block';
    form.reset();
  }
  if (shareScreen) shareScreen.style.display = 'none';
  if (tabs) tabs.style.display = 'grid';

  clearTipPhoto();
  document.getElementById('tipSelectedProductId').value = '';

  // Auto-fill branch ONLY if user entered from a specific branch filter or offer context (never guessed!)
  const branchSelect = document.getElementById('tipMarket');
  const branchHint = document.getElementById('branchAutoFillHint');
  const targetBranch = prefillBranchId || (currentMarket !== 'all' ? currentMarket : '');
  if (branchSelect) {
    branchSelect.value = targetBranch;
    if (branchHint) {
      branchHint.textContent = targetBranch ? '(Preenchida a partir da filial selecionada)' : '';
    }
  }

  if (prefillProductText) {
    const textInput = document.getElementById('tipText');
    if (textInput) {
      textInput.value = prefillProductText;
      onSawOfferProductInput(prefillProductText);
    }
  }

  switchSawOfferMode('photo');
  modal.classList.add('active');
  modal.style.display = 'flex';
}

function openTipModal() {
  openSawOfferModal();
}

function closeTipModal() {
  const modal = document.getElementById('tipModal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = '';
  }
}

function switchSawOfferMode(mode) {
  currentSawOfferMode = mode;
  const tabPhoto = document.getElementById('tabModePhoto');
  const tabManual = document.getElementById('tabModeManual');
  const photoSection = document.getElementById('photoCaptureSection');
  const detailsBox = document.getElementById('sawOfferExtraDetails');

  if (mode === 'photo') {
    if (tabPhoto) {
      tabPhoto.style.background = '#059669';
      tabPhoto.style.color = 'white';
      tabPhoto.style.borderColor = '#059669';
    }
    if (tabManual) {
      tabManual.style.background = '#f1f5f9';
      tabManual.style.color = '#334155';
      tabManual.style.borderColor = '#cbd5e1';
    }
    if (photoSection) photoSection.style.display = 'block';
    if (detailsBox) detailsBox.open = true;
  } else {
    if (tabManual) {
      tabManual.style.background = '#0f172a';
      tabManual.style.color = 'white';
      tabManual.style.borderColor = '#0f172a';
    }
    if (tabPhoto) {
      tabPhoto.style.background = '#f1f5f9';
      tabPhoto.style.color = '#334155';
      tabPhoto.style.borderColor = '#cbd5e1';
    }
    if (photoSection) photoSection.style.display = 'none';
    if (detailsBox) detailsBox.open = false; // Manual flow keeps optional fields tucked in "Adicionar detalhes"
  }
}

async function handleTipPhotoSelect(e, sourceType) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async function (evt) {
    currentTipPhotoDataUrl = evt.target.result;
    await processPhotoWithOcrAndShowConfirmation(currentTipPhotoDataUrl, file.name, null, sourceType);
  };
  reader.readAsDataURL(file);
}

async function simulatePhotoLabelOcr(sampleImagePath, simulatedOcrText) {
  currentTipPhotoDataUrl = sampleImagePath;
  await processPhotoWithOcrAndShowConfirmation(sampleImagePath, sampleImagePath, simulatedOcrText, 'camera');
}

async function processPhotoWithOcrAndShowConfirmation(imageUrl, fileName, simulatedOcrText, sourceType) {
  const container = document.getElementById('photoPreviewContainer');
  const img = document.getElementById('photoPreviewImg');
  const badge = document.getElementById('photoPreviewBadge');
  const summary = document.getElementById('ocrExtractedSummary');

  if (container && img) {
    img.src = imageUrl;
    container.style.display = 'block';
  }

  if (typeof CatalogEngine === 'undefined') return;
  const ocrResult = await CatalogEngine.runLabelOcr({
    imageDataUrl: imageUrl,
    fileName,
    simulatedOcrText
  });

  currentTipRawOcrText = ocrResult.rawOcrText || '';

  // Populate editable confirmation screen fields (leaving blank any field that could not be safely read!)
  const textInput = document.getElementById('tipText');
  const prodIdInput = document.getElementById('tipSelectedProductId');
  const priceInput = document.getElementById('tipPrice');
  const clubPriceInput = document.getElementById('tipClubPrice');
  const unitInput = document.getElementById('tipUnit');
  const validInput = document.getElementById('tipValidUntil');
  const condSelect = document.getElementById('tipConditionType');
  const detailsBox = document.getElementById('sawOfferExtraDetails');

  if (textInput) textInput.value = ocrResult.productName || '';
  if (prodIdInput) prodIdInput.value = ocrResult.suggestedProduct ? ocrResult.suggestedProduct.id : '';
  if (unitInput) unitInput.value = ocrResult.packaging || '';
  if (validInput) validInput.value = ocrResult.validUntil || '';

  if (ocrResult.normalPrice !== null && priceInput) {
    priceInput.value = ocrResult.normalPrice.toFixed(2);
  } else if (ocrResult.clubPrice !== null && priceInput) {
    priceInput.value = ocrResult.clubPrice.toFixed(2);
  } else if (priceInput) {
    priceInput.value = '';
  }

  if (ocrResult.clubPrice !== null && ocrResult.normalPrice !== null && clubPriceInput) {
    clubPriceInput.value = ocrResult.clubPrice.toFixed(2);
    if (condSelect) condSelect.value = 'club';
  } else if (clubPriceInput) {
    clubPriceInput.value = '';
  }

  if (detailsBox) detailsBox.open = true;

  if (badge && summary) {
    if (ocrResult.legible) {
      badge.textContent = '📸 Etiqueta lida via OCR! Confira os dados antes de publicar:';
      badge.style.color = '#059669';
      const dualNote = (ocrResult.clubPrice && ocrResult.normalPrice)
        ? ` • 2 preços detectados: Clube ${CatalogEngine.formatBRL(ocrResult.clubPrice)} | Normal ${CatalogEngine.formatBRL(ocrResult.normalPrice)}`
        : '';
      summary.textContent = `${ocrResult.suggestedProduct ? '✓ Vinculado ao catálogo: ' + ocrResult.suggestedProduct.standardName : 'Item novo p/ revisão'}${dualNote}`;
    } else {
      badge.textContent = '⚠️ Leitura parcial da etiqueta — complete ou corrija os campos em branco abaixo:';
      badge.style.color = '#b45309';
      summary.textContent = 'Não adivinhamos valores ilegíveis. Você pode refazer a foto ou digitar apenas o campo que faltou.';
    }
  }
}

function clearTipPhoto() {
  currentTipPhotoDataUrl = null;
  currentTipRawOcrText = null;
  const container = document.getElementById('photoPreviewContainer');
  const img = document.getElementById('photoPreviewImg');
  const fileInput = document.getElementById('tipPhotoFile');
  const cameraInput = document.getElementById('tipPhotoCamera');

  if (fileInput) fileInput.value = '';
  if (cameraInput) cameraInput.value = '';
  if (img) img.src = '';
  if (container) container.style.display = 'none';
}

function onSawOfferProductInput(val) {
  const dropdown = document.getElementById('catalogSuggestionsDropdown');
  const prodIdInput = document.getElementById('tipSelectedProductId');
  if (prodIdInput) prodIdInput.value = '';
  if (!dropdown || typeof CatalogEngine === 'undefined') return;

  if (!val || val.trim().length < 2) {
    dropdown.style.display = 'none';
    return;
  }

  const suggestions = CatalogEngine.suggestCatalogProducts(val, 5);
  if (suggestions.length === 0) {
    dropdown.style.display = 'block';
    dropdown.innerHTML = `
      <div style="padding: 8px 12px; font-size: 0.76rem; color: #b45309; background: #fffbeb;">
        ℹ️ Produto ainda não está no catálogo padronizado. Você pode enviar mesmo assim e ele irá para revisão rápida!
      </div>
    `;
    return;
  }

  dropdown.style.display = 'block';
  dropdown.innerHTML = suggestions.map(({ product }) => `
    <div onclick="selectSuggestedCatalogProduct('${product.id}')"
      style="padding: 8px 12px; border-bottom: 1px solid #f1f5f9; cursor: pointer; display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem;">
      <div>
        <strong style="color: #0f172a;">${product.standardName}</strong>
        <span style="color: #64748b; font-size: 0.74rem; margin-left: 6px;">(${product.packaging})</span>
      </div>
      <span style="font-size: 0.7rem; background: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 6px; font-weight: 700;">Catálogo</span>
    </div>
  `).join('');
}

function selectSuggestedCatalogProduct(productId) {
  if (typeof CatalogEngine === 'undefined') return;
  const prod = CatalogEngine.state.products.find(p => p.id === productId);
  if (!prod) return;

  document.getElementById('tipSelectedProductId').value = prod.id;
  document.getElementById('tipText').value = prod.standardName;
  document.getElementById('tipUnit').value = prod.packaging || prod.unit;
  const dropdown = document.getElementById('catalogSuggestionsDropdown');
  if (dropdown) dropdown.style.display = 'none';
}

function submitCommunityTip(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (typeof CatalogEngine === 'undefined') return;

  const branchId = document.getElementById('tipMarket').value;
  const productId = document.getElementById('tipSelectedProductId').value || null;
  const productText = document.getElementById('tipText').value.trim();
  const normalPrice = document.getElementById('tipPrice').value;
  const clubPrice = document.getElementById('tipClubPrice').value;
  const packaging = document.getElementById('tipUnit').value.trim();
  const validUntil = document.getElementById('tipValidUntil').value;
  const conditionType = document.getElementById('tipConditionType').value;
  const channel = document.getElementById('tipChannel').value;
  const nickname = document.getElementById('tipAuthor').value.trim();
  const consentToCredit = document.getElementById('tipConsentCredit').checked;
  const humanConfirmed = document.getElementById('tipHumanConfirmed').checked;

  const conditionLabelMap = {
    normal: 'Preço normal',
    club: 'Preço no Clube / Cartão',
    multi_buy: '2 por R$ 10,00',
    min_qty: 'Atacado (a partir de 3 un.)'
  };

  const result = CatalogEngine.submitCommunityOffer({
    productId,
    productText,
    packaging,
    branchId,
    normalPrice,
    clubPrice: clubPrice || null,
    clubConditionLabel: clubPrice ? 'Preço no Clube / Cartão' : null,
    channel,
    conditionType,
    conditionLabel: conditionLabelMap[conditionType] || 'Preço normal',
    minQuantity: conditionType === 'multi_buy' ? 2 : (conditionType === 'min_qty' ? 3 : 1),
    validUntil: validUntil || null,
    photoUrl: currentTipPhotoDataUrl || null,
    rawOcrText: currentTipRawOcrText || null,
    nickname,
    consentToCredit,
    humanConfirmed,
    fromPhotoFlow: currentSawOfferMode === 'photo'
  });

  if (!result.ok) {
    if (window.cart && window.cart.showToast) window.cart.showToast(`⚠️ ${result.error}`);
    return;
  }

  // Save to community mural if published
  if (result.status === 'published' && result.offer) {
    const branchObj = SUPERMARKETS.find(b => b.id === branchId) || SUPERMARKETS[0];
    const realTips = getRealCommunityTips();
    realTips.unshift({
      author: `${result.offer.contributorName} (${branchObj.shortName || branchObj.name})`,
      market: branchObj.name,
      text: `${result.product.standardName} por ${CatalogEngine.formatBRL(result.offer.price)}`,
      photoUrl: currentTipPhotoDataUrl || null,
      time: CatalogEngine.formatDateTimeBR(result.offer.observedAt),
      offerId: result.offer.id
    });
    localStorage.setItem('economiza_colina_real_tips', JSON.stringify(realTips));
  }

  updateAdminBadge();
  updateSourceFilterCounts();
  renderCommunityTips();
  renderProducts();
  renderPostPublishShareScreen(result);
}

function renderPostPublishShareScreen(result) {
  const form = document.getElementById('tipForm');
  const tabs = document.getElementById('sawOfferModeTabs');
  const shareScreen = document.getElementById('postPublishShareContainer');
  if (!shareScreen) return;

  if (form) form.style.display = 'none';
  if (tabs) tabs.style.display = 'none';
  shareScreen.style.display = 'block';

  if (result.status === 'pending_review') {
    shareScreen.innerHTML = `
      <div style="background: #fffbeb; border: 1.5px solid #f59e0b; border-radius: 14px; padding: 20px; color: #78350f;">
        <div style="font-size: 2.5rem; margin-bottom: 8px;">⏳</div>
        <h3 style="font-size: 1.15rem; font-weight: 800; margin-bottom: 6px;">Contribuição enviada para revisão rápida!</h3>
        <p style="font-size: 0.86rem; line-height: 1.4; margin-bottom: 14px;">
          ${result.message}
        </p>
        <div style="display: flex; gap: 8px; justify-content: center;">
          <button onclick="closeTipModal(); openAdminPanelModal();" style="background: #0f172a; color: #38bdf8; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 800; cursor: pointer;">
            ⚙️ Ver na Fila de Revisão
          </button>
          <button onclick="closeTipModal()" style="background: #e2e8f0; color: #334155; border: none; padding: 10px 16px; border-radius: 8px; font-weight: 700; cursor: pointer;">
            Fechar
          </button>
        </div>
      </div>
    `;
    return;
  }

  const offer = result.offer;
  const product = result.product;
  const branch = SUPERMARKETS.find(b => b.id === offer.branchId) || SUPERMARKETS[0];
  const valInfo = CatalogEngine.evaluateOfferValidity(offer);
  const directLink = `${window.location.origin}${window.location.pathname}?oferta=${encodeURIComponent(offer.id)}&ref=share`;

  shareScreen.innerHTML = `
    <div style="background: #ecfdf5; border: 1.5px solid #10b981; border-radius: 14px; padding: 16px; margin-bottom: 14px;">
      <div style="font-size: 1.8rem; margin-bottom: 4px;">🎉</div>
      <h3 style="font-size: 1.1rem; font-weight: 900; color: #065f46;">
        Oferta publicada. Ajude um vizinho a encontrá-la.
      </h3>
      <p style="font-size: 0.8rem; color: #047857; margin-top: 2px;">
        Crédito exibido: <strong>${offer.contributorName}</strong>
      </p>
    </div>

    <!-- Cartão Visual da Oferta Compartilhável -->
    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); border: 2px solid #34d399; border-radius: 16px; padding: 18px; color: white; text-align: left; margin-bottom: 14px;">
      <div style="font-size: 0.72rem; font-weight: 800; color: #34d399; text-transform: uppercase; letter-spacing: 0.5px;">
        🛒 Economiza Colina • ${offer.contributorName}
      </div>
      <div style="font-size: 1.15rem; font-weight: 800; margin-top: 4px;">
        ${product.standardName} <span style="font-size: 0.85rem; color: #94a3b8;">(${product.packaging})</span>
      </div>
      <div style="font-size: 1.7rem; font-weight: 900; color: #34d399; margin: 8px 0;">
        ${CatalogEngine.formatBRL(offer.price)}
      </div>
      <div style="font-size: 0.8rem; color: #e2e8f0; display: flex; flex-direction: column; gap: 4px;">
        <div>🏪 <strong>Filial:</strong> ${branch.name}</div>
        <div>🏷️ <strong>Condição:</strong> ${offer.conditionLabel || 'Preço normal'}</div>
        <div>📅 <strong>Visto em:</strong> ${CatalogEngine.formatDateBR(offer.observedAt)} • ${valInfo.label}</div>
      </div>
    </div>

    <div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 8px; margin-bottom: 10px;">
      <button onclick="shareSingleOfferWhatsApp('${offer.id}')"
        style="background: #25d366; color: white; border: none; padding: 12px; border-radius: 10px; font-weight: 800; font-size: 0.88rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
        📲 Compartilhar no WhatsApp
      </button>
      <button onclick="copyOfferDirectLink('${offer.id}')"
        style="background: #0f172a; color: white; border: 1px solid #334155; padding: 12px; border-radius: 10px; font-weight: 800; font-size: 0.86rem; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
        🔗 Copiar link
      </button>
    </div>

    <input type="text" readonly value="${directLink}" onclick="this.select()"
      style="width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.74rem; color: #475569; background: #f8fafc; margin-bottom: 10px;">

    <button onclick="closeTipModal()" style="background: #e2e8f0; color: #334155; border: none; padding: 9px 18px; border-radius: 8px; font-weight: 700; cursor: pointer; width: 100%;">
      Concluir e Voltar às Ofertas
    </button>
  `;
}

// =============================================================================
// 5. DETALHE DA OFERTA, COMPARTILHAMENTO E AVISO DE OFERTA VENCIDA (SEÇÃO 8 E 9)
// =============================================================================

function openOfferDetailModal(offerId) {
  if (typeof CatalogEngine === 'undefined') return;
  const offer = CatalogEngine.state.offers.find(o => o.id === offerId) ||
    CatalogEngine.state.offers.find(o => o.productId === offerId);
  if (!offer) return;

  const product = CatalogEngine.state.products.find(p => p.id === offer.productId);
  const branch = SUPERMARKETS.find(b => b.id === offer.branchId) || SUPERMARKETS[0];
  const valInfo = CatalogEngine.evaluateOfferValidity(offer);
  const directLink = `${window.location.origin}${window.location.pathname}?oferta=${encodeURIComponent(offer.id)}&ref=share`;

  const modal = document.getElementById('offerDetailModal');
  const body = document.getElementById('offerDetailModalBody');
  if (!modal || !body || !product) return;

  let expiredBannerHTML = '';
  if (valInfo.isExpired) {
    // Suggest active valid offers from the SAME branch! (Seção 8 e 9)
    const sameBranchSuggestions = CatalogEngine.getActiveOffers().filter(o => o.branchId === offer.branchId && o.id !== offer.id).slice(0, 3);
    const suggestionsListHTML = sameBranchSuggestions.length > 0
      ? sameBranchSuggestions.map(sOff => {
          const sProd = CatalogEngine.state.products.find(p => p.id === sOff.productId);
          return `
            <div onclick="openOfferDetailModal('${sOff.id}')" style="display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; background: white; border-radius: 8px; border: 1px solid #fca5a5; margin-top: 6px; cursor: pointer;">
              <span style="font-weight: 700; font-size: 0.82rem; color: #0f172a;">${sProd ? sProd.standardName : sOff.productId}</span>
              <strong style="color: #059669; font-size: 0.88rem;">${CatalogEngine.formatBRL(sOff.price)}</strong>
            </div>
          `;
        }).join('')
      : `<div style="font-size: 0.78rem; color: #7f1d1d; margin-top: 4px;">Nenhuma outra oferta ativa cadastrada para esta filial no momento.</div>`;

    expiredBannerHTML = `
      <div style="background: #fef2f2; border: 2px solid #ef4444; border-radius: 12px; padding: 14px; margin-bottom: 14px; color: #991b1b;">
        <div style="font-weight: 900; font-size: 1rem; display: flex; align-items: center; gap: 6px;">
          ⚠️ Oferta vencida
        </div>
        <div style="font-size: 0.8rem; margin-top: 3px;">
          ${valInfo.label}. Confira abaixo ofertas vigentes na mesma filial (<strong>${branch.name}</strong>):
        </div>
        <div style="margin-top: 8px;">
          ${suggestionsListHTML}
        </div>
      </div>
    `;
  }

  body.innerHTML = `
    ${expiredBannerHTML}

    <div style="background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); border: 2px solid ${valInfo.isExpired ? '#ef4444' : '#34d399'}; border-radius: 16px; padding: 18px; color: white; margin-bottom: 14px;">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
        <span style="font-size: 0.74rem; font-weight: 800; color: #34d399;">
          ${offer.contributorName || 'Enviada por um vizinho'}
        </span>
        <span style="font-size: 0.72rem; background: rgba(255,255,255,0.1); padding: 2px 8px; border-radius: 10px;">
          ${valInfo.label}
        </span>
      </div>

      <h3 style="font-size: 1.2rem; font-weight: 800; color: white; margin-bottom: 4px;">
        ${product.standardName} <span style="font-size: 0.86rem; color: #94a3b8;">(${product.packaging})</span>
      </h3>

      <div style="font-size: 1.85rem; font-weight: 900; color: ${valInfo.isExpired ? '#fca5a5' : '#34d399'}; margin: 8px 0;">
        ${CatalogEngine.formatBRL(offer.price)}
      </div>

      <div style="font-size: 0.82rem; color: #cbd5e1; display: flex; flex-direction: column; gap: 5px;">
        <div>🏪 <strong>Filial:</strong> ${branch.name}</div>
        <div>📍 <strong>Endereço:</strong> ${branch.address || branch.location}</div>
        <div>🏷️ <strong>Condição:</strong> ${offer.conditionLabel || 'Preço normal'}</div>
        <div>📅 <strong>Data da observação:</strong> ${CatalogEngine.formatDateBR(offer.observedAt)}</div>
      </div>

      <div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid #334155; display: flex; justify-content: space-between; align-items: center;">
        <a href="${branch.mapsUrl || '#'}" target="_blank" rel="noopener" style="color: #38bdf8; font-weight: 800; font-size: 0.82rem; text-decoration: none;">
          🗺️ Como chegar à filial
        </a>
        <span style="font-size: 0.76rem; color: #94a3b8;">👍 ${offer.confirmationsCount || 0} confirmações</span>
      </div>
    </div>

    <!-- Ações sempre visíveis na página da oferta: "Ainda está valendo" e "Vi uma oferta" (Seção 8) -->
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px;">
      <button onclick="handleConfirmOfferCard('${offer.id}'); openOfferDetailModal('${offer.id}');"
        style="background: #ecfdf5; border: 1.5px solid #10b981; color: #047857; padding: 10px; border-radius: 10px; font-weight: 800; font-size: 0.84rem; cursor: pointer;">
        👍 Ainda está valendo
      </button>
      <button onclick="closeOfferDetailModal(); openSawOfferModal('${product.standardName.replace(/'/g, '')}', '${branch.id}');"
        style="background: #10b981; border: none; color: white; padding: 10px; border-radius: 10px; font-weight: 800; font-size: 0.84rem; cursor: pointer;">
        📸 Vi uma oferta
      </button>
    </div>

    <div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 8px;">
      <button onclick="shareSingleOfferWhatsApp('${offer.id}')"
        style="background: #25d366; color: white; border: none; padding: 11px; border-radius: 10px; font-weight: 800; font-size: 0.85rem; cursor: pointer;">
        📲 Compartilhar no WhatsApp
      </button>
      <button onclick="copyOfferDirectLink('${offer.id}')"
        style="background: #0f172a; color: white; border: none; padding: 11px; border-radius: 10px; font-weight: 800; font-size: 0.85rem; cursor: pointer;">
        🔗 Copiar link direto
      </button>
    </div>
  `;

  modal.classList.add('active');
  modal.style.display = 'flex';
}

function closeOfferDetailModal() {
  const modal = document.getElementById('offerDetailModal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = '';
  }
}

function shareSingleOfferWhatsApp(offerId) {
  if (typeof CatalogEngine === 'undefined') return;
  const offer = CatalogEngine.state.offers.find(o => o.id === offerId);
  if (!offer) return;
  const product = CatalogEngine.state.products.find(p => p.id === offer.productId);
  const branch = SUPERMARKETS.find(b => b.id === offer.branchId) || SUPERMARKETS[0];
  const valInfo = CatalogEngine.evaluateOfferValidity(offer);
  const directLink = `${window.location.origin}${window.location.pathname}?oferta=${encodeURIComponent(offer.id)}&ref=share`;

  CatalogEngine.state.communityMetrics.shareClicks += 1;
  CatalogEngine.saveState();

  const text = [
    `🏷️ *OFERTA EM COLINA DE LARANJEIRAS*`,
    `🛒 *Produto:* ${product ? product.standardName : ''} (${product ? product.packaging : ''})`,
    `💰 *Preço:* ${CatalogEngine.formatBRL(offer.price)}`,
    `🏪 *Filial:* ${branch.name}`,
    `📌 *Condição:* ${offer.conditionLabel || 'Preço normal'}`,
    `📅 *Observado em:* ${CatalogEngine.formatDateBR(offer.observedAt)} (${valInfo.label})`,
    `👤 *Origem:* ${offer.contributorName || 'Enviada por um vizinho'}`,
    ``,
    `🔗 Confira a oferta direta: ${directLink}`
  ].join('\n');

  window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
}

function copyOfferDirectLink(offerId) {
  const directLink = `${window.location.origin}${window.location.pathname}?oferta=${encodeURIComponent(offerId)}&ref=share`;
  if (typeof CatalogEngine !== 'undefined') {
    CatalogEngine.state.communityMetrics.shareClicks += 1;
    CatalogEngine.saveState();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(directLink).then(() => {
      if (window.cart && window.cart.showToast) window.cart.showToast('🔗 Link direto da oferta copiado!');
    });
  } else {
    if (window.cart && window.cart.showToast) window.cart.showToast(`🔗 Link: ${directLink}`);
  }
}

// =============================================================================
// 6. CONFIRMAÇÃO ("AINDA ESTÁ VALENDO") E RELATO DE "PREÇO DIVERGENTE"
// =============================================================================

function handleConfirmOfferCard(offerId) {
  if (typeof CatalogEngine === 'undefined') return;
  const res = CatalogEngine.confirmOfferStillValid(offerId, { isAdmin: false });
  if (res.ok) {
    renderProducts();
    if (window.cart && window.cart.showToast) {
      window.cart.showToast('👍 Confirmado! Sua observação "Ainda está valendo" foi registrada com data de hoje.');
    }
  }
}

function openPriceReportModal(productId, offerId, prefillBranchId) {
  if (typeof CatalogEngine === 'undefined') return;
  const product = CatalogEngine.state.products.find(p => p.id === productId) || PRODUCTS.find(p => p.id === productId);
  if (!product) return;

  const targetBranchId = prefillBranchId || product.offerMarketId || 'extrabom';
  const offer = CatalogEngine.state.offers.find(o => o.id === offerId) ||
    CatalogEngine.state.offers.find(o => o.productId === productId && o.branchId === targetBranchId && o.status === 'published');

  const modal = document.getElementById('priceReportModal');
  const body = document.getElementById('priceReportModalBody');
  if (!modal || !body) return;

  const branchObj = SUPERMARKETS.find(m => m.id === targetBranchId) || SUPERMARKETS[0];
  const currentPrice = offer ? offer.price : (product.offerPrice || 0);

  body.innerHTML = `
    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px; padding: 12px; margin-bottom: 14px;">
      <div style="font-size: 0.76rem; font-weight: 800; color: #991b1b; text-transform: uppercase;">Produto e Filial Selecionados</div>
      <div style="font-size: 1rem; font-weight: 800; color: #0f172a; margin-top: 2px;">${product.standardName || product.name}</div>
      <div style="font-size: 0.82rem; color: #475569; margin-top: 2px;">
        🏪 Filial: <strong>${branchObj.name}</strong> • Preço exibido: <strong>${CatalogEngine.formatBRL(currentPrice)}</strong>
      </div>
    </div>

    <form onsubmit="submitPriceReport(event, '${offer ? offer.id : ''}', '${productId}', '${targetBranchId}')" style="display: flex; flex-direction: column; gap: 12px;">
      <div>
        <label style="font-size: 0.84rem; font-weight: 800; color: #0f172a; display: block; margin-bottom: 4px;">
          Qual valor você encontrou na prateleira desta filial? (R$): *
        </label>
        <input type="number" step="0.01" min="0.01" id="reportRealPriceInput" placeholder="Ex: 11.99" required
          style="width: 100%; padding: 10px 12px; border-radius: 8px; border: 1.5px solid #ef4444; font-size: 1.1rem; font-weight: 800; color: #991b1b; background: #fff5f5;">
      </div>

      <div>
        <label style="font-size: 0.8rem; font-weight: 700; color: #334155; display: block; margin-bottom: 6px;">
          📸 Foto da etiqueta divergente (Opcional):
        </label>
        <input type="file" id="reportPhotoFile" accept="image/*" onchange="handleReportPhotoSelect(event, 'gallery')" style="display: none;">
        <button type="button" onclick="document.getElementById('reportPhotoFile').click()"
          style="width: 100%; background: #f8fafc; border: 1.5px dashed #cbd5e1; color: #334155; padding: 8px; border-radius: 8px; font-weight: 700; font-size: 0.8rem; cursor: pointer;">
          📷 Anexar Foto da Etiqueta (Opcional)
        </button>
        <div id="reportPhotoPreviewContainer" style="display: none; margin-top: 8px; text-align: center;">
          <img id="reportPhotoPreviewImg" src="" alt="Foto divergência" style="max-height: 90px; border-radius: 6px;">
        </div>
      </div>

      <div style="background: #fffbeb; border: 1px solid #fcd34d; padding: 10px; border-radius: 8px; font-size: 0.76rem; color: #92400e;">
        ⚠️ <strong>Proteção do Comparador:</strong> Ao enviar este relato, o preço divergente será <strong>suspenso imediatamente do cálculo da cesta</strong> e encaminhado para revisão no painel.
      </div>

      <div style="display: flex; gap: 8px;">
        <button type="button" onclick="closePriceReportModal()" style="flex: 1; background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; padding: 11px; border-radius: 10px; font-weight: 700; cursor: pointer;">
          Cancelar
        </button>
        <button type="submit" style="flex: 1.6; background: #ef4444; color: white; border: none; padding: 11px; border-radius: 10px; font-weight: 800; cursor: pointer;">
          ⚠️ Suspender Preço e Enviar
        </button>
      </div>
    </form>
  `;

  modal.classList.add('active');
  modal.style.display = 'flex';
}

function handleReportPhotoSelect(e) {
  const file = e.target.files && e.target.files[0];
  const container = document.getElementById('reportPhotoPreviewContainer');
  const img = document.getElementById('reportPhotoPreviewImg');
  if (file && container && img) {
    const reader = new FileReader();
    reader.onload = function (evt) {
      currentReportPhotoDataUrl = evt.target.result;
      img.src = currentReportPhotoDataUrl;
      container.style.display = 'block';
    };
    reader.readAsDataURL(file);
  }
}

function closePriceReportModal() {
  currentReportPhotoDataUrl = null;
  const modal = document.getElementById('priceReportModal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = 'none';
  }
}

function submitPriceReport(event, offerId, productId, branchId) {
  event.preventDefault();
  if (typeof CatalogEngine === 'undefined') return;

  const priceInput = document.getElementById('reportRealPriceInput');
  const newPrice = priceInput ? priceInput.value : '';

  let targetOfferId = offerId;
  if (!targetOfferId) {
    const found = CatalogEngine.state.offers.find(o => o.productId === productId && o.branchId === branchId);
    if (found) targetOfferId = found.id;
  }

  const res = CatalogEngine.reportOfferDivergence(targetOfferId, {
    reportedPrice: newPrice,
    photoUrl: currentReportPhotoDataUrl || null,
    author: 'Morador na Loja'
  });

  if (!res.ok) {
    if (window.cart && window.cart.showToast) window.cart.showToast(`⚠️ ${res.error}`);
    return;
  }

  closePriceReportModal();
  updateAdminBadge();
  renderProducts();
  if (window.cart && window.cart.showToast) {
    window.cart.showToast(res.message);
  }
}

// =============================================================================
// 7. PAINEL ADMINISTRATIVO (SEÇÃO 1, 2, 4, 5 E 7)
//    - Fila de Revisão (incluindo Extrabom Loja 66 Campanha 7785) & Divergências
//    - Ações "Corrigir" (salvamento único), "Confirmar preço" e "Ocultar"
//    - Coleta Automática por Filial & Agendador 2x por semana + "Coletar agora"
//    - Revisão Semanal de Ofertas Vencidas
//    - Destaque Patrocinado Semanal & Métricas Agregadas da Comunidade
//    - Histórico de Auditoria
// =============================================================================

function openAdminPanelModal(initialTab = null) {
  if (initialTab) currentAdminTab = initialTab;
  const modal = document.getElementById('adminPanelModal');
  if (!modal) return;
  renderAdminPanel();
  modal.classList.add('active');
  modal.style.display = 'flex';
}

function closeAdminPanelModal() {
  const modal = document.getElementById('adminPanelModal');
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = '';
  }
}

function switchAdminTab(tab) {
  currentAdminTab = tab;
  renderAdminPanel();
}

function renderAdminPanel() {
  const body = document.getElementById('adminPanelModalBody');
  if (!body || typeof CatalogEngine === 'undefined') return;

  const st = CatalogEngine.state;
  const divergentOffers = st.offers.filter(o => o.hasOpenDivergence);
  const expiredOffers = CatalogEngine.listRecentlyExpiredOffers();
  const auditEntries = [];
  st.offers.forEach(o => {
    (o.auditHistory || []).forEach(a => auditEntries.push({ ...a, offerId: o.id, productId: o.productId, branchId: o.branchId }));
  });
  auditEntries.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  const tabsHtml = `
    <div style="display: flex; gap: 8px; flex-wrap: wrap; border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 16px;">
      <button onclick="switchAdminTab('review')" style="padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 0.82rem; cursor: pointer; border: none; background: ${currentAdminTab === 'review' ? '#0f172a' : '#f1f5f9'}; color: ${currentAdminTab === 'review' ? 'white' : '#334155'};">
        📋 Revisão & Divergências (${st.reviewQueue.length + divergentOffers.length})
      </button>
      <button onclick="switchAdminTab('sources')" style="padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 0.82rem; cursor: pointer; border: none; background: ${currentAdminTab === 'sources' ? '#0f172a' : '#f1f5f9'}; color: ${currentAdminTab === 'sources' ? 'white' : '#334155'};">
        🔄 Coleta & Fontes do Piloto (${st.branchSources.length})
      </button>
      <button onclick="switchAdminTab('expired')" style="padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 0.82rem; cursor: pointer; border: none; background: ${currentAdminTab === 'expired' ? '#0f172a' : '#f1f5f9'}; color: ${currentAdminTab === 'expired' ? 'white' : '#334155'};">
        🕒 Revisão Semanal Vencidas (${expiredOffers.length})
      </button>
      <button onclick="switchAdminTab('sponsor')" style="padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 0.82rem; cursor: pointer; border: none; background: ${currentAdminTab === 'sponsor' ? '#0f172a' : '#f1f5f9'}; color: ${currentAdminTab === 'sponsor' ? 'white' : '#334155'};">
        ⭐ Patrocínio & Métricas Comunidade
      </button>
      <button onclick="switchAdminTab('audit')" style="padding: 8px 14px; border-radius: 8px; font-weight: 800; font-size: 0.82rem; cursor: pointer; border: none; background: ${currentAdminTab === 'audit' ? '#0f172a' : '#f1f5f9'}; color: ${currentAdminTab === 'audit' ? 'white' : '#334155'};">
        📜 Histórico & Correções (${auditEntries.length})
      </button>
    </div>
  `;

  let contentHtml = '';

  if (currentAdminTab === 'review') {
    // 1. Open Divergences + Search Offer to Correct/Hide
    contentHtml += `
      <div style="margin-bottom: 20px;">
        <h3 style="font-size: 1.05rem; font-weight: 800; color: #991b1b; margin-bottom: 8px;">
          ⚠️ 1. Divergências de Preço Relatadas por Moradores (${divergentOffers.length})
        </h3>
        ${divergentOffers.length === 0 ? `<div style="padding: 12px; background: #f8fafc; border-radius: 8px; font-size: 0.84rem; color: #64748b;">Nenhuma divergência em aberto no momento.</div>` : ''}
        ${divergentOffers.map(off => {
          const prod = st.products.find(p => p.id === off.productId);
          const branch = SUPERMARKETS.find(b => b.id === off.branchId) || { name: off.branchId };
          const rep = (off.divergenceReports && off.divergenceReports[0]) || {};
          return renderAdminOfferEditorCard(off, prod, branch, rep);
        }).join('')}
      </div>

      <div style="margin-bottom: 20px;">
        <h3 style="font-size: 1.05rem; font-weight: 800; color: #0f172a; margin-bottom: 8px;">
          📋 2. Fila de Revisão de Coleta & Sugestões da Comunidade (${st.reviewQueue.length})
        </h3>
        <p style="font-size: 0.8rem; color: #475569; margin-bottom: 10px;">
          Inclui os itens extraídos por leitura de imagem do folheto oficial <strong>Extrabom Loja 66 (Campanha 7785)</strong> (retidos para revisão devido à leitura por imagem e ao rodapé impresso citar <em>"Serra Centro, Serra Dourada e Feu Rosa"</em>) e produtos novos sugeridos por vizinhos.
        </p>
        ${st.reviewQueue.slice(0, 25).map(rev => {
          const branch = SUPERMARKETS.find(b => b.id === rev.branchId) || { name: rev.branchId };
          return `
            <div style="background: white; border: 1.5px solid #cbd5e1; border-radius: 12px; padding: 14px; margin-bottom: 12px; display: grid; grid-template-columns: 110px 1fr; gap: 14px; align-items: start;">
              <div style="text-align: center;">
                <img src="${(rev.evidence && rev.evidence.imageUrl) || 'assets/itens.jpeg'}" alt="Evidência"
                  style="width: 100px; height: 100px; object-fit: cover; border-radius: 8px; border: 1px solid #94a3b8; cursor: pointer;"
                  onclick="openEncarteModal(6)">
                <div style="font-size: 0.68rem; color: #64748b; margin-top: 4px;">Evidência original</div>
              </div>
              <div>
                <div style="font-size: 0.74rem; font-weight: 800; color: #b45309; background: #fef3c7; padding: 4px 8px; border-radius: 6px; margin-bottom: 8px;">
                  🔎 Motivo da Revisão: ${rev.reason}
                </div>
                <div style="display: grid; grid-template-columns: 1.5fr 0.8fr 0.8fr 1fr; gap: 8px; margin-bottom: 8px;">
                  <div>
                    <label style="font-size: 0.7rem; font-weight: 700; color: #475569;">Produto Padronizado:</label>
                    <input type="text" id="rev_name_${rev.id}" value="${rev.suggestedProductName.replace(/"/g, '&quot;')}" style="width: 100%; padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.8rem; font-weight: 700;">
                  </div>
                  <div>
                    <label style="font-size: 0.7rem; font-weight: 700; color: #475569;">Embalagem:</label>
                    <input type="text" id="rev_pkg_${rev.id}" value="${rev.packaging || 'un'}" style="width: 100%; padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.8rem;">
                  </div>
                  <div>
                    <label style="font-size: 0.7rem; font-weight: 700; color: #475569;">Preço (R$):</label>
                    <input type="number" step="0.01" id="rev_price_${rev.id}" value="${rev.price}" style="width: 100%; padding: 6px; border: 1px solid #059669; border-radius: 6px; font-size: 0.82rem; font-weight: 800; color: #047857;">
                  </div>
                  <div>
                    <label style="font-size: 0.7rem; font-weight: 700; color: #475569;">Filial:</label>
                    <select id="rev_branch_${rev.id}" style="width: 100%; padding: 6px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.78rem;">
                      ${SUPERMARKETS.map(m => `<option value="${m.id}" ${m.id === rev.branchId ? 'selected' : ''}>${m.shortName || m.name}</option>`).join('')}
                    </select>
                  </div>
                </div>
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                  <span style="font-size: 0.74rem; color: #64748b;">
                    Condição: <strong>${rev.conditionLabel || 'Normal'}</strong> • Validade: ${rev.validUntil ? CatalogEngine.formatDateBR(rev.validUntil) : 'Sem validade fixa (3 dias)'}
                  </span>
                  <div style="display: flex; gap: 6px;">
                    <button onclick="handleAdminApproveReview('${rev.id}')" style="background: #10b981; color: white; border: none; padding: 6px 12px; border-radius: 6px; font-weight: 800; font-size: 0.78rem; cursor: pointer;">
                      ✅ Aprovar e Publicar
                    </button>
                    <button onclick="handleAdminRejectReview('${rev.id}')" style="background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; padding: 6px 10px; border-radius: 6px; font-weight: 700; font-size: 0.76rem; cursor: pointer;">
                      🗑️ Ocultar / Rejeitar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (currentAdminTab === 'sources') {
    const cfg = st.schedulerConfig || {};
    contentHtml += `
      <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 16px; margin-bottom: 18px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
          <div>
            <h3 style="font-size: 1.05rem; font-weight: 800; color: #0f172a;">⏰ Agendador Persistente de Coleta (2x por Semana)</h3>
            <p style="font-size: 0.78rem; color: #475569;">
              Independente de sessão aberta do Antigravity (via <code>coletor_piloto_colina.py</code> + Agendador do Ambiente). Última execução: <strong>${CatalogEngine.formatDateTimeBR(cfg.lastRunAt)}</strong>
            </p>
          </div>
          <button onclick="handleAdminCollectNow()" style="background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: white; border: none; padding: 10px 16px; border-radius: 10px; font-weight: 800; font-size: 0.86rem; cursor: pointer; box-shadow: 0 4px 10px rgba(2,132,199,0.25);">
            ⚡ Coletar agora
          </button>
        </div>

        <div style="display: grid; grid-template-columns: 1.2fr 1fr auto; gap: 10px; align-items: end;">
          <div>
            <label style="font-size: 0.75rem; font-weight: 700; color: #334155;">Dias da Coleta Semanal (2x por semana):</label>
            <input type="text" id="schedDaysInput" value="${cfg.daysOfWeekLabel || 'Terça-feira e Quinta-feira'}" style="width: 100%; padding: 8px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.82rem; font-weight: 700;">
          </div>
          <div>
            <label style="font-size: 0.75rem; font-weight: 700; color: #334155;">Horário (America/Sao_Paulo):</label>
            <input type="time" id="schedTimeInput" value="${cfg.timeBRT || '08:30'}" style="width: 100%; padding: 8px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.82rem; font-weight: 700;">
          </div>
          <button onclick="handleAdminSaveScheduler()" style="background: #0f172a; color: white; border: none; padding: 9px 14px; border-radius: 6px; font-weight: 800; font-size: 0.8rem; cursor: pointer;">
            💾 Salvar Agendamento
          </button>
        </div>

        <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #cbd5e1; display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: end;">
          <div>
            <label style="font-size: 0.75rem; font-weight: 800; color: #065f46; display: block; margin-bottom: 4px;">
              🧠 Motor OCR de Etiquetas: <span style="background: #dcfce7; color: #166534; padding: 2px 6px; border-radius: 4px;">✓ Tesseract.js PT-BR Local Ativo (Zero Chave Necessária)</span>
            </label>
            <input type="password" id="adminGeminiKeyInput" value="${CatalogEngine.getConfiguredGeminiKey()}"
              placeholder="Opcional: Cole aqui uma GEMINI_API_KEY para ativar também Gemini 2.5 Flash Vision"
              style="width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.8rem;">
          </div>
          <button onclick="handleAdminSaveGeminiKey()" style="background: #059669; color: white; border: none; padding: 9px 14px; border-radius: 6px; font-weight: 800; font-size: 0.8rem; cursor: pointer;">
            🔑 Salvar Chave Opcional
          </button>
        </div>
      </div>

      ${st.collectionAlerts.length > 0 ? `
        <div style="background: #fffbeb; border: 1px solid #f59e0b; border-radius: 10px; padding: 12px; margin-bottom: 16px;">
          <div style="font-weight: 800; font-size: 0.84rem; color: #92400e; margin-bottom: 6px;">⚠️ Alertas Recentes de Coleta:</div>
          ${st.collectionAlerts.map(a => `<div style="font-size: 0.78rem; color: #78350f;">• [${CatalogEngine.formatDateTimeBR(a.timestamp)}] ${a.message}</div>`).join('')}
        </div>
      ` : ''}

      <h3 style="font-size: 1.02rem; font-weight: 800; color: #0f172a; margin-bottom: 10px;">
        🗺️ Fontes Mapeadas por Filial e Canal (Piloto Colina de Laranjeiras - Sem dependência da SEFAZ)
      </h3>
      <div style="display: flex; flex-direction: column; gap: 10px;">
        ${st.branchSources.map(src => {
          const isUnavail = src.status === 'unavailable_for_automation';
          const statusBadge = isUnavail
            ? '<span style="background: #fee2e2; color: #991b1b; padding: 2px 8px; border-radius: 6px; font-size: 0.72rem; font-weight: 800;">Indisponível p/ Coleta Automática (Apenas Comunidade/Manual)</span>'
            : (src.autoPublishEnabled
                ? '<span style="background: #dcfce7; color: #166534; padding: 2px 8px; border-radius: 6px; font-size: 0.72rem; font-weight: 800;">✓ Fonte Validada (Publicação Automática)</span>'
                : '<span style="background: #fef3c7; color: #92400e; padding: 2px 8px; border-radius: 6px; font-size: 0.72rem; font-weight: 800;">⏳ Exige Revisão Manual (Encarte / 1ª Coleta)</span>');
          return `
            <div style="background: white; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
                <strong style="font-size: 0.88rem; color: #0f172a;">Prioridade ${src.priorityTier}: ${src.name}</strong>
                ${statusBadge}
              </div>
              <div style="font-size: 0.76rem; color: #475569; margin-top: 4px;">
                📡 <strong>Canal:</strong> ${src.channel} • 🌎 <strong>Abrangência:</strong> ${src.geographicScope}
              </div>
              <div style="font-size: 0.75rem; color: #64748b; margin-top: 4px;">
                ℹ️ ${src.notes}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (currentAdminTab === 'expired') {
    contentHtml += `
      <h3 style="font-size: 1.05rem; font-weight: 800; color: #0f172a; margin-bottom: 6px;">
        🕒 Revisão Semanal de Ofertas Vencidas (${expiredOffers.length})
      </h3>
      <p style="font-size: 0.8rem; color: #475569; margin-bottom: 12px;">
        Ofertas sem validade informada saem da exibição ativa após 3 dias corridos. A reconfirmação administrativa inicia um novo prazo de 3 dias <strong>apenas para preços sem validade promocional explícita</strong> (confirmações jamais estendem a data final explícita de uma promoção!).
      </p>
      <div style="display: flex; flex-direction: column; gap: 8px;">
        ${expiredOffers.slice(0, 30).map(off => {
          const prod = st.products.find(p => p.id === off.productId);
          const branch = SUPERMARKETS.find(b => b.id === off.branchId) || { name: off.branchId };
          const hasExplicitEnd = !!off.validUntil;
          return `
            <div style="background: white; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
              <div>
                <div style="font-weight: 800; font-size: 0.88rem; color: #0f172a;">
                  ${prod ? prod.standardName : off.productId} — <span style="color: #059669;">${CatalogEngine.formatBRL(off.price)}</span>
                </div>
                <div style="font-size: 0.75rem; color: #64748b;">
                  🏪 ${branch.shortName || branch.name} • Observado em: ${CatalogEngine.formatDateBR(off.observedAt)} • ${hasExplicitEnd ? `Promoção encerrada em ${CatalogEngine.formatDateBR(off.validUntil)}` : 'Validade não informada (prazo de 3 dias encerrado)'}
                </div>
              </div>
              <div>
                ${hasExplicitEnd
                  ? `<span style="font-size: 0.72rem; color: #991b1b; background: #fef2f2; padding: 4px 8px; border-radius: 6px; font-weight: 700;">🔒 Promoção com fim explícito (não prorrogável)</span>`
                  : `<button onclick="handleAdminConfirmOffer('${off.id}')" style="background: #10b981; color: white; border: none; padding: 6px 12px; border-radius: 6px; font-weight: 800; font-size: 0.78rem; cursor: pointer;">✓ Confirmar preço (+3 dias)</button>`
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  } else if (currentAdminTab === 'sponsor') {
    const sp = st.sponsoredHighlight || { metrics: {} };
    const cm = st.communityMetrics || {};
    contentHtml += `
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px;" class="list-optimizer-grid">
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 12px; padding: 16px;">
          <h3 style="font-size: 1rem; font-weight: 800; color: #0f172a; margin-bottom: 10px;">⭐ Configurar Destaque Patrocinado Semanal</h3>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div>
              <label style="font-size: 0.75rem; font-weight: 700;">Oferta Vinculada (ID):</label>
              <input type="text" id="spOfferIdInput" value="${sp.offerId || ''}" style="width: 100%; padding: 7px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.82rem;">
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
              <div>
                <label style="font-size: 0.75rem; font-weight: 700;">Início:</label>
                <input type="date" id="spValidFromInput" value="${sp.validFrom || '2026-11-28'}" style="width: 100%; padding: 7px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.82rem;">
              </div>
              <div>
                <label style="font-size: 0.75rem; font-weight: 700;">Fim:</label>
                <input type="date" id="spValidUntilInput" value="${sp.validUntil || '2026-12-05'}" style="width: 100%; padding: 7px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 0.82rem;">
              </div>
            </div>
            <label style="font-size: 0.8rem; font-weight: 700; display: flex; align-items: center; gap: 6px;">
              <input type="checkbox" id="spEnabledInput" ${sp.enabled ? 'checked' : ''}>
              Exibir destaque patrocinado (não altera ordenação por menor preço)
            </label>
            <button onclick="handleAdminSaveSponsor()" style="background: #0f172a; color: white; border: none; padding: 9px; border-radius: 8px; font-weight: 800; cursor: pointer;">
              💾 Salvar Destaque Patrocinado
            </button>
          </div>

          <div style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #cbd5e1;">
            <div style="font-size: 0.8rem; font-weight: 800; color: #334155; margin-bottom: 6px;">📊 Cliques & Visualizações do Patrocínio (Cliques reportados como cliques, sem inferir visitas à loja):</div>
            <div style="font-size: 0.78rem; color: #475569; display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
              <div>👁️ Visualizações: <strong>${sp.metrics ? sp.metrics.impressions : 0}</strong></div>
              <div>🔍 Cliques em Detalhes: <strong>${sp.metrics ? sp.metrics.detailClicks : 0}</strong></div>
              <div>📤 Cliques Compartilhar: <strong>${sp.metrics ? sp.metrics.shareClicks : 0}</strong></div>
              <div>🗺️ Cliques Como Chegar: <strong>${sp.metrics ? sp.metrics.directionsClicks : 0}</strong></div>
            </div>
          </div>
        </div>

        <div style="background: #ecfdf5; border: 1px solid #10b981; border-radius: 12px; padding: 16px;">
          <h3 style="font-size: 1rem; font-weight: 800; color: #065f46; margin-bottom: 10px;">🤝 Métricas Agregadas da Comunidade (Custo Zero)</h3>
          <p style="font-size: 0.76rem; color: #047857; margin-bottom: 12px;">
            Duplicatas e relatos rejeitados são automaticamente excluídos das contagens válidas.
          </p>
          <div style="display: flex; flex-direction: column; gap: 8px; font-size: 0.84rem; color: #0f172a;">
            <div style="background: white; padding: 10px; border-radius: 8px; display: flex; justify-content: space-between;">
              <span>📸 Contribuições publicadas válidas:</span>
              <strong>${cm.publishedContributions || 0}</strong>
            </div>
            <div style="background: white; padding: 10px; border-radius: 8px; display: flex; justify-content: space-between;">
              <span>👍 Confirmações válidas ("Ainda está valendo"):</span>
              <strong>${cm.validConfirmations || 0}</strong>
            </div>
            <div style="background: white; padding: 10px; border-radius: 8px; display: flex; justify-content: space-between;">
              <span>📲 Cliques em compartilhar oferta/cesta:</span>
              <strong>${cm.shareClicks || 0}</strong>
            </div>
            <div style="background: white; padding: 10px; border-radius: 8px; display: flex; justify-content: space-between;">
              <span>🔗 Contribuições iniciadas via link compartilhado:</span>
              <strong>${cm.sharedLinkContributions || 0}</strong>
            </div>
            <div style="background: #fef2f2; padding: 8px 10px; border-radius: 8px; display: flex; justify-content: space-between; font-size: 0.76rem; color: #991b1b;">
              <span>🛡️ Duplicatas / relatos inválidos bloqueados:</span>
              <strong>${cm.rejectedOrDuplicateIgnored || 0}</strong>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (currentAdminTab === 'audit') {
    // Allow direct correction of any active offer + show audit trail
    const sampleOffers = st.offers.slice(0, 8);
    contentHtml += `
      <h3 style="font-size: 1rem; font-weight: 800; color: #0f172a; margin-bottom: 8px;">
        ✏️ Editor Rápido de Ofertas Publicadas (Corrigir, Confirmar ou Ocultar em 1 Salvamento)
      </h3>
      ${sampleOffers.map(off => {
        const prod = st.products.find(p => p.id === off.productId);
        const branch = SUPERMARKETS.find(b => b.id === off.branchId) || { name: off.branchId };
        return renderAdminOfferEditorCard(off, prod, branch, null);
      }).join('')}

      <h3 style="font-size: 1rem; font-weight: 800; color: #0f172a; margin: 18px 0 8px;">
        📜 Registro de Auditoria (Autor, Data/Hora, Valor Anterior e Novo)
      </h3>
      ${auditEntries.length === 0 ? `<div style="font-size: 0.82rem; color: #64748b;">Nenhuma alteração administrativa registrada ainda.</div>` : ''}
      <div style="display: flex; flex-direction: column; gap: 6px;">
        ${auditEntries.map(a => `
          <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 0.76rem;">
            <strong>[${CatalogEngine.formatDateTimeBR(a.timestamp)}] ${a.actor}</strong> executou <code>${a.action}</code> na oferta <code>${a.offerId}</code>:
            <div style="color: #475569; margin-top: 2px;">
              Anterior: <code>${JSON.stringify(a.previousValue)}</code> → Novo: <code>${JSON.stringify(a.newValue)}</code>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  body.innerHTML = tabsHtml + contentHtml;
}

function renderAdminOfferEditorCard(off, prod, branch, divergenceReport) {
  const prodName = prod ? prod.standardName : off.productId;
  const prodPkg = prod ? prod.packaging : 'un';
  const imgUrl = (divergenceReport && divergenceReport.photoUrl) || (off.evidence && off.evidence.imageUrl) || (prod && prod.image) || 'assets/itens.jpeg';

  return `
    <div style="background: white; border: 1.5px solid ${off.hasOpenDivergence ? '#ef4444' : '#cbd5e1'}; border-radius: 12px; padding: 12px; margin-bottom: 10px; display: grid; grid-template-columns: 90px 1fr; gap: 12px; align-items: center;">
      <div style="text-align: center;">
        <img src="${imgUrl}" alt="Evidência" style="width: 80px; height: 80px; object-fit: cover; border-radius: 8px; border: 1px solid #cbd5e1;">
        <div style="font-size: 0.65rem; color: #64748b; margin-top: 2px;">Evidência</div>
      </div>
      <div>
        ${divergenceReport && divergenceReport.reportedPrice ? `
          <div style="background: #fef2f2; color: #991b1b; padding: 4px 8px; border-radius: 6px; font-size: 0.74rem; font-weight: 800; margin-bottom: 6px;">
            ⚠️ Preço suspenso! Morador relatou R$ ${divergenceReport.reportedPrice.toFixed(2)} (Estava R$ ${off.price.toFixed(2)})
          </div>
        ` : ''}
        <div style="display: grid; grid-template-columns: 1.4fr 0.7fr 0.7fr 0.9fr 0.9fr 0.8fr; gap: 6px; margin-bottom: 8px;">
          <div>
            <label style="font-size: 0.68rem; font-weight: 700;">Produto:</label>
            <input type="text" id="adm_prod_${off.id}" value="${prodName.replace(/"/g, '&quot;')}" style="width: 100%; padding: 5px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.78rem;">
          </div>
          <div>
            <label style="font-size: 0.68rem; font-weight: 700;">Embalagem:</label>
            <input type="text" id="adm_pkg_${off.id}" value="${prodPkg}" style="width: 100%; padding: 5px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.78rem;">
          </div>
          <div>
            <label style="font-size: 0.68rem; font-weight: 700;">Preço (R$):</label>
            <input type="number" step="0.01" id="adm_price_${off.id}" value="${divergenceReport && divergenceReport.reportedPrice ? divergenceReport.reportedPrice : off.price}" style="width: 100%; padding: 5px; border: 1px solid #059669; border-radius: 6px; font-size: 0.8rem; font-weight: 800;">
          </div>
          <div>
            <label style="font-size: 0.68rem; font-weight: 700;">Filial:</label>
            <select id="adm_branch_${off.id}" style="width: 100%; padding: 5px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.75rem;">
              ${SUPERMARKETS.map(m => `<option value="${m.id}" ${m.id === off.branchId ? 'selected' : ''}>${m.shortName || m.name}</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size: 0.68rem; font-weight: 700;">Condição:</label>
            <input type="text" id="adm_cond_${off.id}" value="${off.conditionLabel || 'Preço normal'}" style="width: 100%; padding: 5px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.75rem;">
          </div>
          <div>
            <label style="font-size: 0.68rem; font-weight: 700;">Validade:</label>
            <input type="date" id="adm_val_${off.id}" value="${off.validUntil || ''}" style="width: 100%; padding: 5px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.74rem;">
          </div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-size: 0.7rem; color: #64748b;">ID: <code>${off.id}</code> • Status: <strong>${off.status}</strong></span>
          <div style="display: flex; gap: 6px;">
            <button onclick="handleAdminCorrectOffer('${off.id}')" style="background: #0284c7; color: white; border: none; padding: 5px 10px; border-radius: 6px; font-weight: 800; font-size: 0.75rem; cursor: pointer;">
              ✏️ Corrigir
            </button>
            <button onclick="handleAdminConfirmOffer('${off.id}')" style="background: #10b981; color: white; border: none; padding: 5px 10px; border-radius: 6px; font-weight: 800; font-size: 0.75rem; cursor: pointer;">
              ✓ Confirmar preço
            </button>
            <button onclick="handleAdminHideOffer('${off.id}')" style="background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; padding: 5px 10px; border-radius: 6px; font-weight: 800; font-size: 0.75rem; cursor: pointer;">
              👁️‍🗨️ Ocultar
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function handleAdminCorrectOffer(offerId) {
  const productName = document.getElementById(`adm_prod_${offerId}`).value;
  const packaging = document.getElementById(`adm_pkg_${offerId}`).value;
  const price = document.getElementById(`adm_price_${offerId}`).value;
  const branchId = document.getElementById(`adm_branch_${offerId}`).value;
  const conditionLabel = document.getElementById(`adm_cond_${offerId}`).value;
  const validUntil = document.getElementById(`adm_val_${offerId}`).value;

  const res = CatalogEngine.adminCorrectOffer(offerId, {
    productName,
    packaging,
    price,
    branchId,
    conditionLabel,
    validUntil: validUntil || null
  }, 'Admin Painel');

  if (res.ok) {
    updateAdminBadge();
    renderAdminPanel();
    renderProducts();
    if (window.cart && window.cart.showToast) window.cart.showToast('✅ Oferta corrigida e bloqueada contra sobrescrita em reimportações!');
  }
}

function handleAdminConfirmOffer(offerId) {
  const res = CatalogEngine.confirmOfferStillValid(offerId, { isAdmin: true, adminUser: 'Admin Painel' });
  if (res.ok) {
    updateAdminBadge();
    renderAdminPanel();
    renderProducts();
    if (window.cart && window.cart.showToast) window.cart.showToast('✓ Preço reconfirmado pelo administrador!');
  }
}

function handleAdminHideOffer(offerId) {
  const res = CatalogEngine.adminHideOffer(offerId, 'Admin Painel');
  if (res.ok) {
    updateAdminBadge();
    renderAdminPanel();
    renderProducts();
    if (window.cart && window.cart.showToast) window.cart.showToast('👁️‍🗨️ Oferta ocultada das consultas públicas e travada contra reimportação.');
  }
}

function handleAdminApproveReview(reviewId) {
  const productName = document.getElementById(`rev_name_${reviewId}`).value;
  const packaging = document.getElementById(`rev_pkg_${reviewId}`).value;
  const price = document.getElementById(`rev_price_${reviewId}`).value;
  const branchId = document.getElementById(`rev_branch_${reviewId}`).value;

  const res = CatalogEngine.adminApproveReviewItem(reviewId, {
    productName,
    packaging,
    price,
    branchId
  }, 'Admin Painel');

  if (res.ok) {
    updateAdminBadge();
    updateSourceFilterCounts();
    renderAdminPanel();
    renderProducts();
    if (window.cart && window.cart.showToast) window.cart.showToast('✅ Item aprovado e publicado no comparador!');
  }
}

function handleAdminRejectReview(reviewId) {
  const idx = CatalogEngine.state.reviewQueue.findIndex(r => r.id === reviewId);
  if (idx !== -1) {
    const item = CatalogEngine.state.reviewQueue[idx];
    CatalogEngine.state.adminOverrides[item.sourceRecordKey] = {
      locked: true,
      action: 'hidden',
      adminUser: 'Admin Painel',
      updatedAt: new Date().toISOString()
    };
    CatalogEngine.state.reviewQueue.splice(idx, 1);
    CatalogEngine.state.communityMetrics.rejectedOrDuplicateIgnored += 1;
    CatalogEngine.saveState();
    updateAdminBadge();
    renderAdminPanel();
    if (window.cart && window.cart.showToast) window.cart.showToast('🗑️ Item rejeitado e ocultado.');
  }
}

async function handleAdminCollectNow() {
  const res = await CatalogEngine.runAutomatedCollectionNow();
  renderAdminPanel();
  if (window.cart && window.cart.showToast) {
    window.cart.showToast(`⚡ Coleta executada! Duplicatas criadas: ${res.duplicatesCreated || 0} | Decisões admin preservadas: ${res.preservedAdminCount || 0}`);
  }
}

function handleAdminSaveScheduler() {
  const days = document.getElementById('schedDaysInput').value.trim();
  const time = document.getElementById('schedTimeInput').value.trim();
  CatalogEngine.state.schedulerConfig.daysOfWeekLabel = days;
  CatalogEngine.state.schedulerConfig.timeBRT = time;
  CatalogEngine.saveState();
  renderAdminPanel();
  if (window.cart && window.cart.showToast) window.cart.showToast('💾 Configuração do agendador 2x por semana salva!');
}

function handleAdminSaveGeminiKey() {
  const keyInput = document.getElementById('adminGeminiKeyInput');
  const val = keyInput ? keyInput.value.trim() : '';
  CatalogEngine.setConfiguredGeminiKey(val);
  renderAdminPanel();
  if (window.cart && window.cart.showToast) {
    window.cart.showToast(val
      ? '🔑 Chave GEMINI_API_KEY salva! O OCR agora combina Gemini Vision + Tesseract.js Local.'
      : '✓ Modo 100% Local (Tesseract.js PT-BR gratuito sem chave) mantido ativo!');
  }
}

function handleAdminSaveSponsor() {
  const offerId = document.getElementById('spOfferIdInput').value.trim();
  const validFrom = document.getElementById('spValidFromInput').value;
  const validUntil = document.getElementById('spValidUntilInput').value;
  const enabled = document.getElementById('spEnabledInput').checked;

  if (CatalogEngine.state.sponsoredHighlight) {
    CatalogEngine.state.sponsoredHighlight.offerId = offerId;
    CatalogEngine.state.sponsoredHighlight.validFrom = validFrom;
    CatalogEngine.state.sponsoredHighlight.validUntil = validUntil;
    CatalogEngine.state.sponsoredHighlight.enabled = enabled;
    CatalogEngine.saveState();
  }
  renderSponsoredHighlight();
  renderAdminPanel();
  if (window.cart && window.cart.showToast) window.cart.showToast('⭐ Destaque patrocinado semanal atualizado!');
}

// =============================================================================
// 8. GALERIA DE ENCARTES, MURAL DE VIZINHOS E COMPARADOR DE LISTA COLADA
// =============================================================================

function renderEncartesGallery() {
  const container = document.getElementById('encartesGrid');
  if (!container) return;

  let html = '';
  ENCARTES.forEach(encarte => {
    const market = SUPERMARKETS.find(m => m.id === encarte.market) || { name: 'Supermercado' };
    html += `
      <div class="encarte-card" onclick="openEncarteModal(${encarte.id})">
        <div class="encarte-thumb">
          <img src="${encarte.file}" alt="${encarte.title}">
        </div>
        <div class="encarte-info">
          <div class="encarte-market">${market.shortName || market.name}</div>
          <div class="encarte-title">${encarte.title}</div>
          <div class="encarte-validity">🕒 ${encarte.validity}</div>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

function getRealCommunityTips() {
  try {
    const stored = localStorage.getItem('economiza_colina_real_tips');
    return stored ? JSON.parse(stored) : [];
  } catch (e) {
    return [];
  }
}

function renderCommunityTips() {
  const container = document.getElementById('communityTipsContainer');
  if (!container) return;

  const realTips = getRealCommunityTips();

  if (realTips.length === 0) {
    container.innerHTML = `
      <div class="tip-card" style="background: rgba(16, 185, 129, 0.08); border-left: 3px solid #10b981; color: #047857; border-radius: 20px; padding: 6px 14px; font-size: 0.82rem;">
        <span class="tip-author">📢 Colabore sem criar conta:</span>
        <span>Está dentro do supermercado? Toque em <strong>"📸 Vi uma oferta"</strong>, fotografe a etiqueta e ajude os vizinhos!</span>
      </div>
    `;
    return;
  }

  let html = '';
  realTips.slice(0, 4).forEach(tip => {
    const photoThumb = tip.photoUrl
      ? `<img src="${tip.photoUrl}" alt="Foto da oferta" style="height: 36px; width: 36px; object-fit: cover; border-radius: 6px; border: 1.5px solid #10b981; margin-right: 6px; flex-shrink: 0;">`
      : '';
    html += `
      <div class="tip-card" style="display: flex; align-items: center; gap: 8px; cursor: pointer;" onclick="${tip.offerId ? `openOfferDetailModal('${tip.offerId}')` : 'openSawOfferModal()'}">
        ${photoThumb}
        <div>
          <span class="tip-author">💬 ${tip.author}:</span>
          <span>"${tip.text}"</span>
          <span class="tip-time">${tip.time}</span>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

function filterByCategory(catId) {
  currentCategory = catId;
  renderCategories();
  renderProducts();
}

function filterByMarket(marketId) {
  currentMarket = marketId;
  renderSupermarketChips();
  renderProducts();
}

function getCategoryName(catId) {
  const c = CATEGORIES.find(cat => cat.id === catId);
  return c ? c.name : catId;
}

function executeSearch(e) {
  if (e && e.preventDefault) e.preventDefault();
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchQuery = searchInput.value || '';
    if (searchQuery.trim()) {
      currentCategory = 'all';
      renderCategories();
    }
    renderProducts();
    scrollToProducts();
  }
  return false;
}

function scrollToProducts() {
  const section = document.getElementById('productsGrid');
  if (section) {
    const yOffset = -100;
    const y = section.getBoundingClientRect().top + window.pageYOffset + yOffset;
    window.scrollTo({ top: y, behavior: 'smooth' });
  }
}

function clearSearchFilters() {
  searchQuery = '';
  const searchInput = document.getElementById('searchInput');
  if (searchInput) searchInput.value = '';
  currentCategory = 'all';
  currentMarket = 'all';
  renderSupermarketChips();
  renderCategories();
  renderProducts();
}

function setupEventListeners() {
  const searchInput = document.getElementById('searchInput');
  const btnSearchSubmit = document.getElementById('btnSearchSubmit');

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderProducts();
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        executeSearch();
      }
    });
  }

  if (btnSearchSubmit) {
    btnSearchSubmit.addEventListener('click', (e) => {
      e.preventDefault();
      executeSearch();
    });
  }
}

function openCartModal() {
  const modal = document.getElementById('cartModal');
  if (modal) {
    cart.renderCartModal();
    modal.classList.add('active');
  }
}

function closeCartModal() {
  const modal = document.getElementById('cartModal');
  if (modal) modal.classList.remove('active');
}

function openEncarteModal(encarteId) {
  const encarte = ENCARTES.find(e => e.id === encarteId) || ENCARTES[0];
  const market = SUPERMARKETS.find(m => m.id === encarte.market) || { name: 'Supermercado' };

  const modal = document.getElementById('encarteViewerModal');
  const body = document.getElementById('encarteViewerBody');

  if (modal && body) {
    body.innerHTML = `
      <div style="margin-bottom: 12px; color: white;">
        <h3 style="font-size: 1.2rem; font-weight: 800;">${encarte.title}</h3>
        <p style="color: #94a3b8; font-size: 0.85rem;">Filial: ${market.name} • ${encarte.validity}</p>
        ${encarte.geographicScope ? `<p style="color: #fcd34d; font-size: 0.78rem; margin-top: 2px;">🌎 Abrangência verificada: ${encarte.geographicScope}</p>` : ''}
      </div>
      <img src="${encarte.file}" class="encarte-img-full" alt="${encarte.title}">
    `;
    modal.classList.add('active');
  }
}

function closeEncarteModal() {
  const modal = document.getElementById('encarteViewerModal');
  if (modal) modal.classList.remove('active');
}

function closeSavingsCardModal() {
  const modal = document.getElementById('savingsCardModal');
  if (modal) modal.style.display = 'none';
}

// =============================================================================
// 9. OTIMIZADOR DE LISTA DE COMPRAS COM COBERTURA E CONDIÇÃO "2 POR R$ 10"
// =============================================================================

function fillExampleList() {
  const textarea = document.getElementById('listTextarea');
  if (textarea) {
    textarea.value = `2x Leite Condensado Damare\nOvo Dúzia\nArroz 5kg\nFeijão Preto\nCafé\nManteiga`;
    optimizeShoppingList();
  }
}

function optimizeShoppingList() {
  const textarea = document.getElementById('listTextarea');
  const resultsContainer = document.getElementById('listOptimizationResults');

  if (!textarea || !resultsContainer || typeof CatalogEngine === 'undefined') return;
  const text = textarea.value.trim();

  if (!text) {
    cart.showToast('Por favor, digite ou cole sua lista de compras!');
    return;
  }

  const rawLines = text.split(/[\n,]+/).map(s => s.trim()).filter(s => s.length > 0);
  if (rawLines.length === 0) return;

  const basketItems = [];
  const unmatchedItems = [];

  rawLines.forEach(line => {
    // Extract optional leading quantity like "2x Leite Condensado" or "3 Leite"
    let qty = 1;
    let queryLine = line;
    const qMatch = line.match(/^(\d+)\s*x?\s+(.+)$/i);
    if (qMatch) {
      qty = parseInt(qMatch[1], 10) || 1;
      queryLine = qMatch[2];
    }

    const suggestions = CatalogEngine.suggestCatalogProducts(queryLine, 1);
    if (suggestions.length > 0) {
      const bestProd = suggestions[0].product;
      const existing = basketItems.find(b => b.productId === bestProd.id);
      if (existing) {
        existing.quantity += qty;
      } else {
        basketItems.push({ productId: bestProd.id, quantity: qty, userQuery: line });
      }
    } else {
      unmatchedItems.push(line);
    }
  });

  if (basketItems.length === 0) {
    resultsContainer.innerHTML = `
      <div style="text-align: center; color: #ef4444; padding: 20px;">
        <div style="font-size: 2rem; margin-bottom: 8px;">⚠️</div>
        <div style="font-weight: 800; font-size: 1rem;">Nenhum produto correspondente encontrado</div>
      </div>
    `;
    return;
  }

  const cmp = CatalogEngine.compareBasketAcrossBranches(basketItems);
  if (!cmp || cmp.branchResults.length === 0) return;

  let resHtml = `
    <div style="color: white; text-align: left;">
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #1e293b; padding-bottom: 10px; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
        <span style="font-size: 0.85rem; font-weight: 800; color: #38bdf8;">
          🎯 ${basketItems.length} de ${rawLines.length} itens identificados no catálogo
        </span>
        <button onclick="addMatchedListToCart(${JSON.stringify(basketItems).replace(/"/g, '&quot;')})" style="background: #10b981; color: white; border: none; font-size: 0.76rem; font-weight: 800; padding: 6px 12px; border-radius: 8px; cursor: pointer;">
          🛒 Enviar Lista para Cesta
        </button>
      </div>
  `;

  if (cmp.winningCompleteBranch) {
    const win = cmp.winningCompleteBranch;
    resHtml += `
      <div style="background: linear-gradient(135deg, #065f46 0%, #047857 100%); border-radius: 10px; padding: 12px; margin-bottom: 12px; border: 1px solid #10b981;">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-weight: 800; font-size: 0.88rem; color: #a7f3d0;">
            🏆 Cesta Completa Mais Barata: ${win.branch.name}
          </span>
          <span style="font-size: 1.15rem; font-weight: 900; color: #ffffff;">${CatalogEngine.formatBRL(win.total)}</span>
        </div>
        <div style="font-size: 0.76rem; color: #d1fae5; margin-top: 4px;">
          ✓ Cobertura total: <strong>${win.coverageLabel}</strong> (Mesma lista e quantidades atendidas)
        </div>
      </div>
    `;
  } else {
    resHtml += `
      <div style="background: rgba(245, 158, 11, 0.15); border: 1px solid #f59e0b; border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; font-size: 0.78rem; color: #fcd34d;">
        ⚠️ Nenhuma filial possui 100% dos itens com preço vigente simultaneamente. Veja abaixo os <strong>totais parciais</strong> ordenados por maior cobertura:
      </div>
    `;
  }

  resHtml += `
    <div style="display: flex; flex-direction: column; gap: 6px;">
      ${cmp.branchResults.map(r => `
        <div style="background: #1e293b; border: 1px solid #334155; border-radius: 8px; padding: 8px 12px; display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem;">
          <div>
            <strong>${r.branch.shortName || r.branch.name}</strong>
            <span style="margin-left: 6px; font-size: 0.72rem; padding: 2px 6px; border-radius: 8px; background: ${r.isComplete ? '#065f46' : '#78350f'}; color: ${r.isComplete ? '#a7f3d0' : '#fde68a'};">
              ${r.coverageLabel}
            </span>
          </div>
          <div style="font-weight: 800; color: ${r.isComplete ? '#34d399' : '#94a3b8'};">
            ${r.isComplete ? CatalogEngine.formatBRL(r.total) : `Total parcial: ${CatalogEngine.formatBRL(r.total)}`}
          </div>
        </div>
      `).join('')}
    </div>
  </div>`;

  resultsContainer.innerHTML = resHtml;
}

function addMatchedListToCart(basketItems) {
  let count = 0;
  basketItems.forEach(item => {
    const id = typeof item === 'string' ? item : item.productId;
    const qty = (typeof item === 'object' && item.quantity) ? item.quantity : 1;
    for (let i = 0; i < qty; i++) {
      cart.addItem(id);
    }
    count++;
  });
  cart.showToast(`✨ ${count} produtos foram adicionados à sua Cesta!`);
  openCartModal();
}

// Mapeamento Visual de Ícones por Produto
function getProductIconConfig(product) {
  const name = (product.name || '').toLowerCase();
  const cat = product.category;

  if (name.includes('ovo')) {
    return { icon: '🥚', label: product.variant === 'Caipiras' ? 'Ovos Caipiras' : 'Ovos & Granja', bg: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)', border: '#fcd34d', textColor: '#78350f' };
  }
  if (name.includes('azeite')) {
    return { icon: '🫒', label: 'Azeite & Oliva', bg: 'linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)', border: '#a7f3d0', textColor: '#065f46' };
  }
  if (name.includes('óleo') || name.includes('oleo')) {
    return { icon: '🌻', label: 'Óleo de Cozinha', bg: 'linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)', border: '#fde047', textColor: '#854d0e' };
  }
  if (name.includes('frango') || name.includes('coxa') || name.includes('sobrecoxa') || name.includes('peito')) {
    return { icon: '🍗', label: 'Aves & Frango', bg: 'linear-gradient(135deg, #ffedd5 0%, #fed7aa 100%)', border: '#fdba74', textColor: '#9a3412' };
  }
  if (cat === 'acougue') {
    return { icon: '🥩', label: 'Açougue & Carnes', bg: 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)', border: '#fca5a5', textColor: '#991b1b' };
  }
  if (cat === 'hortifruti') {
    return { icon: '🥦', label: 'Hortifrúti & Feira', bg: 'linear-gradient(135deg, #dcfce7 0%, #bbf7d0 100%)', border: '#86efac', textColor: '#166534' };
  }
  if (name.includes('cerveja') || name.includes('chopp')) {
    return { icon: '🍺', label: 'Cerveja & Chopp', bg: 'linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)', border: '#fde047', textColor: '#854d0e' };
  }
  if (cat === 'bebidas') {
    return { icon: '🥤', label: 'Bebidas & Sucos', bg: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)', border: '#7dd3fc', textColor: '#075985' };
  }
  if (name.includes('café')) {
    return { icon: '☕', label: 'Café & Matinais', bg: 'linear-gradient(135deg, #f5f5f4 0%, #e7e5e4 100%)', border: '#d6d3d1', textColor: '#44403c' };
  }
  if (cat === 'laticinios') {
    return { icon: '🧀', label: 'Laticínios & Frios', bg: 'linear-gradient(135deg, #fef9c3 0%, #fef08a 100%)', border: '#fde047', textColor: '#854d0e' };
  }
  if (cat === 'limpeza') {
    return { icon: '🧹', label: 'Limpeza & Casa', bg: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)', border: '#38bdf8', textColor: '#0369a1' };
  }
  if (cat === 'higiene') {
    return { icon: '🧴', label: 'Higiene & Perfumaria', bg: 'linear-gradient(135deg, #f3e8ff 0%, #e9d5ff 100%)', border: '#d8b4fe', textColor: '#6b21a8' };
  }
  return { icon: '🌾', label: 'Mercearia & Grãos', bg: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)', border: '#fcd34d', textColor: '#78350f' };
}

// Registro do Service Worker PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if ('caches' in window) {
      caches.keys().then(names => names.forEach(n => {
        if (n !== 'economiza-colina-v11-dec2026') caches.delete(n);
      }));
    }
    navigator.serviceWorker.register('./sw.js?v=20261202_v2').then(reg => {
      reg.update();
    }).catch(() => { });
  });
}
