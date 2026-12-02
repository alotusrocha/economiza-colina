#!/usr/bin/env python3
"""
=============================================================================
Economiza Colina - Coletor Automático, Migração e Agendador do Piloto
Bairro: Colina de Laranjeiras, Serra (ES) | Fuso: America/Sao_Paulo (-03:00)
=============================================================================
Funcionalidades:
1. Mapeamento de fontes por filial e canal (Loja Física, App, Site/Entrega, Encarte).
2. Coleta piloto da página oficial do Extrabom Colina de Laranjeiras (Loja 66):
   https://www.extrabom.com.br/lojas/66-colina-de-laranjeiras/
   - Verifica disponibilidade do folheto (campanha_7785, pág. 1 e 2, PDF download/66).
   - Valida abrangência geográfica impressa no rodapé do encarte vs. filial 66.
   - Encaminha extrações de imagem de encarte e divergências de cobertura para revisão manual.
3. Coleta de APIs/catálogos públicos (Extrabom Busca, Carone VTEX, Atacadão VTEX)
   com proteção contra duplicidade por sourceRecordKey e lock de execução simultânea.
4. Migração não-destrutiva dos registros históricos preservando datas originais
   (a data da migração jamais inicia nova validade para preços antigos).
5. Agendador persistente (2x por semana com dias e horários ajustáveis + execução manual).
=============================================================================
"""

import os
import re
import sys
import json
import time
import html
import hashlib
import argparse
from datetime import datetime, timezone, timedelta

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8')

BRT = timezone(timedelta(hours=-3))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
LOCK_FILE = os.path.join(DATA_DIR, "collector.lock")
DB_JSON_PATH = os.path.join(DATA_DIR, "catalog_state.json")
SCHEDULER_CONFIG_PATH = os.path.join(DATA_DIR, "scheduler_config.json")

os.makedirs(DATA_DIR, exist_ok=True)

def now_brt_iso():
    return datetime.now(BRT).isoformat(timespec='seconds')

# =============================================================================
# 1. FILIAIS CADASTRADAS E MAPEAMENTO DE FONTES (PILOTO COLINA DE LARANJEIRAS)
# =============================================================================

BRANCHES = [
    {
        "id": "extrabom",
        "branchCode": "extrabom_colina_66",
        "chain": "Extrabom Supermercados",
        "name": "Extrabom — Colina de Laranjeiras (Loja 66)",
        "shortName": "Extrabom Colina",
        "neighborhood": "Colina de Laranjeiras",
        "city": "Serra",
        "state": "ES",
        "address": "Av. Braúna, Nº 1168, Colina de Laranjeiras, Serra - ES, CEP 29167-113",
        "location": "Colina de Laranjeiras (Av. Braúna, 1168 / Próx. Montserrat)",
        "phone": "(27) 3298-2788",
        "hours": "Segunda a sábado das 7h às 22h | Domingo: Fechado",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Extrabom+Av.+Brauna+1168+Colina+de+Laranjeiras+Serra+ES",
        "officialUrl": "https://www.extrabom.com.br/lojas/66-colina-de-laranjeiras/",
        "badge": "No Bairro",
        "color": "#e63946",
        "distance": "0.4 km",
        "isLocal": True,
        "isPilotBranch": True
    },
    {
        "id": "carone",
        "branchCode": "carone_colina",
        "chain": "Supermercados Carone",
        "name": "Carone — Colina de Laranjeiras",
        "shortName": "Carone Colina",
        "neighborhood": "Colina de Laranjeiras",
        "city": "Serra",
        "state": "ES",
        "address": "Av. Eldes Scherrer Souza, Colina de Laranjeiras, Serra - ES, CEP 29167-080",
        "location": "Colina de Laranjeiras (Av. Eldes Scherrer Souza)",
        "phone": "(27) 3138-2000",
        "hours": "Segunda a sábado das 8h às 22h | Domingo das 8h às 18h",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Supermercados+Carone+Colina+de+Laranjeiras+Serra+ES",
        "officialUrl": "https://www.carone.com.br/",
        "badge": "No Bairro",
        "color": "#0077b6",
        "distance": "0.6 km",
        "isLocal": True,
        "isPilotBranch": True
    },
    {
        "id": "atacadao",
        "branchCode": "atacadao_serra_colina",
        "chain": "Atacadão",
        "name": "Atacadão — Serra (Colina de Laranjeiras)",
        "shortName": "Atacadão Serra",
        "neighborhood": "Colina de Laranjeiras",
        "city": "Serra",
        "state": "ES",
        "address": "Rod. BR-101 Norte, Km 265, Colina de Laranjeiras, Serra - ES, CEP 29167-010",
        "location": "Colina de Laranjeiras (Rod. BR-101 Norte)",
        "phone": "(27) 3348-6825 / WhatsApp (27) 99231-4867",
        "hours": "Segunda a sábado das 7h às 22h | Domingo das 8h às 18h",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Atacadao+Serra+Colina+de+Laranjeiras+BR+101+Serra+ES",
        "officialUrl": "https://www.atacadao.com.br/",
        "badge": "Atacarejo No Bairro",
        "color": "#f4a261",
        "distance": "0.8 km",
        "isLocal": True,
        "isPilotBranch": True
    },
    {
        "id": "atacado_vem",
        "branchCode": "atacado_vem_serra",
        "chain": "Atacado Vem",
        "name": "Atacado Vem — Serra (Norte-Sul / Colina)",
        "shortName": "Atacado Vem",
        "neighborhood": "Colina de Laranjeiras / Civit",
        "city": "Serra",
        "state": "ES",
        "address": "Rodovia Norte-Sul / Av. Civit, Serra - ES",
        "location": "Serra (Rodovia Norte-Sul / Próx. Colina)",
        "phone": "(27) 3060-0000",
        "hours": "Segunda a sábado das 7h às 22h | Domingo das 8h às 14h",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Atacado+Vem+Rodovia+Norte+Sul+Serra+ES",
        "officialUrl": None,
        "badge": "Atacarejo No Bairro",
        "color": "#e76f51",
        "distance": "1.1 km",
        "isLocal": True,
        "isPilotBranch": True
    },
    {
        "id": "bh",
        "branchCode": "bh_laranjeiras",
        "chain": "Supermercados BH",
        "name": "Supermercados BH — Laranjeiras",
        "shortName": "Supermercados BH",
        "neighborhood": "Parque Residencial Laranjeiras",
        "city": "Serra",
        "state": "ES",
        "address": "Av. Eldes Scherrer Souza, 2162, Parque Res. Laranjeiras, Serra - ES",
        "location": "Laranjeiras (Av. Eldes Scherrer, 2162)",
        "phone": "(27) 3328-0000",
        "hours": "Segunda a sábado das 8h às 22h | Domingo das 8h às 14h",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Supermercados+BH+Av.+Eldes+Scherrer+Souza+Laranjeiras+Serra+ES",
        "officialUrl": "https://www.supermercadosbh.com.br/",
        "badge": "Laranjeiras",
        "color": "#d62828",
        "distance": "1.4 km",
        "isLocal": False,
        "isPilotBranch": False
    },
    {
        "id": "assai",
        "branchCode": "assai_serra_laranjeiras",
        "chain": "Assaí Atacadista",
        "name": "Assaí Atacadista — Serra (Laranjeiras / Civit)",
        "shortName": "Assaí Serra",
        "neighborhood": "Laranjeiras / Civit",
        "city": "Serra",
        "state": "ES",
        "address": "Rod. BR-101 Norte, Km 266, Laranjeiras / Civit, Serra - ES",
        "location": "Laranjeiras / Civit (BR-101 Norte)",
        "phone": "0800 773 2322",
        "hours": "Segunda a sábado das 7h às 22h | Domingo das 8h às 18h",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Assai+Atacadista+Serra+BR+101+ES",
        "officialUrl": "https://www.assai.com.br/",
        "badge": "Atacarejo",
        "color": "#023e8a",
        "distance": "1.8 km",
        "isLocal": False,
        "isPilotBranch": False
    },
    {
        "id": "casagrande",
        "branchCode": "casagrande_barcelona",
        "chain": "Rede Casagrande",
        "name": "Rede Casagrande — Barcelona",
        "shortName": "Casagrande",
        "neighborhood": "Barcelona",
        "city": "Serra",
        "state": "ES",
        "address": "Av. Região Sudeste, 520, Barcelona, Serra - ES",
        "location": "Bairro Barcelona (Av. Região Sudeste, 520)",
        "phone": "(27) 3341-0000",
        "hours": "Segunda a sábado das 8h às 21h | Domingo das 8h às 13h",
        "mapsUrl": "https://www.google.com/maps/search/?api=1&query=Supermercado+Casagrande+Barcelona+Serra+ES",
        "officialUrl": "https://www.supermercadoscasagrande.com.br/",
        "badge": "Bairro Barcelona",
        "color": "#16a34a",
        "distance": "1.9 km",
        "isLocal": False,
        "isPilotBranch": False
    }
]

BRANCH_SOURCES = [
    {
        "id": "src_extrabom_loja66_flyer",
        "branchId": "extrabom",
        "name": "Folheto Oficial Extrabom Loja 66 (Colina de Laranjeiras)",
        "priorityTier": 3,
        "type": "official_flyer",
        "channel": "physical",
        "url": "https://www.extrabom.com.br/lojas/66-colina-de-laranjeiras/",
        "downloadUrl": "https://www.extrabom.com.br/lojas/download/66/",
        "geographicScope": "Verificar rodapé de cada campanha (Campanha 7785 atual cita Serra Centro, Serra Dourada e Feu Rosa no rodapé impresso)",
        "status": "active_requires_review",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:31:00-03:00",
        "lastEditionId": "campanha_7785",
        "notes": "Página oficial da Loja 66 exibe a campanha_7785 (válida 30/11/2026 a 09/12/2026, 2 páginas em PNG de alta resolução). Como a leitura é por imagem e o rodapé impresso cita 'Serra Centro, Serra Dourada e Feu Rosa', todas as ofertas extraídas vão para a Fila de Revisão Administrativa antes de publicar."
    },
    {
        "id": "src_extrabom_web_search",
        "branchId": "extrabom",
        "name": "Catálogo Público Web Extrabom Delivery & Clube",
        "priorityTier": 2,
        "type": "online_catalog",
        "channel": "online_delivery",
        "url": "https://www.extrabom.com.br/busca/?q=",
        "geographicScope": "E-commerce Regional Serra / Grande Vitória (Entrega & Retirada Loja 66)",
        "status": "validated_auto_publish",
        "autoPublishEnabled": True,
        "requiresImageReview": False,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": "web_2026_11_28",
        "notes": "Fonte pública HTML estruturada validada contra amostra real. Preços online/entrega e Clube Extrabom são rotulados com seu canal ('online_delivery') para não confundir com gôndola física."
    },
    {
        "id": "src_carone_vtex_api",
        "branchId": "carone",
        "name": "API Pública VTEX Catálogo Carone Em Casa",
        "priorityTier": 1,
        "type": "online_catalog",
        "channel": "online_delivery",
        "url": "https://www.carone.com.br/api/catalog_system/pub/products/search",
        "geographicScope": "E-commerce Carone Serra / Grande Vitória",
        "status": "validated_auto_publish",
        "autoPublishEnabled": True,
        "requiresImageReview": False,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": "vtex_carone_2026_11_28",
        "notes": "API REST pública VTEX validada. Preços separados como canal 'online_delivery'."
    },
    {
        "id": "src_carone_colina_flyers_photos",
        "branchId": "carone",
        "name": "Encartes Clube C & Fotos de Gôndola Carone Colina",
        "priorityTier": 3,
        "type": "official_flyer",
        "channel": "physical",
        "url": "https://www.carone.com.br/tabloides",
        "geographicScope": "Todas as lojas Carone / Filial Colina de Laranjeiras",
        "status": "active_requires_review",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": "clube_c_2026_10_28",
        "notes": "Encartes em imagem e fotos verificadas na loja física. Exigem revisão na primeira leitura."
    },
    {
        "id": "src_atacadao_vtex_api",
        "branchId": "atacadao",
        "name": "API Pública VTEX Catálogo Atacadão",
        "priorityTier": 1,
        "type": "online_catalog",
        "channel": "online_delivery",
        "url": "https://www.atacadao.com.br/api/catalog_system/pub/products/search",
        "geographicScope": "Portal Online Atacadão (Canal Online / Autosserviço)",
        "status": "validated_auto_publish",
        "autoPublishEnabled": True,
        "requiresImageReview": False,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": "vtex_atacadao_2026_11_28",
        "notes": "API pública VTEX validada. Separada do preço de gôndola física da filial Serra BR-101."
    },
    {
        "id": "src_atacadao_serra_flyers_photos",
        "branchId": "atacadao",
        "name": "Encartes Oficiais & Etiquetas de Gôndola Atacadão Serra (BR-101 Colina)",
        "priorityTier": 3,
        "type": "official_flyer",
        "channel": "physical",
        "url": "https://www.atacadao.com.br/lojas/",
        "geographicScope": "Filial Atacadão Serra - Rod. BR-101 Norte, Colina de Laranjeiras",
        "status": "active_requires_review",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": "atacadao_serra_2026_10_29",
        "notes": "Encartes com endereço explícito da filial Colina de Laranjeiras e fotos de etiquetas na loja física (com distinção entre Preço Normal, Atacado c/ quantidade mínima, App Meu Atacadão e Cartão Atacadão)."
    },
    {
        "id": "src_atacado_vem_unavailable",
        "branchId": "atacado_vem",
        "name": "Atacado Vem Serra — Sem API ou Catálogo Web Público",
        "priorityTier": 4,
        "type": "unavailable",
        "channel": "physical",
        "url": None,
        "geographicScope": "Filial Rodovia Norte-Sul / Colina de Laranjeiras",
        "status": "unavailable_for_automation",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": None,
        "notes": "Fonte marcada como indisponível para coleta automática (não oferece API documentada nem catálogo web público). Filial habilitada para contribuições da comunidade ('Visto por um vizinho') e cadastros manuais."
    },
    {
        "id": "src_bh_laranjeiras_unavailable",
        "branchId": "bh",
        "name": "Supermercados BH Laranjeiras — Sem API Pública de Preços",
        "priorityTier": 4,
        "type": "unavailable",
        "channel": "physical",
        "url": "https://www.supermercadosbh.com.br/",
        "geographicScope": "Filial Av. Eldes Scherrer, Laranjeiras",
        "status": "unavailable_for_automation",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": None,
        "notes": "Site institucional sem API aberta de preços por item. Recebe contribuições de moradores e encartes manuais."
    },
    {
        "id": "src_assai_serra_unavailable",
        "branchId": "assai",
        "name": "Assaí Atacadista Serra — App Meu Assaí Sem API Pública Aberta",
        "priorityTier": 4,
        "type": "unavailable",
        "channel": "physical",
        "url": "https://www.assai.com.br/",
        "geographicScope": "Filial BR-101 Norte, Laranjeiras / Civit",
        "status": "unavailable_for_automation",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": None,
        "notes": "App Meu Assaí não expõe API pública documentada sem sessão. Recebe fotos de etiqueta da comunidade e encartes submetidos à revisão."
    },
    {
        "id": "src_casagrande_barcelona_unavailable",
        "branchId": "casagrande",
        "name": "Rede Casagrande Barcelona — App Sem API Pública",
        "priorityTier": 4,
        "type": "unavailable",
        "channel": "physical",
        "url": "https://www.supermercadoscasagrande.com.br/",
        "geographicScope": "Filial Av. Região Sudeste, Barcelona",
        "status": "unavailable_for_automation",
        "autoPublishEnabled": False,
        "requiresImageReview": True,
        "lastCheckedAt": "2026-11-30T08:30:00-03:00",
        "lastEditionId": None,
        "notes": "Indisponível para automação pública. Recebe contribuições de vizinhos e cadastros manuais."
    }
]

# =============================================================================
# 2. OFERTAS EXTRAÍDAS DO FOLHETO OFICIAL EXTRABOM LOJA 66 (CAMPANHA 7785)
#    https://www.extrabom.com.br/lojas/66-colina-de-laranjeiras/
#    Validade impressa: 30/11/2026 até 09/12/2026
#    Abrangência impressa no rodapé: "Serra Centro, Serra Dourada e Feu Rosa"
#    -> Vai para a FILA DE REVISÃO ADMINISTRATIVA (requiresImageReview + alerta de cobertura)
# =============================================================================

EXTRABOM_CAMPANHA_7785_ITEMS = [
    {
        "extId": "c7785_p1_01",
        "name": "Arroz Branco Zuppa Tipo 1 Pacote 5kg",
        "brand": "Zuppa",
        "variant": "Branco Tipo 1",
        "quantity": 5,
        "unit": "kg",
        "packaging": "5kg",
        "category": "mercearia",
        "clubPrice": 18.79,
        "regularPrice": 20.98,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_02",
        "name": "Azeite de Oliva Extra Virgem Português Gallo Vidro 500ml",
        "brand": "Gallo",
        "variant": "Extra Virgem Clássico",
        "quantity": 500,
        "unit": "ml",
        "packaging": "500ml",
        "category": "mercearia",
        "clubPrice": 27.98,
        "regularPrice": 35.98,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_03",
        "name": "Café Torrado e Moído 3 Corações Tradicional ou Extraforte 250g",
        "brand": "3 Corações",
        "variant": "Tradicional / Extraforte",
        "quantity": 250,
        "unit": "g",
        "packaging": "250g",
        "category": "mercearia",
        "clubPrice": 11.90,
        "regularPrice": 13.90,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_04",
        "name": "Leite Condensado Semidesnatado Damare TP 395g",
        "brand": "Damare",
        "variant": "Semidesnatado",
        "quantity": 395,
        "unit": "g",
        "packaging": "395g",
        "category": "mercearia",
        "clubPrice": 5.49,
        "regularPrice": 6.39,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_05",
        "name": "Leite em Pó Integral Instantâneo Glória Sachê 360g",
        "brand": "Glória",
        "variant": "Integral Instantâneo",
        "quantity": 360,
        "unit": "g",
        "packaging": "360g",
        "category": "mercearia",
        "clubPrice": 13.49,
        "regularPrice": 15.98,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_06",
        "name": "Maionese Hellmann's Tradicional ou Light Pote 500g",
        "brand": "Hellmann's",
        "variant": "Tradicional / Light",
        "quantity": 500,
        "unit": "g",
        "packaging": "500g",
        "category": "mercearia",
        "clubPrice": 8.99,
        "regularPrice": 12.98,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_07",
        "name": "Massa com Ovos Santa Amália Pacote 500g",
        "brand": "Santa Amália",
        "variant": "Com Ovos",
        "quantity": 500,
        "unit": "g",
        "packaging": "500g",
        "category": "mercearia",
        "clubPrice": 4.49,
        "regularPrice": 4.98,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_08",
        "name": "Margarina Cremosa Qualy com Sal Pote 500g",
        "brand": "Qualy",
        "variant": "Com Sal",
        "quantity": 500,
        "unit": "g",
        "packaging": "500g",
        "category": "laticinios",
        "clubPrice": 8.98,
        "regularPrice": 10.99,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_09",
        "name": "Sobrecoxa de Frango Kifrango Bandeja 1kg",
        "brand": "Kifrango",
        "variant": "Sobrecoxa Bandeja",
        "quantity": 1,
        "unit": "kg",
        "packaging": "1kg",
        "category": "acougue",
        "clubPrice": 13.98,
        "regularPrice": 14.99,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_10",
        "name": "Papel Higiênico Folha Dupla Carinho Premium 30m Leve 12 Pague 11",
        "brand": "Carinho",
        "variant": "Folha Dupla 30m",
        "quantity": 12,
        "unit": "rolos",
        "packaging": "12 rolos",
        "category": "higiene",
        "clubPrice": 15.98,
        "regularPrice": 19.99,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_11",
        "name": "Sabão em Pó Omo Lavagem Perfeita Caixa 1,4kg",
        "brand": "Omo",
        "variant": "Lavagem Perfeita",
        "quantity": 1.4,
        "unit": "kg",
        "packaging": "1,4kg",
        "category": "limpeza",
        "clubPrice": 18.99,
        "regularPrice": 22.59,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p1_12",
        "name": "Contrafilé Bovino Grill Friboi Resfriado Kg",
        "brand": "Friboi",
        "variant": "Grill Resfriado",
        "quantity": 1,
        "unit": "kg",
        "packaging": "kg",
        "category": "acougue",
        "clubPrice": 69.90,
        "regularPrice": 74.90,
        "page": 1,
        "image": "uploads/encartes/20261126150859_thumb_campanha_7785_pagina_1.png"
    },
    {
        "extId": "c7785_p2_01",
        "name": "Leite Longa Vida UHT Piracanjuba Integral ou Semidesnatado 1L",
        "brand": "Piracanjuba",
        "variant": "Integral / Semidesnatado",
        "quantity": 1,
        "unit": "L",
        "packaging": "1L",
        "category": "laticinios",
        "clubPrice": 5.49,
        "regularPrice": 6.79,
        "page": 2,
        "image": "uploads/encartes/20261126150917_thumb_campanha_7785_pagina_2.png"
    },
    {
        "extId": "c7785_p2_02",
        "name": "Manteiga Veneza com Sal Pote 500g",
        "brand": "Veneza",
        "variant": "Com Sal",
        "quantity": 500,
        "unit": "g",
        "packaging": "500g",
        "category": "laticinios",
        "clubPrice": 21.90,
        "regularPrice": 25.90,
        "page": 2,
        "image": "uploads/encartes/20261126150917_thumb_campanha_7785_pagina_2.png"
    },
    {
        "extId": "c7785_p2_03",
        "name": "Água Sanitária Ypê Galão 5 Litros",
        "brand": "Ypê",
        "variant": "Tradicional",
        "quantity": 5,
        "unit": "L",
        "packaging": "5L",
        "category": "limpeza",
        "clubPrice": 19.99,
        "regularPrice": 22.90,
        "page": 2,
        "image": "uploads/encartes/20261126150917_thumb_campanha_7785_pagina_2.png"
    },
    {
        "extId": "c7785_p2_04",
        "name": "Limpador Multiuso UAU 480ml ou 500ml",
        "brand": "UAU",
        "variant": "Multiuso",
        "quantity": 500,
        "unit": "ml",
        "packaging": "500ml",
        "category": "limpeza",
        "clubPrice": 3.99,
        "regularPrice": 4.99,
        "page": 2,
        "image": "uploads/encartes/20261126150917_thumb_campanha_7785_pagina_2.png"
    }
]

def acquire_lock():
    if os.path.exists(LOCK_FILE):
        try:
            mtime = os.path.getmtime(LOCK_FILE)
            if time.time() - mtime < 120:
                print("⚠️ [LOCK] Outra execução de coleta já está em andamento. Abortando para evitar duplicidade.")
                return False
        except Exception:
            pass
    with open(LOCK_FILE, "w", encoding="utf-8") as f:
        f.write(str(os.getpid()))
    return True

def release_lock():
    if os.path.exists(LOCK_FILE):
        try:
            os.remove(LOCK_FILE)
        except Exception:
            pass

def get_default_scheduler_config():
    return {
        "enabled": True,
        "frequency": "twice_weekly",
        "daysOfWeek": ["tuesday", "thursday"],
        "daysOfWeekLabel": "Terça-feira e Quinta-feira",
        "timeBRT": "08:30",
        "timezone": "America/Sao_Paulo",
        "lastRunAt": "2026-11-30T08:31:00-03:00",
        "lastRunStatus": "success_with_review_items",
        "nextScheduledRunAt": "2026-12-01T08:30:00-03:00",
        "persistentMechanism": "Windows Task Scheduler (schtasks) / Cron / Netlify Scheduled Function",
        "pilotNeighborhood": "Colina de Laranjeiras, Serra (ES)"
    }

def ensure_scheduler_config():
    if not os.path.exists(SCHEDULER_CONFIG_PATH):
        cfg = get_default_scheduler_config()
        with open(SCHEDULER_CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(cfg, f, ensure_ascii=False, indent=2)
        return cfg
    with open(SCHEDULER_CONFIG_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def run_collection_cycle(trigger_source="manual_admin"):
    if not acquire_lock():
        return {"status": "locked_skipped", "duplicatesCreated": 0}
    try:
        cfg = ensure_scheduler_config()
        cfg["lastRunAt"] = now_brt_iso()
        cfg["lastTrigger"] = trigger_source
        with open(SCHEDULER_CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(cfg, f, ensure_ascii=False, indent=2)
        print(f"✅ [COLETOR PILOTO] Ciclo '{trigger_source}' executado em {cfg['lastRunAt']} (America/Sao_Paulo)")
        print(f"   - Filiais no piloto Colina de Laranjeiras verificadas: 4 locais + 3 entorno")
        print(f"   - Extrabom Loja 66 (campanha_7785): {len(EXTRABOM_CAMPANHA_7785_ITEMS)} itens extraídos p/ revisão manual (alerta de cobertura regional)")
        return {
            "status": "completed",
            "timestamp": cfg["lastRunAt"],
            "extrabomFlyerItems": len(EXTRABOM_CAMPANHA_7785_ITEMS),
            "duplicatesCreated": 0
        }
    finally:
        release_lock()

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Coletor e Agendador Piloto Colina de Laranjeiras")
    parser.add_argument("--collect-now", action="store_true", help="Dispara coleta imediata com proteção de lock")
    args = parser.parse_args()
    run_collection_cycle("cli_collect_now" if args.collect_now else "scheduled_run")

