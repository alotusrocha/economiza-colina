// =============================================================================
// Economiza Colina - Cesta de Compras e Comparador com Regras de Condição e Cobertura
// - Promoções "2 por R$ 10" aplicadas somente quando a quantidade atende ao mínimo.
// - Cobertura explícita por filial ("6 de 10 itens com preço").
// - Totais incompletos rotulados como "Total parcial".
// - Cesta parcial nunca vence a comparação sobre uma cesta completa por ter itens sem preço.
// =============================================================================

class ShoppingCart {
  constructor() {
    this.items = JSON.parse(localStorage.getItem('economiza_colina_cart')) || [];
    this.optimizationMode = 'single'; // 'single' (1 mercado) ou 'multi' (dividir compras)
    this.physicalOnly = false;
  }

  save() {
    localStorage.setItem('economiza_colina_cart', JSON.stringify(this.items));
    this.updateCartBadge();
  }

  addItem(productId) {
    const existing = this.items.find(item => item.id === productId);
    if (existing) {
      existing.quantity += 1;
    } else {
      this.items.push({ id: productId, quantity: 1 });
    }
    this.save();
    this.showToast('Item adicionado à sua cesta de compras!');
  }

  removeItem(productId) {
    this.items = this.items.filter(item => item.id !== productId);
    this.save();
    this.renderCartModal();
  }

  updateQuantity(productId, delta) {
    const item = this.items.find(i => i.id === productId);
    if (item) {
      item.quantity += delta;
      if (item.quantity <= 0) {
        this.removeItem(productId);
      } else {
        this.save();
        this.renderCartModal();
      }
    }
  }

  clear() {
    this.items = [];
    this.save();
    this.renderCartModal();
  }

  updateCartBadge() {
    const totalCount = this.items.reduce((sum, i) => sum + i.quantity, 0);
    const badge = document.getElementById('cartBadgeCount');
    if (badge) {
      badge.textContent = totalCount;
      badge.style.display = totalCount > 0 ? 'flex' : 'none';
    }
  }

  calculateOptimization(options = {}) {
    if (this.items.length === 0) return null;

    if (typeof CatalogEngine !== 'undefined') {
      CatalogEngine.initAndMigrate();
    }

    const basketPayload = this.items.map(ci => ({
      productId: ci.id,
      quantity: ci.quantity
    }));

    const cmp = typeof CatalogEngine !== 'undefined'
      ? CatalogEngine.compareBasketAcrossBranches(basketPayload, {
          physicalOnly: options.physicalOnly !== undefined ? options.physicalOnly : this.physicalOnly,
          referenceNow: options.referenceNow
        })
      : null;

    if (!cmp || cmp.branchResults.length === 0) return null;

    const fullItems = this.items.map(cartItem => {
      const product = PRODUCTS.find(p => p.id === cartItem.id) ||
        (typeof CatalogEngine !== 'undefined' ? CatalogEngine.state.products.find(p => p.id === cartItem.id) : null);
      return {
        ...cartItem,
        product: product ? { ...product, name: product.name || product.standardName, unit: product.unit || product.packaging } : null
      };
    }).filter(item => item.product);

    // Multi-market best per-item calculation respecting quantity conditions ("2 por R$ 10")
    let multiTotal = 0;
    const itemBreakdown = fullItems.map(item => {
      let bestBranch = null;
      let bestCalc = null;
      let bestOffer = null;

      SUPERMARKETS.forEach(market => {
        if (typeof CatalogEngine !== 'undefined') {
          const match = CatalogEngine.getBestValidOfferForProductAndBranch(item.product.id, market.id, item.quantity, {
            physicalOnly: this.physicalOnly
          });
          if (match) {
            if (!bestCalc || match.calc.subtotal < bestCalc.subtotal) {
              bestCalc = match.calc;
              bestBranch = market;
              bestOffer = match.offer;
            }
          }
        }
      });

      const lowestPrice = bestCalc ? bestCalc.effectiveUnitPrice : (item.product.offerPrice || 0);
      const subtotal = bestCalc ? bestCalc.subtotal : Number((lowestPrice * item.quantity).toFixed(2));
      multiTotal = Number((multiTotal + subtotal).toFixed(2));

      return {
        product: item.product,
        quantity: item.quantity,
        lowestPrice,
        bestMarket: bestBranch || SUPERMARKETS[0],
        bestOffer,
        promoApplied: bestCalc ? bestCalc.promoApplied : false,
        appliedLabel: bestCalc ? bestCalc.appliedLabel : 'Preço normal',
        subtotal
      };
    });

    // Average total among complete or highest-coverage branches
    const completeBranches = cmp.branchResults.filter(r => r.isComplete);
    const refPool = completeBranches.length > 0 ? completeBranches : cmp.branchResults;
    const averageTotal = refPool.reduce((sum, r) => sum + r.total, 0) / refPool.length;

    const bestSingleBranchResult = cmp.winningCompleteBranch || cmp.bestAvailableBranch;
    const singleSavings = bestSingleBranchResult.isComplete ? Math.max(0, averageTotal - bestSingleBranchResult.total) : 0;
    const multiSavings = Math.max(0, averageTotal - multiTotal);

    return {
      fullItems,
      totalRequestedItems: cmp.totalRequestedItems,
      hasCompleteComparison: cmp.hasCompleteComparison,
      winningCompleteBranch: cmp.winningCompleteBranch,
      bestSingleMarket: {
        market: bestSingleBranchResult.branch,
        total: bestSingleBranchResult.total,
        coveredCount: bestSingleBranchResult.coveredCount,
        totalRequestedItems: bestSingleBranchResult.totalRequestedItems,
        isComplete: bestSingleBranchResult.isComplete,
        coverageLabel: bestSingleBranchResult.coverageLabel,
        totalLabel: bestSingleBranchResult.totalLabel,
        missingItems: bestSingleBranchResult.missingItems,
        pricedItems: bestSingleBranchResult.pricedItems
      },
      allSingleMarkets: cmp.branchResults,
      multiTotal,
      itemBreakdown,
      averageTotal: Number(averageTotal.toFixed(2)),
      singleSavings: Number(singleSavings.toFixed(2)),
      multiSavings: Number(multiSavings.toFixed(2))
    };
  }

  setMode(mode) {
    this.optimizationMode = mode;
    this.renderCartModal();
  }

  togglePhysicalOnly(checked) {
    this.physicalOnly = !!checked;
    this.renderCartModal();
  }

  renderCartModal() {
    const container = document.getElementById('cartModalBody');
    if (!container) return;

    if (this.items.length === 0) {
      container.innerHTML = `
        <div style="text-align: center; padding: 40px 20px;">
          <div style="font-size: 3rem; margin-bottom: 10px;">🛒</div>
          <h3 style="font-size: 1.2rem; color: #0f172a; margin-bottom: 6px;">Sua cesta está vazia!</h3>
          <p style="color: #64748b; font-size: 0.9rem;">Navegue pelas ofertas vigentes do bairro e adicione itens para comparar a lista completa.</p>
        </div>
      `;
      const footer = document.getElementById('cartFooter');
      if (footer) footer.style.display = 'none';
      return;
    }

    const opt = this.calculateOptimization();
    if (!opt) {
      container.innerHTML = `
        <div style="text-align: center; padding: 30px 20px; color: #64748b;">
          Nenhuma oferta vigente e sem divergência em aberto para os itens selecionados.
        </div>
      `;
      return;
    }

    const footer = document.getElementById('cartFooter');
    if (footer) footer.style.display = 'flex';

    let html = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;">
        <div class="optimizer-tabs" style="margin-bottom: 0; flex: 1;">
          <button class="opt-tab ${this.optimizationMode === 'single' ? 'active' : ''}" onclick="cart.setMode('single')">
            🏆 1 Único Mercado
          </button>
          <button class="opt-tab ${this.optimizationMode === 'multi' ? 'active' : ''}" onclick="cart.setMode('multi')">
            ⚡ Dividir por Menor Preço
          </button>
        </div>
        <label style="font-size: 0.78rem; font-weight: 700; color: #334155; display: flex; align-items: center; gap: 6px; background: #f1f5f9; padding: 6px 10px; border-radius: 8px; cursor: pointer;">
          <input type="checkbox" ${this.physicalOnly ? 'checked' : ''} onchange="cart.togglePhysicalOnly(this.checked)">
          🏪 Apenas preços de Loja Física
        </label>
      </div>

      <div class="cart-items-list">
    `;

    opt.itemBreakdown.forEach(item => {
      const promoBadge = item.promoApplied
        ? `<span style="background: #dcfce7; color: #166534; font-size: 0.7rem; font-weight: 800; padding: 2px 6px; border-radius: 6px; margin-left: 6px;">✓ ${item.appliedLabel}</span>`
        : (item.bestOffer && item.bestOffer.minQuantity > 1
            ? `<span style="background: #fef3c7; color: #92400e; font-size: 0.7rem; font-weight: 700; padding: 2px 6px; border-radius: 6px; margin-left: 6px;">💡 Leve ${item.bestOffer.minQuantity}+ para pagar ${CatalogEngine.formatBRL(item.bestOffer.price)}/un</span>`
            : '');

      html += `
        <div class="cart-item-row">
          <div class="cart-item-info">
            <img src="${item.product.image}" class="cart-item-thumb" alt="${item.product.name}">
            <div>
              <div class="cart-item-name">${item.product.name}</div>
              <div style="font-size: 0.78rem; color: #64748b;">
                Unitário aplicado: <strong>${CatalogEngine.formatBRL(item.lowestPrice)}</strong>/${item.product.unit} • Subtotal: <strong>${CatalogEngine.formatBRL(item.subtotal)}</strong>
                ${promoBadge}
              </div>
            </div>
          </div>
          <div class="cart-item-qty">
            <button class="btn-qty" onclick="cart.updateQuantity('${item.product.id}', -1)">-</button>
            <span style="font-weight: 700; min-width: 20px; text-align: center;">${item.quantity}</span>
            <button class="btn-qty" onclick="cart.updateQuantity('${item.product.id}', 1)">+</button>
          </div>
        </div>
      `;
    });

    html += `</div>`;

    if (this.optimizationMode === 'single') {
      const bsm = opt.bestSingleMarket;
      const headerTitle = opt.hasCompleteComparison
        ? `🥇 Cesta Completa Mais Barata: <strong>${bsm.market.name}</strong>`
        : `⚠️ Nenhum mercado tem 100% dos itens — Maior Cobertura: <strong>${bsm.market.name}</strong>`;

      html += `
        <div class="cart-summary-box">
          <div class="market-name-tag" style="font-size: 0.98rem; color: ${opt.hasCompleteComparison ? '#047857' : '#b45309'};">
            ${headerTitle}
          </div>
          <div style="font-size: 0.8rem; color: #065f46; margin: 4px 0 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
            <span>📍 ${bsm.market.address || bsm.market.location}</span>
            <a href="${bsm.market.mapsUrl || '#'}" target="_blank" rel="noopener" style="color: #0284c7; font-weight: 800; text-decoration: none;">🗺️ Como chegar</a>
          </div>

          <div class="summary-row">
            <span>Cobertura nesta filial:</span>
            <span style="font-weight: 800; color: ${bsm.isComplete ? '#047857' : '#b45309'};">${bsm.coverageLabel}</span>
          </div>
          <div class="summary-row summary-total">
            <span>${bsm.totalLabel}:</span>
            <span>${CatalogEngine.formatBRL(bsm.total)}</span>
          </div>
        </div>

        <div style="margin-top: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px;">
          <div style="font-size: 0.8rem; font-weight: 800; color: #0f172a; margin-bottom: 8px;">
            📊 Comparativo por Filial (Cestas completas primeiro; totais incompletos rotulados como parciais):
          </div>
          ${opt.allSingleMarkets.map((r, idx) => `
            <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-bottom: 1px solid #e2e8f0; font-size: 0.8rem; ${idx === 0 && r.isComplete ? 'background: #ecfdf5; border-radius: 6px; font-weight: 800;' : ''}">
              <div>
                <span>${r.branch.shortName || r.branch.name}</span>
                <span style="font-size: 0.72rem; margin-left: 6px; padding: 2px 6px; border-radius: 10px; background: ${r.isComplete ? '#d1fae5' : '#fef3c7'}; color: ${r.isComplete ? '#065f46' : '#92400e'}; font-weight: 700;">
                  ${r.coverageLabel}
                </span>
              </div>
              <div style="font-weight: 800; color: ${r.isComplete ? '#0f172a' : '#64748b'};">
                ${r.isComplete ? '' : 'Total parcial: '}${CatalogEngine.formatBRL(r.total)}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      html += `
        <div class="cart-summary-box">
          <div class="market-name-tag" style="font-size: 1rem; color: #047857;">
            ⚡ Estratégia dos Menores Preços Individuais Vigentes
          </div>
          <div class="summary-row">
            <span>Preço Médio da Cesta na Região:</span>
            <span style="text-decoration: line-through; color: #64748b;">${CatalogEngine.formatBRL(opt.averageTotal)}</span>
          </div>
          <div class="summary-row">
            <span>Economia Estimada:</span>
            <span style="color: #047857; font-weight: 700;">- ${CatalogEngine.formatBRL(opt.multiSavings)}</span>
          </div>
          <div class="summary-row summary-total">
            <span>Total Combinado:</span>
            <span>${CatalogEngine.formatBRL(opt.multiTotal)}</span>
          </div>
        </div>
      `;
    }

    container.innerHTML = html;
  }

  shareWhatsApp() {
    const opt = this.calculateOptimization();
    if (!opt) return;

    let text = `🛒 *MINHA CESTA COMPARADA - ECONOMIZA COLINA*\n\n`;
    if (this.optimizationMode === 'single') {
      const bsm = opt.bestSingleMarket;
      text += `🏆 *Filial:* ${bsm.market.name}\n`;
      text += `📍 ${bsm.market.address || bsm.market.location}\n`;
      text += `📊 *Cobertura:* ${bsm.coverageLabel}\n`;
      text += `💰 *${bsm.totalLabel}:* ${CatalogEngine.formatBRL(bsm.total)}\n\n`;
    } else {
      text += `⚡ *Economia Máxima (Multi-Lojas):* ${CatalogEngine.formatBRL(opt.multiTotal)}\n\n`;
    }

    text += `*Itens da Cesta:*\n`;
    opt.itemBreakdown.forEach(item => {
      text += `• ${item.quantity}x ${item.product.name} (${CatalogEngine.formatBRL(item.lowestPrice)}/un no ${item.bestMarket.shortName || item.bestMarket.name})\n`;
    });

    text += `\nCompare preços no bairro: ${window.location.origin}${window.location.pathname}`;
    if (typeof CatalogEngine !== 'undefined') {
      CatalogEngine.state.communityMetrics.shareClicks += 1;
      CatalogEngine.saveState();
    }
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
  }

  exportPDF() {
    const opt = this.calculateOptimization();
    if (!opt) return;
    window.print();
  }

  openSavingsCard() {
    const opt = this.calculateOptimization();
    if (!opt) {
      this.showToast('Adicione produtos à cesta para gerar seu cartão de economia!');
      return;
    }

    const modal = document.getElementById('savingsCardModal');
    const body = document.getElementById('savingsCardModalBody');
    if (!modal || !body) return;

    const bsm = opt.bestSingleMarket;
    const totalVal = this.optimizationMode === 'single' ? bsm.total : opt.multiTotal;
    const marketName = this.optimizationMode === 'single' ? bsm.market.name : 'Multi-Mercados (Menores Preços)';

    body.innerHTML = `
      <div style="background: linear-gradient(135deg, #059669 0%, #047857 100%); border-radius: 16px; padding: 20px; color: white; box-shadow: 0 10px 25px rgba(0,0,0,0.3); border: 2px solid #34d399; margin-bottom: 16px;">
        <div style="font-size: 0.78rem; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: #a7f3d0; margin-bottom: 4px;">
          🛒 Economiza Colina • Comparador do Bairro
        </div>
        <div style="font-size: 1.4rem; font-weight: 900; line-height: 1.2; margin-bottom: 10px;">
          ${this.optimizationMode === 'single' ? bsm.totalLabel : 'Total Combinado'}: ${CatalogEngine.formatBRL(totalVal)}
        </div>
        <div style="font-size: 0.85rem; background: rgba(0,0,0,0.25); padding: 8px 12px; border-radius: 10px; margin-bottom: 10px;">
          📍 Filial: <strong>${marketName}</strong>
        </div>
        <div style="font-size: 0.8rem; color: #d1fae5;">
          Cobertura: ${bsm.coverageLabel}
        </div>
      </div>

      <div style="display: flex; gap: 8px; justify-content: center;">
        <button onclick="cart.shareWhatsApp()" style="background: #25d366; color: white; border: none; font-weight: 800; padding: 12px 18px; border-radius: 10px; cursor: pointer; flex: 1;">
          📲 Compartilhar no WhatsApp
        </button>
        <button onclick="closeSavingsCardModal()" style="background: #334155; color: white; border: none; font-weight: 700; padding: 12px 14px; border-radius: 10px; cursor: pointer;">
          Fechar
        </button>
      </div>
    `;
    modal.style.display = 'flex';
  }

  showToast(message) {
    let toast = document.getElementById('toastNotification');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toastNotification';
      toast.style.cssText = `
        position: fixed;
        bottom: 24px;
        right: 24px;
        background: #0f172a;
        color: white;
        padding: 12px 20px;
        border-radius: 12px;
        font-weight: 600;
        font-size: 0.88rem;
        box-shadow: 0 10px 25px rgba(0,0,0,0.2);
        z-index: 3000;
        border: 1px solid #334155;
        display: flex;
        align-items: center;
        gap: 8px;
        transition: all 0.3s ease;
      `;
      document.body.appendChild(toast);
    }
    toast.innerHTML = `✅ ${message}`;
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
    }, 3000);
  }
}

const cart = new ShoppingCart();
document.addEventListener('DOMContentLoaded', () => cart.updateCartBadge());
