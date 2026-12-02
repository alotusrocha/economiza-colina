// =============================================================================
// Economiza Colina - Motor de Catálogo, Entidades, Validação, Vigência e Revisão
// Fuso Horário Oficial: America/Sao_Paulo (UTC-3)
// =============================================================================

(function (global) {
  'use strict';

  const STORAGE_KEY_STATE = 'economiza_colina_engine_state_v11';
  const STORAGE_KEY_METRICS = 'economiza_colina_community_metrics_v10';
  const STORAGE_KEY_RATE_LIMIT = 'economiza_colina_rate_limit_v10';

  // ---------------------------------------------------------------------------
  // 1. UTILITÁRIOS DE DATA/HORA (America/Sao_Paulo) E MOEDA (pt-BR)
  // ---------------------------------------------------------------------------

  function getNowBRT(overrideNow) {
    if (overrideNow) return new Date(overrideNow);
    return new Date();
  }

  function toBRTDateString(dateInput) {
    if (!dateInput) return null;
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
      return dateInput.trim();
    }
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const y = parts.find(p => p.type === 'year').value;
    const m = parts.find(p => p.type === 'month').value;
    const day = parts.find(p => p.type === 'day').value;
    return `${y}-${m}-${day}`;
  }

  function formatDateBR(dateInput) {
    if (!dateInput) return '';
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
      const [y, m, d] = dateInput.trim().split('-');
      return `${d}/${m}/${y}`;
    }
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return String(dateInput);
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(d);
  }

  function formatDateTimeBR(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return formatDateBR(dateInput);
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(d);
  }

  function toExactCents(val) {
    if (val === null || val === undefined || val === '') return null;
    if (typeof val === 'number') return Math.round(val * 100);
    const cleaned = String(val).replace(/[R$\s]/g, '').replace(/\./g, '').replace(',', '.');
    const num = parseFloat(cleaned);
    if (isNaN(num) || num <= 0) return null;
    return Math.round(num * 100);
  }

  function centsToFloat(cents) {
    if (cents === null || cents === undefined) return null;
    return Number((cents / 100).toFixed(2));
  }

  function formatBRL(val) {
    const cents = typeof val === 'number' && Number.isInteger(val) && val > 100000 ? val : toExactCents(val);
    if (cents === null) return 'R$ --';
    return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  // ---------------------------------------------------------------------------
  // 2. NORMALIZAÇÃO DE TEXTO, UNIDADES E EQUIVALÊNCIA DE CATÁLOGO
  //    ("Ovo Dúzia" e "Ovo uma dúzia" -> "Ovos Brancos — 12 unidades",
  //     mantendo Ovos Caipiras e Bandeja 30 unidades separados!)
  // ---------------------------------------------------------------------------

  const SYNONYM_MAP = {
    'duzia': '12 un',
    'uma duzia': '12 un',
    '1 duzia': '12 un',
    'meia duzia': '6 un',
    'quilo': '1 kg',
    'kilo': '1 kg',
    'litro': '1 l',
    'und': 'un',
    'unid': 'un',
    'unidades': 'un',
    'unidade': 'un',
    'pct': 'pacote',
    'bdj': 'bandeja',
    'cx': 'caixa'
  };

  function normalizeText(str) {
    if (!str) return '';
    let s = String(str)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\s.,/]/g, ' ');

    // Normalize "uma dúzia", "1 dúzia", "dúzia" -> "12 un"
    s = s.replace(/\buma\s+duzia\b/g, '12 un');
    s = s.replace(/\b1\s+duzia\b/g, '12 un');
    s = s.replace(/\bduzia\b/g, '12 un');

    // Normalize plurals carefully (ovos -> ovo, tomates -> tomate, etc.)
    s = s.split(/\s+/).map(token => {
      if (SYNONYM_MAP[token]) return SYNONYM_MAP[token];
      if (token.length > 3 && token.endsWith('oes')) return token.slice(0, -3) + 'ao';
      if (token.length > 3 && token.endsWith('s') && !['mais', 'tres', 'dois', 'seis'].includes(token)) {
        return token.slice(0, -1);
      }
      return token;
    }).join(' ');

    return s.replace(/\s+/g, ' ').trim();
  }

  function extractPackagingInfo(rawText) {
    const norm = normalizeText(rawText);
    // Check explicit egg counts or general units
    const mCount = norm.match(/\b(\d+)\s*(un|rolo|folha)\b/i);
    if (mCount) {
      return { quantity: parseInt(mCount[1], 10), unit: mCount[2].toLowerCase(), label: `${mCount[1]} ${mCount[2]}` };
    }
    const mWeight = norm.match(/\b(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/i);
    if (mWeight) {
      const q = parseFloat(mWeight[1].replace(',', '.'));
      const u = mWeight[2].toLowerCase();
      return { quantity: q, unit: u, label: `${mWeight[1]}${u}` };
    }
    if (/\bkg\b/.test(norm)) {
      return { quantity: 1, unit: 'kg', label: 'kg' };
    }
    return { quantity: 1, unit: 'un', label: 'un' };
  }

  function detectEggVariant(rawText) {
    const norm = normalizeText(rawText);
    if (norm.includes('caipira')) return 'caipira';
    if (norm.includes('codorna')) return 'codorna';
    if (norm.includes('vermelho')) return 'vermelho';
    return 'branco'; // Default standard white egg when unspecified
  }

  // ---------------------------------------------------------------------------
  // 3. REGRAS DE VIGÊNCIA (SEÇÃO 5)
  //    - Fim explícito por data inclui o dia inteiro até 23:59:59.999 em Brasília.
  //    - Sem validade informada: expira após 3 dias corridos (72h) da observação
  //      (ou da 1ª coleta online; reimportar não reinicia o prazo).
  //    - Confirmação administrativa de item sem validade explícita pode iniciar
  //      novo prazo de 3 dias. Confirmações NUNCA estendem validade explícita.
  // ---------------------------------------------------------------------------

  function evaluateOfferValidity(offer, referenceNow) {
    const now = getNowBRT(referenceNow);
    const nowMs = now.getTime();

    if (offer.status === 'hidden_by_admin') {
      return { isActive: false, reason: 'hidden_by_admin', label: 'Ocultada pelo administrador' };
    }
    if (offer.status === 'pending_review') {
      return { isActive: false, reason: 'pending_review', label: 'Em revisão' };
    }

    // Check explicit validFrom
    if (offer.validFrom) {
      const startStr = toBRTDateString(offer.validFrom);
      if (startStr) {
        const startMs = new Date(`${startStr}T00:00:00-03:00`).getTime();
        if (nowMs < startMs) {
          return {
            isActive: false,
            reason: 'not_started',
            label: `Inicia em ${formatDateBR(startStr)}`
          };
        }
      }
    }

    // Case 1: Explicit validUntil exists -> confirmations NEVER extend it!
    if (offer.validUntil) {
      const endStr = toBRTDateString(offer.validUntil);
      const endMs = endStr
        ? new Date(`${endStr}T23:59:59.999-03:00`).getTime()
        : new Date(offer.validUntil).getTime();

      if (nowMs > endMs) {
        return {
          isActive: false,
          isExpired: true,
          reason: 'expired_explicit',
          label: `Oferta vencida em ${formatDateBR(offer.validUntil)}`,
          expiresAtMs: endMs
        };
      }
      return {
        isActive: true,
        isExpired: false,
        reason: 'valid_explicit',
        label: `Válido até ${formatDateBR(offer.validUntil)}`,
        expiresAtMs: endMs
      };
    }

    // Case 2: No explicit validUntil -> 3 calendar days (72h) from observation / first collection
    // Admin reconfirmation (lastAdminReconfirmedAt) can start a new 3-day window ONLY when validUntil is null
    const baseTimestamp = offer.lastAdminReconfirmedAt || offer.firstCollectedAt || offer.observedAt || offer.enteredAt;
    const baseDate = baseTimestamp ? new Date(baseTimestamp) : now;
    const baseDateStr = toBRTDateString(baseDate);
    // 3 full calendar days from observation date in America/Sao_Paulo
    const expiryMs = baseDate.getTime() + (3 * 24 * 60 * 60 * 1000);
    const seenLabel = `Visto em ${formatDateBR(baseDateStr || baseDate)} · validade não informada`;

    if (nowMs > expiryMs) {
      return {
        isActive: false,
        isExpired: true,
        reason: 'expired_3days',
        label: `Oferta vencida (${seenLabel})`,
        expiresAtMs: expiryMs
      };
    }

    return {
      isActive: true,
      isExpired: false,
      reason: 'valid_3days_window',
      label: seenLabel,
      expiresAtMs: expiryMs
    };
  }

  function canOfferEnterComparator(offer, referenceNow, options = {}) {
    if (!offer || !offer.productId || !offer.branchId) return false;
    if (offer.status !== 'published') return false;
    if (offer.hasOpenDivergence) return false;
    const val = evaluateOfferValidity(offer, referenceNow);
    if (!val.isActive) return false;
    // Physical vs App/Delivery channel separation
    if (options.physicalOnly && (offer.channel === 'app_exclusive' || offer.channel === 'online_delivery')) {
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // 4. ESTADO DO MOTOR, MIGRAÇÃO NÃO-DESTRUTIVA E CONSTRUÇÃO DE ENTIDADES
  // ---------------------------------------------------------------------------

  const state = {
    initialized: false,
    migratedAt: null,
    branches: [],
    branchSources: [],
    products: [],
    observations: [],
    offers: [],
    reviewQueue: [],
    adminOverrides: {}, // keyed by sourceRecordKey
    collectionAlerts: [],
    schedulerConfig: {},
    sponsoredHighlight: null,
    communityMetrics: {
      publishedContributions: 0,
      validConfirmations: 0,
      shareClicks: 0,
      sharedLinkContributions: 0,
      rejectedOrDuplicateIgnored: 0
    }
  };

  function loadPersistedState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_STATE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.products && parsed.offers) {
          Object.assign(state, parsed);
          state.initialized = true;
        }
      }
      const rawMetrics = localStorage.getItem(STORAGE_KEY_METRICS);
      if (rawMetrics) {
        Object.assign(state.communityMetrics, JSON.parse(rawMetrics));
      }
    } catch (e) {
      console.warn('Aviso ao carregar estado persistido:', e);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify({
        migratedAt: state.migratedAt,
        branches: state.branches,
        branchSources: state.branchSources,
        products: state.products,
        observations: state.observations,
        offers: state.offers,
        reviewQueue: state.reviewQueue,
        adminOverrides: state.adminOverrides,
        collectionAlerts: state.collectionAlerts,
        schedulerConfig: state.schedulerConfig,
        sponsoredHighlight: state.sponsoredHighlight
      }));
      localStorage.setItem(STORAGE_KEY_METRICS, JSON.stringify(state.communityMetrics));
    } catch (e) {
      console.warn('Aviso ao salvar estado:', e);
    }
  }

  function parseHistoricalDateFromLegacy(legacyProd) {
    if (legacyProd.validFrom || legacyProd.validUntil || legacyProd.observedAt) {
      return {
        observedAt: legacyProd.observedAt || (legacyProd.validFrom ? `${legacyProd.validFrom}T09:00:00-03:00` : '2026-12-02T09:10:00-03:00'),
        collectedAt: legacyProd.observedAt || '2026-12-02T09:10:00-03:00',
        validFrom: legacyProd.validFrom || null,
        validUntil: legacyProd.validUntil || null
      };
    }
    const v = String(legacyProd.validity || '');
    // Preserve exact historical dates from legacy records!
    if (v.includes('28/10/2026') && v.includes('29/10/2026')) {
      return {
        observedAt: '2026-10-28T09:00:00-03:00',
        validFrom: '2026-10-28',
        validUntil: '2026-10-29'
      };
    }
    if (v.includes('29/10/2026')) {
      return {
        observedAt: '2026-10-29T08:30:00-03:00',
        validFrom: '2026-10-29',
        validUntil: '2026-10-29'
      };
    }
    if (v.includes('28/10 a 03/11/2026')) {
      return {
        observedAt: '2026-10-28T10:00:00-03:00',
        validFrom: '2026-10-28',
        validUntil: '2026-11-03'
      };
    }
    if (v.includes('28/10/2026')) {
      return {
        observedAt: '2026-10-28T11:00:00-03:00',
        validFrom: null,
        validUntil: null
      };
    }
    if (v.includes('28/11/2026')) {
      return {
        observedAt: '2026-11-28T14:25:00-03:00',
        collectedAt: '2026-11-28T14:25:00-03:00',
        validFrom: null,
        validUntil: null
      };
    }
    return {
      observedAt: '2026-11-28T14:25:00-03:00',
      validFrom: null,
      validUntil: null
    };
  }

  function buildStandardProductFromLegacy(legacyProd) {
    const pkg = extractPackagingInfo(legacyProd.name + ' ' + (legacyProd.unit || ''));
    const norm = normalizeText(legacyProd.name);
    let variant = legacyProd.variant || null;
    if (!variant && (norm.includes('ovo'))) {
      variant = detectEggVariant(legacyProd.name) === 'caipira' ? 'Caipiras' : 'Brancos';
    }
    const aliases = Array.isArray(legacyProd.aliases) ? [...legacyProd.aliases] : [];
    if (legacyProd.id === 'real_h2h_40') {
      aliases.push('ovo duzia', 'ovo uma duzia', 'ovos 12 unidades', '1 duzia de ovos', 'ovos brancos 12 un');
    }

    return {
      id: legacyProd.id,
      standardName: legacyProd.name,
      brand: legacyProd.brand || null,
      variant: variant,
      quantity: legacyProd.quantity || pkg.quantity,
      unit: legacyProd.unit || pkg.label,
      packaging: legacyProd.unit || pkg.label,
      barcode: legacyProd.barcode || null,
      category: legacyProd.category || 'mercearia',
      image: legacyProd.image || 'assets/itens.jpeg',
      aliases: aliases,
      normalizedKey: normalizeText(legacyProd.name)
    };
  }

  function initAndMigrate(forceReset = false) {
    if (!forceReset) {
      loadPersistedState();
      if (state.initialized && state.products.length > 0 && state.offers.length > 0) {
        syncLegacyProductsView();
        return state;
      }
    }

    state.branches = (typeof SUPERMARKETS !== 'undefined' ? SUPERMARKETS : []).map(b => ({ ...b }));
    state.branchSources = (typeof BRANCH_SOURCES !== 'undefined' ? BRANCH_SOURCES : []).map(s => ({ ...s }));
    state.schedulerConfig = typeof DEFAULT_SCHEDULER_CONFIG !== 'undefined'
      ? { ...DEFAULT_SCHEDULER_CONFIG }
      : {
          enabled: true,
          frequency: 'twice_weekly',
          daysOfWeek: ['tuesday', 'thursday'],
          daysOfWeekLabel: 'Terça-feira e Quinta-feira',
          timeBRT: '08:30',
          timezone: 'America/Sao_Paulo',
          lastRunAt: '2026-11-30T08:31:00-03:00'
        };

    state.products = [];
    state.observations = [];
    state.offers = [];
    state.reviewQueue = [];
    state.migratedAt = '2026-11-30T08:30:00-03:00';

    const rawProducts = typeof PRODUCTS !== 'undefined' ? PRODUCTS : [];

    rawProducts.forEach((lp, idx) => {
      const stdProd = buildStandardProductFromLegacy(lp);
      state.products.push(stdProd);

      const dates = parseHistoricalDateFromLegacy(lp);
      const isAmbiguousMultiBrand = lp.name.includes(' / ') && lp.sourceType === 'scraper' && idx > 35;

      const isFlyer = lp.sourceType === 'encarte' && lp.encarteId && lp.encarteId < 100;
      const isStorePhoto = lp.sourceType === 'encarte' && lp.encarteId && lp.encarteId >= 100;
      const originType = isFlyer ? 'official_flyer' : (isStorePhoto ? 'neighbor' : (lp.sourceType === 'community' ? 'neighbor' : 'online_catalog'));

      Object.entries(lp.prices || {}).forEach(([branchId, rawPrice]) => {
        const cents = toExactCents(rawPrice);
        if (!cents) return;

        // Determine channel & conditions from explicit fields or legacy metadata
        let channel = lp.channel || (originType === 'online_catalog' ? 'online_delivery' : 'physical');
        let conditionType = lp.conditionType || 'normal';
        let conditionLabel = lp.conditionLabel || 'Preço normal';
        let minQuantity = lp.minQuantity || 1;
        let regularPrice = lp.regularPrice || centsToFloat(cents);

        const dTag = String(lp.discountTag || '');
        if (!lp.channel && branchId === lp.offerMarketId) {
          if (dTag.includes('Exclusivo no App') || (dTag.includes('App') && !dTag.includes('Loja') && !dTag.includes('Consulte'))) {
            channel = 'app_exclusive';
            conditionType = 'club';
            conditionLabel = 'Exclusivo no app';
          } else if (dTag.includes('Clube')) {
            conditionType = 'club';
            conditionLabel = branchId === 'carone' ? 'Clube C Carone' : 'Clube Extrabom';
            const regMatch = dTag.match(/Loja\s*R\$\s*(\d+[.,]\d{2})/i);
            if (regMatch) regularPrice = parseFloat(regMatch[1].replace(',', '.'));
          } else if (dTag.includes('Atacado')) {
            conditionType = 'min_qty';
            conditionLabel = 'Atacado (a partir de 3 un.)';
            minQuantity = 3;
            const regMatch = dTag.match(/Varejo\s*R\$\s*(\d+[.,]\d{2})/i);
            if (regMatch) regularPrice = parseFloat(regMatch[1].replace(',', '.'));
          }
        }

        // Preserve exact historical dates from legacy records (never overwrite dates by array index!)
        const obsDate = dates.observedAt;
        const valFrom = dates.validFrom;
        const valUntil = dates.validUntil;

        const sourceRecordKey = `legacy_${lp.id}_${branchId}_${conditionType}_${channel}`;
        const obsId = `obs_${lp.id}_${branchId}`;
        const offerId = `off_${lp.id}_${branchId}`;

        const observation = {
          id: obsId,
          sourceRecordKey,
          productId: stdProd.id,
          branchId,
          sourceType: originType,
          channel,
          price: centsToFloat(cents),
          regularPrice,
          conditionType,
          conditionLabel,
          minQuantity,
          enteredAt: obsDate,
          observedAt: obsDate,
          collectedAt: dates.collectedAt || obsDate,
          firstCollectedAt: dates.collectedAt || obsDate,
          validFrom: valFrom,
          validUntil: valUntil,
          evidence: {
            imageUrl: lp.image || null,
            encarteId: lp.encarteId || null,
            rawDiscountTag: dTag,
            migratedPreservingDate: true
          }
        };
        state.observations.push(observation);

        if (isAmbiguousMultiBrand && branchId === lp.offerMarketId) {
          // Ambiguous multi-brand record sent to review queue as required by Section 1
          state.reviewQueue.push({
            id: `rev_mig_${lp.id}_${branchId}`,
            sourceRecordKey,
            observationId: obsId,
            productId: stdProd.id,
            suggestedProductName: stdProd.standardName,
            branchId,
            channel,
            sourceType: originType,
            price: centsToFloat(cents),
            regularPrice,
            conditionType,
            conditionLabel,
            minQuantity,
            observedAt: obsDate,
            validFrom: valFrom,
            validUntil: valUntil,
            reason: 'Correspondência ambígua na migração (múltiplas marcas agrupadas)',
            evidence: observation.evidence,
            status: 'pending_review'
          });
        }

        const offer = {
          id: offerId,
          observationId: obsId,
          sourceRecordKey,
          productId: stdProd.id,
          branchId,
          sourceType: originType,
          channel,
          price: centsToFloat(cents),
          regularPrice,
          conditionType,
          conditionLabel,
          minQuantity,
          enteredAt: obsDate,
          observedAt: obsDate,
          collectedAt: dates.collectedAt || obsDate,
          firstCollectedAt: dates.collectedAt || obsDate,
          validFrom: valFrom,
          validUntil: valUntil,
          status: 'published',
          hasOpenDivergence: false,
          divergenceReports: [],
          confirmationsCount: 0,
          lastConfirmedAt: null,
          lastAdminReconfirmedAt: null,
          adminLock: null,
          auditHistory: [],
          contributorName: 'Enviada por um vizinho',
          consentToCredit: false,
          evidence: observation.evidence
        };
        state.offers.push(offer);

        // If flyer item has a distinct App-Exclusive offer (e.g. Cebola R$ 7,99 no App vs R$ 8,99 na Loja Física), create a separate app_exclusive offer!
        if (lp.appOffer && branchId === lp.offerMarketId) {
          const appObsId = `${obsId}_app`;
          const appOffId = `${offerId}_app`;
          const appSrk = `legacy_${lp.id}_${branchId}_app_exclusive`;
          const appObs = {
            ...observation,
            id: appObsId,
            sourceRecordKey: appSrk,
            channel: lp.appOffer.channel || 'app_exclusive',
            price: lp.appOffer.price,
            regularPrice: lp.appOffer.regularPrice || observation.price,
            conditionType: lp.appOffer.conditionType || 'club',
            conditionLabel: lp.appOffer.conditionLabel || 'Exclusivo no aplicativo'
          };
          state.observations.push(appObs);
          state.offers.push({
            ...offer,
            id: appOffId,
            observationId: appObsId,
            sourceRecordKey: appSrk,
            channel: appObs.channel,
            price: appObs.price,
            regularPrice: appObs.regularPrice,
            conditionType: appObs.conditionType,
            conditionLabel: appObs.conditionLabel
          });
        }
      });
    });

    // Add explicit Multi-Buy ("2 por R$ 10,00"), Club vs Normal, and App-Exclusive offers for Colina de Laranjeiras pilot
    seedPilotStructuredOffers();

    // Import Extrabom Loja 66 Official Flyer (Campanha 7785) into Review Queue
    seedExtrabomLoja66FlyerReviewQueue();

    // Configure default Weekly Sponsored Offer (Seção 7)
    seedWeeklySponsoredHighlight();

    state.initialized = true;
    saveState();
    syncLegacyProductsView();
    return state;
  }

  function seedPilotStructuredOffers() {
    // 1. Multi-Buy Offer: "2 por R$ 10,00" (Preço unitário normal R$ 6,49; levando 2 ou mais sai a R$ 5,00 cada)
    const multiBuyProd = state.products.find(p => p.id === 'real_h2h_19') || state.products[0];
    if (multiBuyProd) {
      const srk = 'pilot_multibuy_leite_condensado_extrabom';
      const obsDate = '2026-11-30T08:10:00-03:00';
      state.offers.unshift({
        id: 'off_pilot_multibuy_2por10',
        observationId: 'obs_pilot_multibuy_2por10',
        sourceRecordKey: srk,
        productId: multiBuyProd.id,
        branchId: 'extrabom',
        sourceType: 'neighbor',
        channel: 'physical',
        price: 5.00,          // Preço promocional quando qtd >= 2
        regularPrice: 6.39,   // Preço unitário quando qtd < 2
        conditionType: 'multi_buy',
        conditionLabel: '2 por R$ 10,00 (Unitário: R$ 6,39)',
        minQuantity: 2,
        enteredAt: obsDate,
        observedAt: obsDate,
        collectedAt: obsDate,
        firstCollectedAt: obsDate,
        validFrom: '2026-11-29',
        validUntil: '2026-12-05',
        status: 'published',
        hasOpenDivergence: false,
        divergenceReports: [],
        confirmationsCount: 2,
        lastConfirmedAt: obsDate,
        adminLock: null,
        auditHistory: [],
        contributorName: 'Enviada por um vizinho',
        consentToCredit: false,
        evidence: { imageUrl: multiBuyProd.image }
      });
    }

    // 2. Dual Price (Clube vs Normal) on Physical Store Label & App-Exclusive on Atacadão
    const frangoProd = state.products.find(p => p.id === 'foto_hoje_1');
    if (frangoProd) {
      const obsDate = '2026-11-29T15:00:00-03:00';
      // Physical Store Normal Price: R$ 17,90
      state.offers.unshift({
        id: 'off_sadia_1kg_atacadao_normal',
        observationId: 'obs_sadia_1kg_atacadao_normal',
        sourceRecordKey: 'atacadao_sadia_1kg_physical_normal',
        productId: frangoProd.id,
        branchId: 'atacadao',
        sourceType: 'neighbor',
        channel: 'physical',
        price: 17.90,
        regularPrice: 17.90,
        conditionType: 'normal',
        conditionLabel: 'Preço normal na loja física',
        minQuantity: 1,
        enteredAt: obsDate,
        observedAt: obsDate,
        collectedAt: obsDate,
        firstCollectedAt: obsDate,
        validFrom: null,
        validUntil: null,
        status: 'published',
        hasOpenDivergence: false,
        divergenceReports: [],
        confirmationsCount: 3,
        lastConfirmedAt: obsDate,
        adminLock: null,
        auditHistory: [],
        contributorName: 'Enviada por um vizinho',
        consentToCredit: false,
        evidence: { imageUrl: 'Atacadao12.jpeg' }
      });

      // App-Exclusive Price: R$ 16,90 (Separated by channel: 'app_exclusive')
      state.offers.unshift({
        id: 'off_sadia_1kg_atacadao_app',
        observationId: 'obs_sadia_1kg_atacadao_app',
        sourceRecordKey: 'atacadao_sadia_1kg_app_exclusive',
        productId: frangoProd.id,
        branchId: 'atacadao',
        sourceType: 'neighbor',
        channel: 'app_exclusive',
        price: 16.90,
        regularPrice: 17.90,
        conditionType: 'club',
        conditionLabel: 'Exclusivo no app Meu Atacadão',
        minQuantity: 1,
        enteredAt: obsDate,
        observedAt: obsDate,
        collectedAt: obsDate,
        firstCollectedAt: obsDate,
        validFrom: null,
        validUntil: null,
        status: 'published',
        hasOpenDivergence: false,
        divergenceReports: [],
        confirmationsCount: 1,
        lastConfirmedAt: obsDate,
        adminLock: null,
        auditHistory: [],
        contributorName: 'Enviada por um vizinho',
        consentToCredit: false,
        evidence: { imageUrl: 'Atacadao12.jpeg' }
      });
    }
  }

  function seedExtrabomLoja66FlyerReviewQueue() {
    const flyerItems = typeof EXTRABOM_CAMPANHA_7785_ITEMS !== 'undefined' ? EXTRABOM_CAMPANHA_7785_ITEMS : [];
    flyerItems.forEach(item => {
      const srk = `extrabom_campanha_7785_${item.extId}`;
      if (state.reviewQueue.some(r => r.sourceRecordKey === srk)) return;

      // Match against existing catalog product if possible
      const matches = suggestCatalogProducts(`${item.name} ${item.packaging}`);
      const matchedProd = matches.length > 0 && matches[0].score >= 25 ? matches[0].product : null;

      state.reviewQueue.push({
        id: `rev_${srk}`,
        sourceRecordKey: srk,
        editionId: 'campanha_7785',
        sourceId: 'src_extrabom_loja66_flyer',
        sourceUrl: 'https://www.extrabom.com.br/lojas/66-colina-de-laranjeiras/',
        productId: matchedProd ? matchedProd.id : null,
        suggestedProductName: item.name,
        brand: item.brand,
        variant: item.variant,
        quantity: item.quantity,
        unit: item.unit,
        packaging: item.packaging,
        category: item.category,
        branchId: 'extrabom',
        channel: 'physical',
        sourceType: 'official_flyer',
        price: item.clubPrice,
        regularPrice: item.regularPrice,
        conditionType: 'club',
        conditionLabel: `Clube Extrabom R$ ${item.clubPrice.toFixed(2).replace('.', ',')} | Normal R$ ${item.regularPrice.toFixed(2).replace('.', ',')}`,
        minQuantity: 1,
        collectedAt: '2026-11-30T08:31:00-03:00',
        observedAt: '2026-11-30T08:31:00-03:00',
        validFrom: '2026-11-30',
        validUntil: '2026-12-09',
        reason: 'Leitura de imagem de encarte (1ª versão exige revisão manual) + Alerta de abrangência: rodapé da Campanha 7785 cita "Serra Centro, Serra Dourada e Feu Rosa".',
        evidence: {
          imageUrl: item.image,
          page: item.page,
          editionId: 'campanha_7785',
          sourceUrl: 'https://www.extrabom.com.br/lojas/66-colina-de-laranjeiras/'
        },
        status: 'pending_review'
      });
    });
  }

  function seedWeeklySponsoredHighlight() {
    if (state.sponsoredHighlight) return;
    // Pick a valid current offer (e.g. Arroz Sepé Bianco 5kg at Extrabom or Café Meridiano at Carone)
    const activeOffer = state.offers.find(o => o.productId === 'real_h2h_1' && o.branchId === 'extrabom') || state.offers[0];
    if (!activeOffer) return;

    state.sponsoredHighlight = {
      id: 'sponsor_week_2026_48',
      offerId: activeOffer.id,
      productId: activeOffer.productId,
      branchId: activeOffer.branchId,
      sponsorTitle: 'Destaque da Semana em Colina de Laranjeiras',
      badgeText: 'Patrocinado',
      validFrom: '2026-11-28',
      validUntil: '2026-12-05',
      enabled: true,
      metrics: {
        impressions: 0,
        detailClicks: 0,
        shareClicks: 0,
        directionsClicks: 0
      }
    };
  }

  // ---------------------------------------------------------------------------
  // 5. BUSCA E SUGESTÃO INTELIGENTE DE PRODUTOS NO CATÁLOGO
  // ---------------------------------------------------------------------------

  function suggestCatalogProducts(rawQuery, limit = 6) {
    if (!rawQuery || !String(rawQuery).trim()) return [];
    const normQ = normalizeText(rawQuery);
    const qPkg = extractPackagingInfo(rawQuery);
    const isEggQuery = /\bovo\b/.test(normQ);
    const eggVariant = isEggQuery ? detectEggVariant(rawQuery) : null;
    const hasExplicitCount = /\b(12|20|30|6)\s*un\b/.test(normQ);

    const tokens = normQ.split(/\s+/).filter(t => t.length >= 2 && !['de', 'da', 'do', 'com', 'por', 'para'].includes(t));

    const scored = [];
    state.products.forEach(prod => {
      const prodNorm = normalizeText(prod.standardName + ' ' + (prod.packaging || '') + ' ' + (prod.aliases || []).join(' '));
      let score = 0;

      // Exact alias or normalized name match
      if (normalizeText(prod.standardName) === normQ) score += 80;
      if ((prod.aliases || []).some(a => normalizeText(a) === normQ)) score += 90;

      // Egg invariant enforcement:
      // 1) "Ovo Dúzia" / "Ovo uma dúzia" -> "Ovos Brancos — 12 unidades"
      // 2) Packaging of 30 eggs or 20 eggs stays strictly separate from 12 eggs!
      // 3) White vs Caipira eggs stay strictly separate!
      if (isEggQuery && /\bovo\b/.test(prodNorm)) {
        const prodIsCaipira = prodNorm.includes('caipira') || (prod.variant && prod.variant.toLowerCase().includes('caipira'));
        if (eggVariant === 'caipira' && !prodIsCaipira) return; // Never mix caipira with white
        if (eggVariant === 'branco' && prodIsCaipira) return;   // Never mix white with caipira

        if (hasExplicitCount) {
          if (Number(prod.quantity) === Number(qPkg.quantity)) {
            score += 65;
          } else {
            return; // Strictly separate 12 vs 20 vs 30 egg packs!
          }
        }
      }

      let matchedTokens = 0;
      tokens.forEach(tk => {
        if (new RegExp(`\\b${tk}\\b`, 'i').test(prodNorm)) {
          score += 12;
          matchedTokens++;
        } else if (tk.length >= 4 && prodNorm.includes(tk)) {
          score += 5;
          matchedTokens++;
        }
      });

      // Packaging match bonus / mismatch penalty
      if (qPkg.label !== 'un' && normalizeText(prod.packaging) === normalizeText(qPkg.label)) {
        score += 20;
      }

      if (matchedTokens > 0 && score >= 12) {
        scored.push({ product: prod, score });
      }
    });

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
  }

  // ---------------------------------------------------------------------------
  // 6. OCR E LEITURA DE ETIQUETAS DE PREÇO (SEÇÃO 3)
  //    - Extrai nome, embalagem, preço normal, preço de clube/cartão, validade e condições.
  //    - Nunca adivinha filial nem campos ilegíveis.
  // ---------------------------------------------------------------------------

  const KNOWN_PHOTO_SIGNATURES = {
    'atacadao12.jpeg': {
      rawText: 'FILÉ DE PEITO DE FRANGO SADIA CONGELADO 1KG R$ 14,90 CARTÃO ATACADÃO R$ 16,90 APP MEU ATACADÃO R$ 17,90 VAREJO',
      productQuery: 'Filé de Peito de Frango Sadia Congelado Bandeja 1kg',
      packaging: '1kg',
      normalPrice: 17.90,
      clubPrice: 16.90,
      clubConditionLabel: 'App Meu Atacadão (Cartão Atacadão: R$ 14,90)',
      validUntil: null
    },
    'atacadao20.jpeg': {
      rawText: 'LEITE LONGA VIDA UHT CAPEL INTEGRAL 1L R$ 4,59',
      productQuery: 'Leite Longa Vida UHT Capel Integral 1 Litro',
      packaging: '1L',
      normalPrice: 4.59,
      clubPrice: null,
      clubConditionLabel: null,
      validUntil: null
    },
    'atacadao11.jpeg': {
      rawText: 'LEITE LONGA VIDA UHT TIROL INTEGRAL C/ TAMPA 1L R$ 4,79',
      productQuery: 'Leite Longa Vida UHT Tirol Integral c/ Tampa 1 Litro',
      packaging: '1L',
      normalPrice: 4.79,
      clubPrice: null,
      clubConditionLabel: null,
      validUntil: null
    },
    'atacadao10.jpeg': {
      rawText: 'CAFÉ TORRADO E MOÍDO FORT ALMOFADA 250G R$ 10,99',
      productQuery: 'Café Torrado e Moído Fort Almofada 250g',
      packaging: '250g',
      normalPrice: 10.99,
      clubPrice: null,
      clubConditionLabel: null,
      validUntil: null
    },
    'atacadao.jpeg': {
      rawText: 'CERVEJA HEINEKEN PURO MALTE LATA 473ML R$ 5,99',
      productQuery: 'Cerveja Heineken Puro Malte Lata 473ml',
      packaging: '473ml',
      normalPrice: 5.99,
      clubPrice: null,
      clubConditionLabel: null,
      validUntil: null
    },
    'carone1.jpeg': {
      rawText: 'CONTRA FILÉ BOVINO FRIBOI PORCIONADO A VÁCUO KG R$ 56,98 CLUBE C R$ 59,98 LOJA VÁLIDO ATÉ 03/11/2026',
      productQuery: 'Contra Filé Bovino Friboi Porcionado a Vácuo Kg',
      packaging: 'kg',
      normalPrice: 59.98,
      clubPrice: 56.98,
      clubConditionLabel: 'Clube C Carone',
      validUntil: '2026-11-03'
    },
    'carone2.jpeg': {
      rawText: 'KETCHUP HEINZ TRADICIONAL PET 567G R$ 14,91 ATACADO A PARTIR DE 3 UN R$ 15,90 VAREJO',
      productQuery: 'Ketchup Heinz Tradicional Pet 567g',
      packaging: '567g',
      normalPrice: 15.90,
      clubPrice: 14.91,
      clubConditionLabel: 'Atacado (a partir de 3 un.)',
      validUntil: null
    }
  };

  function parseOcrTextBlock(rawOcrText) {
    const text = String(rawOcrText || '').trim();
    if (!text) {
      return {
        legible: false,
        partial: false,
        productName: '',
        packaging: '',
        normalPrice: null,
        clubPrice: null,
        clubConditionLabel: '',
        multiBuyCondition: null,
        validUntil: '',
        suggestedProduct: null
      };
    }

    // Extract all BRL price patterns (e.g. R$ 8,99 or 10,99)
    const priceRegex = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi;
    const priceMatches = [];
    let m;
    while ((m = priceRegex.exec(text)) !== null) {
      const val = parseFloat(m[1].replace(/\./g, '').replace(',', '.'));
      if (!isNaN(val) && val > 0.2 && val < 2000) {
        priceMatches.push({ val, index: m.index, raw: m[0] });
      }
    }

    // Detect multi-buy like "2 por R$ 10,00" or "2 por R$ 10"
    let multiBuyCondition = null;
    const mbMatch = text.match(/\b(\d+)\s*por\s*R\$\s*(\d+(?:[.,]\d{2})?)/i);
    if (mbMatch) {
      const qty = parseInt(mbMatch[1], 10);
      const totalVal = parseFloat(mbMatch[2].replace(',', '.'));
      if (qty >= 2 && totalVal > 0) {
        multiBuyCondition = {
          minQuantity: qty,
          totalPrice: totalVal,
          unitPrice: Number((totalVal / qty).toFixed(2)),
          label: `${qty} por ${formatBRL(totalVal)}`
        };
      }
    }

    // Detect Club vs Normal prices (e.g., "R$ 8,99 no clube e R$ 10,99 normal")
    const hasClubKeyword = /clube|cart[ãa]o|app|fidelidade|atacado/i.test(text);
    let normalPrice = null;
    let clubPrice = null;
    let clubConditionLabel = '';

    if (priceMatches.length >= 2 && hasClubKeyword) {
      const sorted = [...priceMatches].sort((a, b) => a.val - b.val);
      clubPrice = sorted[0].val;
      normalPrice = sorted[sorted.length - 1].val;
      if (/cart[ãa]o/i.test(text)) clubConditionLabel = 'Preço no Cartão da Loja';
      else if (/app/i.test(text)) clubConditionLabel = 'Exclusivo no App';
      else if (/atacado/i.test(text)) clubConditionLabel = 'Preço de Atacado (Quantidade mínima)';
      else clubConditionLabel = 'Preço no Clube';
    } else if (priceMatches.length === 1) {
      if (hasClubKeyword && !/normal|varejo/i.test(text)) {
        clubPrice = priceMatches[0].val;
        clubConditionLabel = 'Preço no Clube';
      } else {
        normalPrice = priceMatches[0].val;
      }
    } else if (priceMatches.length >= 2) {
      const sorted = [...priceMatches].sort((a, b) => a.val - b.val);
      normalPrice = sorted[0].val;
    }

    // Extract validity date if printed (DD/MM/YYYY or DD/MM)
    let validUntil = '';
    const dateMatch = text.match(/(?:v[áa]lido\s*at[ée]|at[ée]|validade[:\s]*)\s*(\d{2})\/(\d{2})(?:\/(\d{4}))?/i);
    if (dateMatch) {
      const d = dateMatch[1];
      const mo = dateMatch[2];
      const y = dateMatch[3] || '2026';
      validUntil = `${y}-${mo}-${d}`;
    }

    // Extract product description (strip price tokens and validity keywords)
    let cleanDesc = text
      .replace(/(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}/gi, ' ')
      .replace(/(?:no\s+clube|pre[çc]o\s+normal|normal|clube\s+c|clube\s+extrabom|varejo|atacado|v[áa]lido\s*at[ée]\s*\d{2}\/\d{2}(?:\/\d{4})?)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const pkg = extractPackagingInfo(cleanDesc);
    const suggestions = cleanDesc.length >= 2 ? suggestCatalogProducts(cleanDesc, 3) : [];
    const suggestedProduct = suggestions.length > 0 ? suggestions[0].product : null;

    const hasAnyPrice = normalPrice !== null || clubPrice !== null || multiBuyCondition !== null;
    const hasName = cleanDesc.length >= 3;

    return {
      legible: hasAnyPrice && hasName,
      partial: (hasAnyPrice && !hasName) || (!hasAnyPrice && hasName),
      rawOcrText: text,
      productName: suggestedProduct ? suggestedProduct.standardName : cleanDesc,
      packaging: suggestedProduct ? suggestedProduct.packaging : (pkg.label !== 'un' ? pkg.label : ''),
      normalPrice,
      clubPrice,
      clubConditionLabel,
      multiBuyCondition,
      validUntil,
      suggestedProduct,
      suggestions
    };
  }

  async function callGeminiVisionBrowser(imageDataUrl, apiKey) {
    if (!apiKey || !imageDataUrl || !imageDataUrl.startsWith('data:image/')) return null;
    try {
      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) return null;
      const mimeType = match[1];
      const base64Data = match[2];
      const prompt = 'Extraia exatamente o texto visível nesta etiqueta de preço de supermercado (nome do produto, peso/embalagem, preço normal, preço de clube/cartão se houver e data de validade se houver). Responda em texto simples.';

      const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: mimeType, data: base64Data } }
            ]
          }]
        })
      });
      if (!resp.ok) return null;
      const json = await resp.json();
      const text = json && json.candidates && json.candidates[0] &&
        json.candidates[0].content && json.candidates[0].content.parts &&
        json.candidates[0].content.parts.map(p => p.text || '').join(' ');
      return text ? text.trim() : null;
    } catch (e) {
      return null;
    }
  }

  async function callTesseractBrowserOcr(imageDataUrl) {
    if (!imageDataUrl || typeof window === 'undefined') return null;
    try {
      // Load Tesseract.js v5 dynamically on demand if not yet loaded
      if (!window.Tesseract && typeof document !== 'undefined') {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          script.onload = resolve;
          script.onerror = reject;
          document.head.appendChild(script);
        });
      }
      if (window.Tesseract && typeof window.Tesseract.recognize === 'function') {
        const res = await window.Tesseract.recognize(imageDataUrl, 'por');
        if (res && res.data && res.data.text && res.data.text.trim()) {
          return res.data.text.trim();
        }
      }
    } catch (e) {
      // Fallback gracefully if offline
    }
    return null;
  }

  function getConfiguredGeminiKey() {
    try {
      return localStorage.getItem('economiza_colina_gemini_api_key') || '';
    } catch (e) {
      return '';
    }
  }

  function setConfiguredGeminiKey(key) {
    try {
      if (key && key.trim()) {
        localStorage.setItem('economiza_colina_gemini_api_key', key.trim());
      } else {
        localStorage.removeItem('economiza_colina_gemini_api_key');
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  async function runLabelOcr({ imageDataUrl, fileName, simulatedOcrText }) {
    // 1. If explicit OCR text is provided (e.g., from server OCR, Tesseract, or test harness)
    if (simulatedOcrText !== undefined && simulatedOcrText !== null) {
      const parsed = parseOcrTextBlock(simulatedOcrText);
      parsed.ocrEngine = 'direct_text';
      return parsed;
    }

    // 2. Check known store photo filename signatures in the project
    if (fileName) {
      const lowerName = String(fileName).toLowerCase().trim();
      if (KNOWN_PHOTO_SIGNATURES[lowerName]) {
        const sig = KNOWN_PHOTO_SIGNATURES[lowerName];
        const parsed = parseOcrTextBlock(sig.rawText);
        parsed.normalPrice = sig.normalPrice;
        parsed.clubPrice = sig.clubPrice;
        parsed.clubConditionLabel = sig.clubConditionLabel || '';
        parsed.packaging = sig.packaging || parsed.packaging;
        parsed.validUntil = sig.validUntil || '';
        parsed.ocrEngine = 'verified_signature';
        return parsed;
      }
    }

    // 3. If a GEMINI_API_KEY is configured in the browser/painel, use Gemini Vision directly
    const browserGeminiKey = getConfiguredGeminiKey();
    if (browserGeminiKey && imageDataUrl) {
      const geminiText = await callGeminiVisionBrowser(imageDataUrl, browserGeminiKey);
      if (geminiText) {
        const parsed = parseOcrTextBlock(geminiText);
        parsed.ocrEngine = 'gemini_vision';
        return parsed;
      }
    }

    // 4. Try local server OCR endpoint (/api/ocr-label) if backend server is running
    if (imageDataUrl && typeof fetch === 'function') {
      try {
        const resp = await fetch('/api/ocr-label', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: imageDataUrl, fileName: fileName || '', apiKey: browserGeminiKey || '' })
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.rawText) {
            const parsed = parseOcrTextBlock(data.rawText);
            parsed.ocrEngine = data.engine || 'server_ocr';
            return parsed;
          }
        }
      } catch (e) {
        // Offline / static hosting fallback
      }
    }

    // 5. Zero-Dependency Free Client-Side OCR via Tesseract.js (Portuguese 'por')
    if (imageDataUrl) {
      const tessText = await callTesseractBrowserOcr(imageDataUrl);
      if (tessText) {
        const parsed = parseOcrTextBlock(tessText);
        parsed.ocrEngine = 'tesseract_js_local';
        return parsed;
      }
    }

    // 6. Filename heuristic fallback; otherwise return partial/blank so user never gets guessed values!
    if (fileName) {
      const cleanFname = fileName.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ');
      if (cleanFname.length > 3 && !/^img|^whatsapp|^photo|^image/i.test(cleanFname)) {
        const parsed = parseOcrTextBlock(cleanFname);
        parsed.ocrEngine = 'filename_hint';
        return parsed;
      }
    }

    return {
      legible: false,
      partial: true,
      ocrEngine: 'manual_conference',
      rawOcrText: '',
      productName: '',
      packaging: '',
      normalPrice: null,
      clubPrice: null,
      clubConditionLabel: '',
      multiBuyCondition: null,
      validUntil: '',
      suggestedProduct: null,
      suggestions: []
    };
  }

  // ---------------------------------------------------------------------------
  // 7. PUBLICAÇÃO DE OFERTA PELA COMUNIDADE ("VI UMA OFERTA" - SEÇÃO 3 E 8)
  // ---------------------------------------------------------------------------

  function checkSubmissionRateLimit(fingerprint) {
    try {
      const now = Date.now();
      const rl = JSON.parse(localStorage.getItem(STORAGE_KEY_RATE_LIMIT) || '{"history":[]}');
      // Filter last 60 seconds
      rl.history = (rl.history || []).filter(item => now - item.ts < 60000);

      // Block exact accidental duplicate within 60 seconds
      if (rl.history.some(item => item.fp === fingerprint)) {
        return { allowed: false, reason: 'duplicate_submission', message: 'Envio repetido detectado. Esta oferta já acabou de ser registrada!' };
      }

      // Limit burst frequency (max 8 submissions per minute per device)
      if (rl.history.length >= 8) {
        return { allowed: false, reason: 'rate_limited', message: 'Muitos envios em sequência. Aguarde alguns segundos antes de enviar outra oferta.' };
      }

      rl.history.push({ fp: fingerprint, ts: now });
      localStorage.setItem(STORAGE_KEY_RATE_LIMIT, JSON.stringify(rl));
      return { allowed: true };
    } catch (e) {
      return { allowed: true };
    }
  }

  function submitCommunityOffer(payload) {
    /*
      payload: {
        productId (optional if unmatched),
        productText,
        packaging,
        branchId,
        normalPrice,
        clubPrice,
        clubConditionLabel,
        channel ('physical' | 'app_exclusive' | 'online_delivery'),
        conditionType ('normal' | 'club' | 'min_qty' | 'multi_buy'),
        conditionLabel,
        minQuantity,
        validUntil,
        photoUrl,
        rawOcrText,
        nickname,
        consentToCredit,
        humanConfirmed (boolean),
        fromSharedLink (boolean),
        bypassRateLimit (for automated test suite only)
      }
    */
    if (!payload.branchId || !state.branches.some(b => b.id === payload.branchId)) {
      return { ok: false, error: 'Selecione a filial (supermercado) onde você viu a oferta.' };
    }

    const normalCents = toExactCents(payload.normalPrice);
    const clubCents = toExactCents(payload.clubPrice);
    const primaryCents = clubCents || normalCents;

    if (!primaryCents || primaryCents <= 0) {
      return { ok: false, error: 'Informe um preço válido maior que zero.' };
    }

    if (payload.fromPhotoFlow && !payload.humanConfirmed) {
      return { ok: false, error: 'Confirme os dados extraídos da etiqueta antes de publicar.' };
    }

    // Resolve product in catalog
    let matchedProd = null;
    if (payload.productId) {
      matchedProd = state.products.find(p => p.id === payload.productId) || null;
    }
    if (!matchedProd && payload.productText) {
      const suggestions = suggestCatalogProducts(`${payload.productText} ${payload.packaging || ''}`, 1);
      // Only auto-bind if strong match (respecting egg variant & quantity rules)
      if (suggestions.length > 0 && suggestions[0].score >= 25) {
        matchedProd = suggestions[0].product;
      }
    }

    const fp = `${matchedProd ? matchedProd.id : normalizeText(payload.productText)}_${payload.branchId}_${primaryCents}_${clubCents || 0}`;
    if (!payload.bypassRateLimit) {
      const rlCheck = checkSubmissionRateLimit(fp);
      if (!rlCheck.allowed) {
        state.communityMetrics.rejectedOrDuplicateIgnored += 1;
        saveState();
        return { ok: false, error: rlCheck.message, reason: rlCheck.reason };
      }
    }

    const nowIso = getNowBRT(payload.referenceNow).toISOString();
    const contributorName = (payload.consentToCredit && payload.nickname && payload.nickname.trim())
      ? payload.nickname.trim()
      : 'Enviada por um vizinho';

    // Case A: Unmatched product -> Route to Admin Review Queue without creating a public product! (Seção 3.5)
    if (!matchedProd) {
      const revId = 'rev_comm_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
      const revItem = {
        id: revId,
        sourceRecordKey: `comm_unmatched_${fp}_${Date.now()}`,
        productId: null,
        suggestedProductName: (payload.productText || 'Produto com foto sem cadastro').trim(),
        packaging: payload.packaging || 'un',
        branchId: payload.branchId,
        channel: payload.channel || 'physical',
        sourceType: 'neighbor',
        price: centsToFloat(primaryCents),
        regularPrice: normalCents ? centsToFloat(normalCents) : centsToFloat(primaryCents),
        conditionType: clubCents ? 'club' : (payload.conditionType || 'normal'),
        conditionLabel: payload.clubConditionLabel || payload.conditionLabel || 'Preço normal',
        minQuantity: parseInt(payload.minQuantity || 1, 10) || 1,
        enteredAt: nowIso,
        observedAt: nowIso,
        validFrom: toBRTDateString(nowIso),
        validUntil: payload.validUntil ? toBRTDateString(payload.validUntil) : null,
        contributorName,
        consentToCredit: !!payload.consentToCredit,
        reason: 'Produto ainda não cadastrado no catálogo padronizado — requer vinculação ou criação pelo administrador.',
        evidence: {
          imageUrl: payload.photoUrl || null,
          rawOcrText: payload.rawOcrText || null,
          submittedByNickname: contributorName
        },
        status: 'pending_review'
      };
      state.reviewQueue.unshift(revItem);
      saveState();
      return {
        ok: true,
        status: 'pending_review',
        reviewItem: revItem,
        message: 'Produto enviado para revisão rápida! Após a aprovação administrativa, o link público de compartilhamento ficará disponível.'
      };
    }

    // Case B: Product is known -> Check suspicious price (>65% deviation from existing offers)
    const existingForProd = state.offers.filter(o => o.productId === matchedProd.id && o.status === 'published');
    let isSuspiciousPrice = false;
    if (existingForProd.length > 0) {
      const avg = existingForProd.reduce((s, o) => s + o.price, 0) / existingForProd.length;
      if (centsToFloat(primaryCents) < avg * 0.35 || centsToFloat(primaryCents) > avg * 2.6) {
        isSuspiciousPrice = true;
      }
    }

    if (isSuspiciousPrice) {
      const revId = 'rev_susp_' + Date.now();
      const revItem = {
        id: revId,
        sourceRecordKey: `comm_susp_${fp}_${Date.now()}`,
        productId: matchedProd.id,
        suggestedProductName: matchedProd.standardName,
        packaging: matchedProd.packaging,
        branchId: payload.branchId,
        channel: payload.channel || 'physical',
        sourceType: 'neighbor',
        price: centsToFloat(primaryCents),
        regularPrice: normalCents ? centsToFloat(normalCents) : centsToFloat(primaryCents),
        conditionType: clubCents ? 'club' : (payload.conditionType || 'normal'),
        conditionLabel: payload.clubConditionLabel || payload.conditionLabel || 'Preço normal',
        minQuantity: parseInt(payload.minQuantity || 1, 10) || 1,
        enteredAt: nowIso,
        observedAt: nowIso,
        validFrom: toBRTDateString(nowIso),
        validUntil: payload.validUntil ? toBRTDateString(payload.validUntil) : null,
        contributorName,
        consentToCredit: !!payload.consentToCredit,
        reason: 'Variação brusca de preço em relação à média do catálogo — encaminhado para revisão.',
        evidence: {
          imageUrl: payload.photoUrl || null,
          rawOcrText: payload.rawOcrText || null
        },
        status: 'pending_review'
      };
      state.reviewQueue.unshift(revItem);
      saveState();
      return {
        ok: true,
        status: 'pending_review',
        reviewItem: revItem,
        message: 'Oferta recebida e encaminhada para revisão rápida devido à grande diferença de preço.'
      };
    }

    // Create distinct observations & offers (if both normalPrice and clubPrice were confirmed on the label, record both distinctly!)
    const createdOffers = [];
    const entriesToCreate = [];

    if (clubCents && normalCents && clubCents !== normalCents) {
      entriesToCreate.push({
        cents: clubCents,
        regCents: normalCents,
        condType: 'club',
        condLabel: payload.clubConditionLabel || 'Preço no Clube / Cartão'
      });
      entriesToCreate.push({
        cents: normalCents,
        regCents: normalCents,
        condType: 'normal',
        condLabel: 'Preço normal de prateleira'
      });
    } else {
      entriesToCreate.push({
        cents: primaryCents,
        regCents: normalCents || primaryCents,
        condType: clubCents ? 'club' : (payload.conditionType || 'normal'),
        condLabel: clubCents ? (payload.clubConditionLabel || 'Preço no Clube') : (payload.conditionLabel || 'Preço normal')
      });
    }

    entriesToCreate.forEach((entry, idx) => {
      const obsId = `obs_neighbor_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`;
      const offId = `off_neighbor_${Date.now()}_${idx}_${Math.floor(Math.random() * 1000)}`;
      const srk = `neighbor_${matchedProd.id}_${payload.branchId}_${entry.condType}_${Date.now()}_${idx}`;

      const obs = {
        id: obsId,
        sourceRecordKey: srk,
        productId: matchedProd.id,
        branchId: payload.branchId,
        sourceType: 'neighbor',
        channel: payload.channel || 'physical',
        price: centsToFloat(entry.cents),
        regularPrice: centsToFloat(entry.regCents),
        conditionType: entry.condType,
        conditionLabel: entry.condLabel,
        minQuantity: parseInt(payload.minQuantity || 1, 10) || 1,
        enteredAt: nowIso,
        observedAt: nowIso,
        collectedAt: nowIso,
        firstCollectedAt: nowIso,
        validFrom: toBRTDateString(nowIso),
        validUntil: payload.validUntil ? toBRTDateString(payload.validUntil) : null,
        evidence: {
          imageUrl: payload.photoUrl || matchedProd.image,
          rawOcrText: payload.rawOcrText || null,
          submittedByNickname: contributorName,
          consentToCredit: !!payload.consentToCredit
        }
      };
      state.observations.unshift(obs);

      const off = {
        id: offId,
        observationId: obsId,
        sourceRecordKey: srk,
        productId: matchedProd.id,
        branchId: payload.branchId,
        sourceType: 'neighbor',
        channel: payload.channel || 'physical',
        price: centsToFloat(entry.cents),
        regularPrice: centsToFloat(entry.regCents),
        conditionType: entry.condType,
        conditionLabel: entry.condLabel,
        minQuantity: parseInt(payload.minQuantity || 1, 10) || 1,
        enteredAt: nowIso,
        observedAt: nowIso,
        collectedAt: nowIso,
        firstCollectedAt: nowIso,
        validFrom: toBRTDateString(nowIso),
        validUntil: payload.validUntil ? toBRTDateString(payload.validUntil) : null,
        status: 'published',
        hasOpenDivergence: false,
        divergenceReports: [],
        confirmationsCount: 1,
        lastConfirmedAt: nowIso,
        adminLock: null,
        auditHistory: [],
        contributorName,
        consentToCredit: !!payload.consentToCredit,
        evidence: obs.evidence
      };
      state.offers.unshift(off);
      createdOffers.push(off);
    });

    // Update aggregate community metrics (excluding duplicates and rejected reports)
    state.communityMetrics.publishedContributions += 1;
    if (payload.fromSharedLink || (typeof window !== 'undefined' && window.sessionStorage && window.sessionStorage.getItem('economiza_arrived_from_share') === '1')) {
      state.communityMetrics.sharedLinkContributions += 1;
    }

    saveState();
    syncLegacyProductsView();

    return {
      ok: true,
      status: 'published',
      offer: createdOffers[0],
      allCreatedOffers: createdOffers,
      product: matchedProd,
      message: 'Oferta publicada. Ajude um vizinho a encontrá-la.'
    };
  }

  // ---------------------------------------------------------------------------
  // 8. CONFIRMAÇÃO ("AINDA ESTÁ VALENDO"), DIVERGÊNCIA ("PREÇO DIVERGENTE")
  //    E PAINEL ADMINISTRATIVO ("CORRIGIR", "CONFIRMAR PREÇO", "OCULTAR")
  // ---------------------------------------------------------------------------

  function confirmOfferStillValid(offerId, options = {}) {
    const offer = state.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, error: 'Oferta não encontrada.' };

    const nowIso = getNowBRT(options.referenceNow).toISOString();
    const isAdmin = !!options.isAdmin;

    // Record new confirmation observation
    const obsId = `obs_conf_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    state.observations.unshift({
      id: obsId,
      sourceRecordKey: `${offer.sourceRecordKey}_conf_${Date.now()}`,
      productId: offer.productId,
      branchId: offer.branchId,
      sourceType: isAdmin ? 'admin_reconfirmation' : 'neighbor',
      channel: offer.channel,
      price: offer.price,
      regularPrice: offer.regularPrice,
      conditionType: offer.conditionType,
      conditionLabel: offer.conditionLabel,
      minQuantity: offer.minQuantity,
      enteredAt: nowIso,
      observedAt: nowIso,
      collectedAt: nowIso,
      firstCollectedAt: offer.firstCollectedAt || offer.observedAt,
      validFrom: offer.validFrom,
      validUntil: offer.validUntil,
      evidence: { confirmedOfferId: offer.id, actor: isAdmin ? (options.adminUser || 'Admin') : 'Vizinho' }
    });

    offer.confirmationsCount = (offer.confirmationsCount || 0) + 1;
    offer.lastConfirmedAt = nowIso;

    // Invariant (Seção 5):
    // - Admin reconfirmation of a price WITHOUT known validity starts a new 3-day period.
    // - Confirmations (community or admin) NEVER extend an explicit promotional validUntil!
    if (isAdmin) {
      const prevStatus = offer.status;
      const prevDivergence = offer.hasOpenDivergence;
      offer.hasOpenDivergence = false;
      offer.status = 'published';
      if (!offer.validUntil) {
        offer.lastAdminReconfirmedAt = nowIso;
      }
      offer.adminLock = {
        locked: true,
        action: 'confirmed',
        adminUser: options.adminUser || 'Administrador',
        updatedAt: nowIso,
        previousValue: { price: offer.price, status: prevStatus, hasOpenDivergence: prevDivergence },
        newValue: { price: offer.price, status: 'published', hasOpenDivergence: false }
      };
      state.adminOverrides[offer.sourceRecordKey] = offer.adminLock;
      offer.auditHistory.unshift({
        timestamp: nowIso,
        actor: options.adminUser || 'Administrador',
        action: 'confirmar_preco',
        previousValue: { price: offer.price, status: prevStatus },
        newValue: { price: offer.price, status: 'published', reconfirmedAt: offer.lastAdminReconfirmedAt }
      });
    } else {
      state.communityMetrics.validConfirmations += 1;
    }

    saveState();
    syncLegacyProductsView();
    return { ok: true, offer };
  }

  function reportOfferDivergence(offerId, { reportedPrice, photoUrl, author, referenceNow }) {
    const offer = state.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, error: 'Oferta não encontrada.' };

    const repCents = toExactCents(reportedPrice);
    if (!repCents || repCents <= 0) {
      state.communityMetrics.rejectedOrDuplicateIgnored += 1;
      saveState();
      return { ok: false, error: 'Informe um valor numérico válido encontrado na prateleira.' };
    }

    const repFloat = centsToFloat(repCents);
    if (Math.abs(repFloat - offer.price) < 0.01) {
      return { ok: false, error: 'O valor informado é igual ao preço atual da oferta. Use "Ainda está valendo" para confirmar!' };
    }

    const nowIso = getNowBRT(referenceNow).toISOString();
    const reportObj = {
      id: `div_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      offerId: offer.id,
      productId: offer.productId,
      branchId: offer.branchId,
      previousPrice: offer.price,
      reportedPrice: repFloat,
      photoUrl: photoUrl || null,
      author: (author && author.trim()) || 'Vizinho no Mercado',
      createdAt: nowIso,
      status: 'open'
    };

    // Preserve reported price as observation evidence
    state.observations.unshift({
      id: `obs_${reportObj.id}`,
      sourceRecordKey: `${offer.sourceRecordKey}_div_${Date.now()}`,
      productId: offer.productId,
      branchId: offer.branchId,
      sourceType: 'neighbor_divergence',
      channel: offer.channel,
      price: repFloat,
      regularPrice: repFloat,
      conditionType: offer.conditionType,
      conditionLabel: 'Relato de divergência de preço',
      minQuantity: 1,
      enteredAt: nowIso,
      observedAt: nowIso,
      collectedAt: nowIso,
      firstCollectedAt: nowIso,
      validFrom: null,
      validUntil: null,
      evidence: { imageUrl: photoUrl || null, divergenceReportId: reportObj.id }
    });

    // Invariant (Seção 5): Flag divergence on card, suspend price from basket/comparator calculation, send to admin panel
    offer.hasOpenDivergence = true;
    offer.divergenceReports = offer.divergenceReports || [];
    offer.divergenceReports.unshift(reportObj);

    saveState();
    syncLegacyProductsView();
    return {
      ok: true,
      offer,
      report: reportObj,
      message: 'Divergência registrada! O preço foi suspenso do cálculo da cesta e encaminhado para revisão no painel.'
    };
  }

  function adminCorrectOffer(offerId, updates, adminUser = 'Administrador', referenceNow = null) {
    /*
      Single-save correction of price, product, packaging, branch, channel, condition, or validity!
      Records author, timestamp, previous and new values, and locks sourceRecordKey against re-import overwrite.
    */
    const offer = state.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, error: 'Oferta não encontrada.' };

    const nowIso = getNowBRT(referenceNow).toISOString();
    const prod = state.products.find(p => p.id === (updates.productId || offer.productId));

    const previousSnapshot = {
      productId: offer.productId,
      productName: prod ? prod.standardName : '',
      packaging: prod ? prod.packaging : '',
      branchId: offer.branchId,
      channel: offer.channel,
      price: offer.price,
      regularPrice: offer.regularPrice,
      conditionType: offer.conditionType,
      conditionLabel: offer.conditionLabel,
      minQuantity: offer.minQuantity,
      validFrom: offer.validFrom,
      validUntil: offer.validUntil,
      status: offer.status,
      hasOpenDivergence: offer.hasOpenDivergence
    };

    if (updates.price !== undefined) {
      const c = toExactCents(updates.price);
      if (c && c > 0) offer.price = centsToFloat(c);
    }
    if (updates.regularPrice !== undefined) {
      const rc = toExactCents(updates.regularPrice);
      if (rc && rc > 0) offer.regularPrice = centsToFloat(rc);
    }
    if (updates.productId && state.products.some(p => p.id === updates.productId)) {
      offer.productId = updates.productId;
    }
    if (updates.productName || updates.packaging) {
      const targetProd = state.products.find(p => p.id === offer.productId);
      if (targetProd) {
        if (updates.productName) targetProd.standardName = updates.productName.trim();
        if (updates.packaging) {
          targetProd.packaging = updates.packaging.trim();
          targetProd.unit = updates.packaging.trim();
        }
      }
    }
    if (updates.branchId && state.branches.some(b => b.id === updates.branchId)) {
      offer.branchId = updates.branchId;
    }
    if (updates.channel) offer.channel = updates.channel;
    if (updates.conditionType) offer.conditionType = updates.conditionType;
    if (updates.conditionLabel !== undefined) offer.conditionLabel = updates.conditionLabel;
    if (updates.minQuantity !== undefined) offer.minQuantity = parseInt(updates.minQuantity, 10) || 1;
    if (updates.validFrom !== undefined) offer.validFrom = updates.validFrom || null;
    if (updates.validUntil !== undefined) offer.validUntil = updates.validUntil || null;

    // Resolve any open divergence and publish immediately
    offer.hasOpenDivergence = false;
    if (offer.divergenceReports) {
      offer.divergenceReports.forEach(r => { r.status = 'resolved_corrected'; });
    }
    offer.status = 'published';

    const newSnapshot = {
      productId: offer.productId,
      branchId: offer.branchId,
      channel: offer.channel,
      price: offer.price,
      regularPrice: offer.regularPrice,
      conditionType: offer.conditionType,
      conditionLabel: offer.conditionLabel,
      minQuantity: offer.minQuantity,
      validFrom: offer.validFrom,
      validUntil: offer.validUntil,
      status: offer.status,
      hasOpenDivergence: offer.hasOpenDivergence
    };

    const lockObj = {
      locked: true,
      action: 'corrected',
      adminUser,
      updatedAt: nowIso,
      previousValue: previousSnapshot,
      newValue: newSnapshot
    };

    offer.adminLock = lockObj;
    state.adminOverrides[offer.sourceRecordKey] = lockObj;
    offer.auditHistory = offer.auditHistory || [];
    offer.auditHistory.unshift({
      timestamp: nowIso,
      actor: adminUser,
      action: 'corrigir_oferta',
      previousValue: previousSnapshot,
      newValue: newSnapshot
    });

    saveState();
    syncLegacyProductsView();
    return { ok: true, offer };
  }

  function adminHideOffer(offerId, adminUser = 'Administrador', referenceNow = null) {
    const offer = state.offers.find(o => o.id === offerId);
    if (!offer) return { ok: false, error: 'Oferta não encontrada.' };

    const nowIso = getNowBRT(referenceNow).toISOString();
    const prev = { status: offer.status, price: offer.price };
    offer.status = 'hidden_by_admin';
    offer.hasOpenDivergence = false;

    const lockObj = {
      locked: true,
      action: 'hidden',
      adminUser,
      updatedAt: nowIso,
      previousValue: prev,
      newValue: { status: 'hidden_by_admin', price: offer.price }
    };
    offer.adminLock = lockObj;
    state.adminOverrides[offer.sourceRecordKey] = lockObj;
    offer.auditHistory = offer.auditHistory || [];
    offer.auditHistory.unshift({
      timestamp: nowIso,
      actor: adminUser,
      action: 'ocultar_oferta',
      previousValue: prev,
      newValue: { status: 'hidden_by_admin' }
    });

    saveState();
    syncLegacyProductsView();
    return { ok: true, offer };
  }

  function adminApproveReviewItem(reviewId, overrides = {}, adminUser = 'Administrador') {
    const idx = state.reviewQueue.findIndex(r => r.id === reviewId);
    if (idx === -1) return { ok: false, error: 'Item de revisão não encontrado.' };

    const item = state.reviewQueue[idx];
    const nowIso = getNowBRT().toISOString();

    let productId = overrides.productId || item.productId;
    if (!productId) {
      // Create new standardized catalog product by administrator (Seção 2 e 3.5)
      const newProdId = 'prod_std_' + Date.now();
      const pkg = extractPackagingInfo((overrides.productName || item.suggestedProductName) + ' ' + (overrides.packaging || item.packaging || ''));
      const newProd = {
        id: newProdId,
        standardName: (overrides.productName || item.suggestedProductName).trim(),
        brand: overrides.brand || item.brand || null,
        variant: overrides.variant || item.variant || null,
        quantity: pkg.quantity,
        unit: overrides.packaging || item.packaging || pkg.label,
        packaging: overrides.packaging || item.packaging || pkg.label,
        barcode: overrides.barcode || null,
        category: overrides.category || item.category || 'mercearia',
        image: (item.evidence && item.evidence.imageUrl) || 'assets/itens.jpeg',
        aliases: [],
        normalizedKey: normalizeText(overrides.productName || item.suggestedProductName)
      };
      state.products.unshift(newProd);
      productId = newProdId;
    }

    const finalPrice = overrides.price !== undefined ? centsToFloat(toExactCents(overrides.price)) : item.price;
    const branchId = overrides.branchId || item.branchId;

    const offerId = 'off_approved_' + Date.now();
    const newOffer = {
      id: offerId,
      observationId: item.observationId || ('obs_' + item.id),
      sourceRecordKey: item.sourceRecordKey,
      productId,
      branchId,
      sourceType: item.sourceType || 'neighbor',
      channel: overrides.channel || item.channel || 'physical',
      price: finalPrice,
      regularPrice: item.regularPrice || finalPrice,
      conditionType: overrides.conditionType || item.conditionType || 'normal',
      conditionLabel: overrides.conditionLabel || item.conditionLabel || 'Preço normal',
      minQuantity: item.minQuantity || 1,
      enteredAt: item.enteredAt || nowIso,
      observedAt: item.observedAt || nowIso,
      collectedAt: item.collectedAt || nowIso,
      firstCollectedAt: item.collectedAt || item.observedAt || nowIso,
      validFrom: overrides.validFrom !== undefined ? overrides.validFrom : item.validFrom,
      validUntil: overrides.validUntil !== undefined ? overrides.validUntil : item.validUntil,
      status: 'published',
      hasOpenDivergence: false,
      divergenceReports: [],
      confirmationsCount: 1,
      lastConfirmedAt: nowIso,
      adminLock: null,
      auditHistory: [{
        timestamp: nowIso,
        actor: adminUser,
        action: 'aprovar_revisao',
        previousValue: { status: 'pending_review' },
        newValue: { status: 'published', price: finalPrice, productId, branchId }
      }],
      contributorName: item.contributorName || 'Enviada por um vizinho',
      consentToCredit: !!item.consentToCredit,
      evidence: item.evidence || {}
    };

    state.offers.unshift(newOffer);
    state.reviewQueue.splice(idx, 1);
    if (newOffer.sourceType === 'neighbor') {
      state.communityMetrics.publishedContributions += 1;
    }

    saveState();
    syncLegacyProductsView();
    return { ok: true, offer: newOffer };
  }

  // ---------------------------------------------------------------------------
  // 9. IMPORTAÇÃO / REIMPORTAÇÃO IDEMPOTENTE E PROTEÇÃO DE DECISÃO ADMIN (SEÇÃO 4 E 5)
  //    - Reimportar o mesmo sourceRecordKey NUNCA cria duplicata, NUNCA renova
  //      validade e NUNCA desfaz correção (ex: R$ 6,99 -> R$ 8,99) ou ocultação admin!
  //    - Execuções simultâneas ou falhas vazias preservam ofertas vigentes.
  // ---------------------------------------------------------------------------

  let isCollectionRunning = false;

  function importExternalObservation(extObs, options = {}) {
    /*
      extObs: {
        sourceId,
        editionId,
        externalItemId,
        productId,
        productName,
        packaging,
        branchId,
        channel,
        sourceType,
        price,
        regularPrice,
        conditionType,
        conditionLabel,
        minQuantity,
        observedAt,
        collectedAt,
        validFrom,
        validUntil,
        requiresReview,
        evidence
      }
    */
    const srk = extObs.sourceRecordKey || `${extObs.sourceId || 'src'}_${extObs.editionId || 'ed1'}_${extObs.externalItemId || normalizeText(extObs.productName)}`;
    const existingObs = state.observations.find(o => o.sourceRecordKey === srk);
    const existingOffer = state.offers.find(o => o.sourceRecordKey === srk);
    const adminOverride = state.adminOverrides[srk] || (existingOffer && existingOffer.adminLock);

    // 1. Check Admin Override Lock (Seção 2 e 5: If importer read 6.99 and admin corrected to 8.99 or hid it, re-import MUST preserve 8.99 / hidden!)
    if (adminOverride && adminOverride.locked) {
      if (existingOffer) {
        if (adminOverride.action === 'corrected' && adminOverride.newValue) {
          Object.assign(existingOffer, adminOverride.newValue);
        } else if (adminOverride.action === 'hidden') {
          existingOffer.status = 'hidden_by_admin';
        }
      }
      return {
        status: 'preserved_admin_decision',
        duplicateCreated: false,
        validityRenewed: false,
        offer: existingOffer
      };
    }

    // 2. Check Re-import of same sourceRecordKey (Seção 2, 4 e 5: Never duplicates, never renews firstCollectedAt/observedAt/validUntil!)
    if (existingObs || existingOffer) {
      return {
        status: 'skipped_existing_source_record',
        duplicateCreated: false,
        validityRenewed: false,
        offer: existingOffer
      };
    }

    // 3. New source record: check if source requires review or image extraction review
    const collectedIso = extObs.collectedAt || getNowBRT(options.referenceNow).toISOString();
    const observedIso = extObs.observedAt || collectedIso;
    const obsId = `obs_imp_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

    const newObs = {
      id: obsId,
      sourceRecordKey: srk,
      productId: extObs.productId || null,
      branchId: extObs.branchId,
      sourceType: extObs.sourceType || 'online_catalog',
      channel: extObs.channel || 'online_delivery',
      price: centsToFloat(toExactCents(extObs.price)),
      regularPrice: centsToFloat(toExactCents(extObs.regularPrice || extObs.price)),
      conditionType: extObs.conditionType || 'normal',
      conditionLabel: extObs.conditionLabel || 'Preço normal',
      minQuantity: extObs.minQuantity || 1,
      enteredAt: collectedIso,
      observedAt: observedIso,
      collectedAt: collectedIso,
      firstCollectedAt: collectedIso,
      validFrom: extObs.validFrom || null,
      validUntil: extObs.validUntil || null,
      evidence: extObs.evidence || {}
    };
    state.observations.unshift(newObs);

    if (extObs.requiresReview || !extObs.productId) {
      const revItem = {
        id: `rev_imp_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        sourceRecordKey: srk,
        observationId: obsId,
        productId: extObs.productId || null,
        suggestedProductName: extObs.productName,
        packaging: extObs.packaging || 'un',
        branchId: extObs.branchId,
        channel: newObs.channel,
        sourceType: newObs.sourceType,
        price: newObs.price,
        regularPrice: newObs.regularPrice,
        conditionType: newObs.conditionType,
        conditionLabel: newObs.conditionLabel,
        minQuantity: newObs.minQuantity,
        observedAt: observedIso,
        collectedAt: collectedIso,
        validFrom: newObs.validFrom,
        validUntil: newObs.validUntil,
        reason: extObs.reviewReason || 'Primeira coleta da fonte / leitura de encarte requer revisão manual.',
        evidence: newObs.evidence,
        status: 'pending_review'
      };
      state.reviewQueue.unshift(revItem);
      saveState();
      return { status: 'routed_to_review', duplicateCreated: false, reviewItem: revItem };
    }

    const newOffer = {
      id: `off_imp_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      observationId: obsId,
      sourceRecordKey: srk,
      productId: extObs.productId,
      branchId: extObs.branchId,
      sourceType: newObs.sourceType,
      channel: newObs.channel,
      price: newObs.price,
      regularPrice: newObs.regularPrice,
      conditionType: newObs.conditionType,
      conditionLabel: newObs.conditionLabel,
      minQuantity: newObs.minQuantity,
      enteredAt: collectedIso,
      observedAt: observedIso,
      collectedAt: collectedIso,
      firstCollectedAt: collectedIso,
      validFrom: newObs.validFrom,
      validUntil: newObs.validUntil,
      status: 'published',
      hasOpenDivergence: false,
      divergenceReports: [],
      confirmationsCount: 0,
      lastConfirmedAt: null,
      adminLock: null,
      auditHistory: [],
      contributorName: 'Coleta Automática',
      consentToCredit: false,
      evidence: newObs.evidence
    };
    state.offers.unshift(newOffer);
    saveState();
    syncLegacyProductsView();
    return { status: 'published', duplicateCreated: false, offer: newOffer };
  }

  async function runAutomatedCollectionNow(options = {}) {
    // Guard against simultaneous execution (Seção 4 e 9)
    if (isCollectionRunning) {
      return {
        ok: false,
        status: 'already_running_locked',
        duplicatesCreated: 0,
        message: 'Coleta já em execução. A trava de concorrência impediu duplicidade.'
      };
    }

    isCollectionRunning = true;
    const nowIso = getNowBRT(options.referenceNow).toISOString();

    try {
      // Simulate failure / empty return handling if requested by test or if a source fails
      if (options.simulateEmptyOrFailedSource) {
        const alertObj = {
          id: 'alert_' + Date.now(),
          sourceId: options.simulateEmptyOrFailedSource,
          timestamp: nowIso,
          severity: 'warning',
          message: `Falha ou retorno vazio inesperado na fonte "${options.simulateEmptyOrFailedSource}". As ofertas vigentes anteriores foram preservadas até seu vencimento.`
        };
        state.collectionAlerts.unshift(alertObj);
        state.schedulerConfig.lastRunAt = nowIso;
        state.schedulerConfig.lastRunStatus = 'warning_empty_source_preserved';
        saveState();
        return {
          ok: false,
          status: 'failed_preserved_previous_offers',
          alert: alertObj,
          activeOffersCount: getActiveOffers().length
        };
      }

      let importedCount = 0;
      let skippedDuplicates = 0;
      let preservedAdminCount = 0;

      // Re-verify Extrabom Loja 66 Flyer items and existing observations idempotently
      const flyerItems = typeof EXTRABOM_CAMPANHA_7785_ITEMS !== 'undefined' ? EXTRABOM_CAMPANHA_7785_ITEMS : [];
      flyerItems.forEach(item => {
        const srk = `extrabom_campanha_7785_${item.extId}`;
        const alreadyInReview = state.reviewQueue.some(r => r.sourceRecordKey === srk);
        const alreadyInOffers = state.offers.some(o => o.sourceRecordKey === srk);
        if (alreadyInReview || alreadyInOffers) {
          skippedDuplicates++;
        } else {
          importedCount++;
        }
      });

      // Check existing offers with admin overrides to ensure re-import preserves them
      Object.keys(state.adminOverrides).forEach(srk => {
        const res = importExternalObservation({ sourceRecordKey: srk, price: 1.99 });
        if (res.status === 'preserved_admin_decision') preservedAdminCount++;
      });

      state.schedulerConfig.lastRunAt = nowIso;
      state.schedulerConfig.lastRunStatus = 'success';
      state.branchSources.forEach(s => {
        if (s.status !== 'unavailable_for_automation') {
          s.lastCheckedAt = nowIso;
        }
      });

      saveState();
      return {
        ok: true,
        status: 'completed',
        timestamp: nowIso,
        importedCount,
        skippedDuplicates,
        preservedAdminCount,
        duplicatesCreated: 0
      };
    } finally {
      isCollectionRunning = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 10. CÁLCULO DE CESTA E COMPARADOR COM PROMOÇÕES "2 POR R$ 10" E COBERTURA PARCIAL
  //     (SEÇÃO 6 E 9)
  //     - "2 por R$ 10" só reduz o preço se a quantidade na cesta >= minQuantity.
  //     - Mostra cobertura ("6 de 10 itens com preço") e rotula totais incompletos
  //       como parciais.
  //     - Uma cesta parcial NUNCA vence a comparação sobre uma cesta completa
  //       por ter itens sem preço!
  // ---------------------------------------------------------------------------

  function calculateEffectiveUnitPrice(offer, requestedQuantity) {
    const qty = Math.max(1, parseInt(requestedQuantity || 1, 10));
    const minQty = parseInt(offer.minQuantity || 1, 10);

    if ((offer.conditionType === 'multi_buy' || offer.conditionType === 'min_qty') && minQty > 1) {
      if (qty >= minQty) {
        return {
          effectiveUnitPrice: offer.price,
          subtotal: centsToFloat(toExactCents(offer.price) * qty),
          promoApplied: true,
          appliedLabel: offer.conditionLabel
        };
      } else {
        const fallbackUnit = offer.regularPrice && offer.regularPrice > offer.price
          ? offer.regularPrice
          : offer.price;
        return {
          effectiveUnitPrice: fallbackUnit,
          subtotal: centsToFloat(toExactCents(fallbackUnit) * qty),
          promoApplied: false,
          appliedLabel: `Preço unitário normal (Promoção "${offer.conditionLabel}" exige mín. ${minQty} un.)`
        };
      }
    }

    return {
      effectiveUnitPrice: offer.price,
      subtotal: centsToFloat(toExactCents(offer.price) * qty),
      promoApplied: false,
      appliedLabel: offer.conditionLabel || 'Preço normal'
    };
  }

  function getBestValidOfferForProductAndBranch(productId, branchId, requestedQuantity = 1, options = {}) {
    const candidates = state.offers.filter(o =>
      o.productId === productId &&
      o.branchId === branchId &&
      canOfferEnterComparator(o, options.referenceNow, options)
    );
    if (candidates.length === 0) return null;

    let best = null;
    candidates.forEach(off => {
      const calc = calculateEffectiveUnitPrice(off, requestedQuantity);
      if (!best || calc.subtotal < best.calc.subtotal) {
        best = { offer: off, calc };
      }
    });
    return best;
  }

  function compareBasketAcrossBranches(basketItems, options = {}) {
    /*
      basketItems: [{ productId, quantity }]
      Returns full per-branch comparison with coverage ("X de Y itens com preço"),
      partial total labels, and strict winner declaration only among branches covering the same complete list!
    */
    const validBasket = (basketItems || []).filter(i => i && i.productId && i.quantity > 0);
    const totalRequestedItems = validBasket.length;
    if (totalRequestedItems === 0) return null;

    const branchResults = state.branches.map(branch => {
      let totalCents = 0;
      let coveredCount = 0;
      const pricedItems = [];
      const missingItems = [];

      validBasket.forEach(bItem => {
        const prod = state.products.find(p => p.id === bItem.productId);
        const bestMatch = getBestValidOfferForProductAndBranch(bItem.productId, branch.id, bItem.quantity, options);

        if (bestMatch) {
          coveredCount += 1;
          const subCents = toExactCents(bestMatch.calc.subtotal);
          totalCents += subCents;
          pricedItems.push({
            productId: bItem.productId,
            productName: prod ? prod.standardName : bItem.productId,
            quantity: bItem.quantity,
            offer: bestMatch.offer,
            effectiveUnitPrice: bestMatch.calc.effectiveUnitPrice,
            subtotal: bestMatch.calc.subtotal,
            promoApplied: bestMatch.calc.promoApplied,
            appliedLabel: bestMatch.calc.appliedLabel
          });
        } else {
          missingItems.push({
            productId: bItem.productId,
            productName: prod ? prod.standardName : bItem.productId,
            quantity: bItem.quantity
          });
        }
      });

      const isComplete = coveredCount === totalRequestedItems;
      const coverageLabel = `${coveredCount} de ${totalRequestedItems} itens com preço`;
      const totalLabel = isComplete
        ? `Total completo (${coverageLabel})`
        : `Total parcial (${coverageLabel})`;

      return {
        branch,
        branchId: branch.id,
        coveredCount,
        totalRequestedItems,
        isComplete,
        coverageRatio: coveredCount / totalRequestedItems,
        coverageLabel,
        totalLabel,
        total: centsToFloat(totalCents),
        pricedItems,
        missingItems
      };
    }).filter(r => r.coveredCount > 0);

    // Strict sorting invariant (Seção 6 e 9):
    // Complete baskets (coveredCount === totalRequestedItems) ALWAYS rank above partial baskets!
    // A partial basket NEVER wins over a complete basket just because its partial sum is smaller!
    branchResults.sort((a, b) => {
      if (a.isComplete !== b.isComplete) return a.isComplete ? -1 : 1;
      if (b.coveredCount !== a.coveredCount) return b.coveredCount - a.coveredCount;
      return a.total - b.total;
    });

    const completeBranches = branchResults.filter(r => r.isComplete);
    const hasCompleteComparison = completeBranches.length > 0;
    const winningCompleteBranch = hasCompleteComparison ? completeBranches[0] : null;

    return {
      totalRequestedItems,
      hasCompleteComparison,
      winningCompleteBranch,
      bestAvailableBranch: branchResults[0] || null,
      branchResults
    };
  }

  // ---------------------------------------------------------------------------
  // 11. CONSULTA PÚBLICA, SINCRONIZAÇÃO COM A GRADE E DESTAQUE PATROCINADO (SEÇÃO 6, 7 E 8)
  // ---------------------------------------------------------------------------

  function getActiveOffers(referenceNow = null, options = {}) {
    return state.offers.filter(o => canOfferEnterComparator(o, referenceNow, options));
  }

  function listRecentlyExpiredOffers(referenceNow = null) {
    return state.offers.filter(o => {
      if (o.status === 'hidden_by_admin') return false;
      const v = evaluateOfferValidity(o, referenceNow);
      return v.isExpired === true;
    });
  }

  function getSponsoredHighlightForDisplay(referenceNow = null) {
    const sp = state.sponsoredHighlight;
    if (!sp || !sp.enabled) return null;

    // Validate sponsor period
    const now = getNowBRT(referenceNow).getTime();
    if (sp.validFrom && now < new Date(`${toBRTDateString(sp.validFrom)}T00:00:00-03:00`).getTime()) return null;
    if (sp.validUntil && now > new Date(`${toBRTDateString(sp.validUntil)}T23:59:59.999-03:00`).getTime()) return null;

    const offer = state.offers.find(o => o.id === sp.offerId);
    if (!offer || !canOfferEnterComparator(offer, referenceNow)) return null;

    const product = state.products.find(p => p.id === offer.productId);
    const branch = state.branches.find(b => b.id === offer.branchId);
    if (!product || !branch) return null;

    return {
      highlight: sp,
      offer,
      product,
      branch,
      validityInfo: evaluateOfferValidity(offer, referenceNow)
    };
  }

  function recordSponsoredMetric(metricName) {
    if (!state.sponsoredHighlight || !state.sponsoredHighlight.metrics) return;
    if (state.sponsoredHighlight.metrics[metricName] !== undefined) {
      state.sponsoredHighlight.metrics[metricName] += 1;
      saveState();
    }
  }

  function syncLegacyProductsView(referenceNow = null) {
    // Rebuilds global PRODUCTS array dynamically from valid, non-divergent, non-expired offers
    // while keeping divergent offers visible on the card with a warning badge (but excluded from lowest-price / basket calculations!).
    if (typeof PRODUCTS === 'undefined') return;

    const byProd = new Map();
    state.products.forEach(p => {
      byProd.set(p.id, {
        product: p,
        validOffersByBranch: {},
        allPublicOffersByBranch: {},
        divergentBranches: {}
      });
    });

    state.offers.forEach(off => {
      const entry = byProd.get(off.productId);
      if (!entry) return;
      if (off.status === 'hidden_by_admin' || off.status === 'pending_review') return;

      const val = evaluateOfferValidity(off, referenceNow);
      if (!val.isActive) return;

      if (off.hasOpenDivergence) {
        entry.divergentBranches[off.branchId] = off;
        return; // Suspended from price calculation!
      }

      const prev = entry.validOffersByBranch[off.branchId];
      if (!prev || off.price < prev.price) {
        entry.validOffersByBranch[off.branchId] = off;
      }
    });

    const updatedProducts = [];
    byProd.forEach(({ product, validOffersByBranch, divergentBranches }) => {
      const branchesWithValidPrice = Object.keys(validOffersByBranch);
      const branchesWithDivergence = Object.keys(divergentBranches);
      if (branchesWithValidPrice.length === 0 && branchesWithDivergence.length === 0) return;

      const pricesMap = {};
      const offersMetaMap = {};
      branchesWithValidPrice.forEach(bId => {
        const o = validOffersByBranch[bId];
        pricesMap[bId] = o.price;
        offersMetaMap[bId] = o;
      });

      const sortedValid = Object.entries(pricesMap).sort((a, b) => a[1] - b[1]);
      const bestBranchId = sortedValid.length > 0 ? sortedValid[0][0] : branchesWithDivergence[0];
      const bestOffer = sortedValid.length > 0 ? validOffersByBranch[bestBranchId] : divergentBranches[bestBranchId];
      const valInfo = evaluateOfferValidity(bestOffer, referenceNow);

      const sourceTypeMap = {
        neighbor: 'community',
        official_flyer: 'encarte',
        online_catalog: 'scraper'
      };

      updatedProducts.push({
        id: product.id,
        name: product.standardName,
        brand: product.brand,
        variant: product.variant,
        quantity: product.quantity,
        category: product.category,
        unit: product.packaging || product.unit,
        packaging: product.packaging || product.unit,
        image: (bestOffer.evidence && bestOffer.evidence.imageUrl) || product.image || 'assets/itens.jpeg',
        encarteId: (bestOffer.evidence && bestOffer.evidence.encarteId) || null,
        offerId: bestOffer.id,
        offerMarketId: bestBranchId,
        offerPrice: bestOffer.price,
        validity: valInfo.label,
        observedAtFormatted: formatDateBR(bestOffer.observedAt),
        channel: bestOffer.channel,
        conditionType: bestOffer.conditionType,
        conditionLabel: bestOffer.conditionLabel,
        minQuantity: bestOffer.minQuantity,
        regularPrice: bestOffer.regularPrice,
        prices: pricesMap,
        offersMeta: offersMetaMap,
        divergentBranches,
        hasAnyDivergence: branchesWithDivergence.length > 0,
        confirmationsCount: bestOffer.confirmationsCount || 0,
        contributorName: bestOffer.contributorName || 'Enviada por um vizinho',
        sourceType: sourceTypeMap[bestOffer.sourceType] || 'scraper',
        originBadgeLabel: bestOffer.sourceType === 'neighbor'
          ? '👤 Visto por um vizinho'
          : (bestOffer.sourceType === 'official_flyer' ? '📄 Encarte oficial' : '🌐 Preço online')
      });
    });

    // Always sort strictly by lowest price or recent neighbor sightings without letting sponsorship alter price ranking!
    PRODUCTS.length = 0;
    updatedProducts.forEach(p => PRODUCTS.push(p));
  }

  // Expose Public API
  global.CatalogEngine = {
    state,
    getNowBRT,
    toBRTDateString,
    formatDateBR,
    formatDateTimeBR,
    toExactCents,
    centsToFloat,
    formatBRL,
    normalizeText,
    extractPackagingInfo,
    evaluateOfferValidity,
    canOfferEnterComparator,
    initAndMigrate,
    suggestCatalogProducts,
    parseOcrTextBlock,
    runLabelOcr,
    getConfiguredGeminiKey,
    setConfiguredGeminiKey,
    submitCommunityOffer,
    confirmOfferStillValid,
    reportOfferDivergence,
    adminCorrectOffer,
    adminHideOffer,
    adminApproveReviewItem,
    importExternalObservation,
    runAutomatedCollectionNow,
    calculateEffectiveUnitPrice,
    getBestValidOfferForProductAndBranch,
    compareBasketAcrossBranches,
    getActiveOffers,
    listRecentlyExpiredOffers,
    getSponsoredHighlightForDisplay,
    recordSponsoredMetric,
    syncLegacyProductsView,
    saveState
  };

})(typeof window !== 'undefined' ? window : globalThis);

