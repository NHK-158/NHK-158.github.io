/**
 * MarketPulse Live — Automated Market & News Feed Updater (Node.js 20+, zero npm dependencies)
 * Runs every 30 minutes via .github/workflows/refresh-marketpulse.yml
 *
 * Fetches:
 * 1. Live Macro KPIs (S&P 500, NASDAQ, ASX 200, US 10Y Yield, Gold, AUD/USD FX, VNM ETF) via Yahoo Finance
 * 2. Live Quotes + 30-day Historical Sparklines for Top 20 US Stocks, US ETFs, AU Stocks, AU ETFs & VN Stocks
 * 3. Live Top 12 Cryptocurrencies + Logos + 7D Sparklines + Global Market Dominance via CoinGecko
 * 4. Live Financial, Crypto & Sydney/AU Housing News WITH Main Photos/Thumbnails & Timestamps
 *
 * Writes ./marketpulse/data/live-market.json
 */
import fs from 'node:fs/promises';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const MACRO_SYMBOLS = [
  { key: 'sp500', symbol: '^GSPC', label: 'S&P 500' },
  { key: 'nasdaq', symbol: '^IXIC', label: 'NASDAQ' },
  { key: 'asx200', symbol: '^AXJO', label: 'ASX 200' },
  { key: 'us10y', symbol: '^TNX', label: 'US 10Y' },
  { key: 'gold', symbol: 'GC=F', label: 'Gold' },
  { key: 'audusd', symbol: 'AUDUSD=X', label: 'AUD/USD' },
  { key: 'vnm', symbol: 'VNM', label: 'VN ETF' }
];

const EQUITY_UNIVERSE = {
  us_stocks: [
    'AAPL', 'NVDA', 'MSFT', 'GOOGL', 'AMZN', 'TSM', 'META', 'TSLA', 'AVGO', 'LLY',
    'BRK-B', 'MU', 'AMD', 'JPM', 'V', 'WMT', 'DELL', 'INTC', 'NFLX', 'PLTR'
  ],
  us_etfs: [
    'VOO', 'SPY', 'IVV', 'QQQ', 'VTI', 'VUG', 'IJR', 'SCHD', 'IXUS', 'XLF',
    'IVE', 'IUSV', 'IWD', 'SPYV', 'TFLO', 'HDV', 'USFR', 'XLK', 'SOXX', 'GLD'
  ],
  au_stocks: [
    'CBA.AX', 'BHP.AX', 'CSL.AX', 'MQG.AX', 'NEM.AX', 'RIO.AX', 'XYZ.AX', 'WES.AX', 'HUB.AX', 'NAB.AX',
    'ANZ.AX', 'WOW.AX', 'WBC.AX', 'RMD.AX', 'WDS.AX', 'GMG.AX', 'QBE.AX', 'FMG.AX', 'TCL.AX', 'TLS.AX'
  ],
  au_etfs: [
    'VAS.AX', 'VGS.AX', 'A200.AX', 'VHY.AX', 'STW.AX', 'IOZ.AX', 'DHHF.AX', 'VDHG.AX', 'IVV.AX', 'NDQ.AX',
    'BGBL.AX', 'HACK.AX', 'IHOO.AX', 'BUGG.AX', 'EMKT.AX', 'AAA.AX', 'VDGR.AX', 'HVST.AX', 'SYI.AX', 'GOLD.AX'
  ],
  vn_stocks: [
    'VIC.VN', 'MCH.VN', 'GAS.VN', 'MSN.VN', 'VHM.VN', 'VCB.VN', 'FPT.VN', 'CTG.VN', 'BID.VN', 'HDB.VN',
    'TCB.VN', 'VPB.VN', 'HPG.VN', 'MBB.VN', 'PNJ.VN', 'MWG.VN', 'SSI.VN', 'STB.VN', 'ACB.VN', 'VNM.VN'
  ]
};

const NEWS_FEEDS = {
  financial: [
    { source: 'SMH Business', rss: 'https://www.smh.com.au/rss/business.xml' },
    { source: 'The Guardian Business', rss: 'https://www.theguardian.com/business/rss' },
    { source: 'The Age Business', rss: 'https://www.theage.com.au/rss/business.xml' },
    { source: 'CNBC Markets', rss: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664' },
    { source: 'BBC Business', rss: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
    { source: 'NYT Business', rss: 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml' }
  ],
  crypto: [
    { source: 'Cointelegraph', rss: 'https://cointelegraph.com/rss' },
    { source: 'CryptoSlate', rss: 'https://cryptoslate.com/feed/' },
    { source: 'Decrypt', rss: 'https://decrypt.co/feed' },
    { source: 'Bitcoin Magazine', rss: 'https://bitcoinmagazine.com/feed' }
  ],
  housing: [
    { source: 'SMH Property', rss: 'https://www.smh.com.au/rss/property.xml' },
    { source: 'The Age Property', rss: 'https://www.theage.com.au/rss/property.xml' },
    { source: '7NEWS Property', rss: 'https://7news.com.au/business/property/rss' },
    { source: 'Guardian AU Housing', rss: 'https://www.theguardian.com/australia-news/housing/rss' }
  ]
};

function decodeEntities(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function stripTags(str = '') {
  const unescaped = decodeEntities(str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
  return decodeEntities(unescaped.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function normImg(url = '') {
  if (!url) return '';
  let clean = decodeEntities(url).trim();
  if (clean.startsWith('//')) clean = 'https:' + clean;
  if (!/^https?:\/\//i.test(clean)) return '';
  return clean;
}

function extractImage(block) {
  const mediaMatches = [...block.matchAll(/<media:(?:content|thumbnail)[^>]+>/gi)];
  let best = '', bestW = -1;
  for (const m of mediaMatches) {
    const tag = m[0];
    const um = tag.match(/url=["']([^"']+)["']/i);
    if (!um) continue;
    const u = um[1];
    if (/\.(mp4|m3u8|mp3)(\?|$)/i.test(u)) continue;
    const wm = tag.match(/width=["'](\d+)["']/i);
    const w = wm ? Number(wm[1]) : 0;
    if (w > bestW) { bestW = w; best = u; }
  }
  if (best) return normImg(best);
  const enc = block.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
  if (enc && !/\.(mp3|mp4|wav)(\?|$)/i.test(enc[1])) return normImg(enc[1]);
  const i1 = block.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (i1) return normImg(i1[1]);
  const i2 = block.match(/&lt;img[^&]+src=(?:&quot;|["'])([^&"']+)/i);
  if (i2) return normImg(i2[1]);
  return '';
}

async function fetchWithTimeout(url, ms = 9000) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal, headers: { 'User-Agent': UA } });
  } finally {
    clearTimeout(t);
  }
}

async function fetchOgImage(url) {
  try {
    const res = await fetchWithTimeout(url, 4500);
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 38000);
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
      html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
    return m ? normImg(m[1]) : '';
  } catch {
    return '';
  }
}

async function fetchYahooQuote(symbol) {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1mo`;
    const res = await fetchWithTimeout(url, 8000);
    if (!res.ok) return null;
    const data = await res.json();
    const r = data?.chart?.result?.[0];
    if (!r) return null;
    const meta = r.meta || {};
    const timestamps = r.timestamp || [];
    const closesRaw = r.indicators?.quote?.[0]?.close || [];
    const points = [];
    for (let i = 0; i < timestamps.length; i++) {
      const val = closesRaw[i];
      if (typeof val === 'number' && !isNaN(val)) {
        const d = new Date(timestamps[i] * 1000);
        points.push({
          label: new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' }).format(d),
          price: Number(val.toFixed(val >= 1000 ? 0 : 2))
        });
      }
    }
    const price = typeof meta.regularMarketPrice === 'number'
      ? meta.regularMarketPrice
      : (points.length ? points[points.length - 1].price : null);
    if (price === null) return null;
    const prevClose = (points.length >= 2 ? points[points.length - 2].price : null) ??
      meta.chartPreviousClose ?? meta.previousClose ?? price;
    const chg = prevClose ? Number((((price - prevClose) / prevClose) * 100).toFixed(2)) : 0;

    return {
      symbol: symbol === 'BRK-B' ? 'BRK.B' : symbol,
      price: Number(price.toFixed(price >= 1000 && meta.currency === 'VND' ? 0 : 2)),
      chg,
      cur: meta.currency || 'USD',
      dayHigh: meta.regularMarketDayHigh ?? null,
      dayLow: meta.regularMarketDayLow ?? null,
      series: points.slice(-14).map(p => p.price),
      labels: points.slice(-14).map(p => p.label)
    };
  } catch {
    return null;
  }
}

async function runPool(items, worker, concurrency = 10) {
  const out = [];
  let i = 0;
  async function next() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await worker(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
  return out;
}

function classifyFinancial(text = '') {
  const t = text.toLowerCase();
  if (/(ai|nvidia|chip|semiconductor|apple|microsoft|google|meta|openai|tech|software|cloud|tesla)/i.test(t)) {
    return { cat: 'ai', catLabel: 'AI & Tech', impact: 'Tech', impactColor: 'sky' };
  }
  if (/(rba|fed|interest rate|inflation|cpi|yield|bond|central bank|treasury|rate cut|rate hike)/i.test(t)) {
    return { cat: 'rates', catLabel: 'Rates & Macro', impact: 'Macro', impactColor: 'amber' };
  }
  if (/(tariff|trump|election|government|policy|sanction|trade war|tax|budget|parliament)/i.test(t)) {
    return { cat: 'politics', catLabel: 'Policy & Trade', impact: 'Watch', impactColor: 'rose' };
  }
  return { cat: 'global', catLabel: 'Markets & Global', impact: 'Live', impactColor: 'emerald' };
}

function classifyCrypto(text = '') {
  const t = text.toLowerCase();
  if (/(sec|cftc|regulat|lawsuit|congress|ban|tax|legal|court|mica|compliance)/i.test(t)) {
    return { cat: 'reg', catLabel: 'Regulation', impact: 'Policy', impactColor: 'rose' };
  }
  if (/(etf|blackrock|fidelity|inflow|outflow|fed|macro|wall street|institutional|treasury)/i.test(t)) {
    return { cat: 'etf', catLabel: 'ETFs & Macro', impact: 'Flows', impactColor: 'sky' };
  }
  if (/(ethereum|eth|solana|sol|defi|staking|layer-2|altcoin|xrp|uniswap|aave)/i.test(t)) {
    return { cat: 'eth', catLabel: 'ETH & DeFi', impact: 'Alts', impactColor: 'indigo' };
  }
  return { cat: 'btc', catLabel: 'Bitcoin', impact: 'BTC', impactColor: 'amber' };
}

function parseRssItems(xml, source, kind, limit = 5) {
  const items = [];
  const isAtom = !/<item[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const re = isAtom ? /<entry[^>]*>([\s\S]*?)<\/entry>/gi : /<item[^>]*>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = re.exec(xml)) !== null && items.length < limit) {
    const block = m[1];
    const title = stripTags((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
    const link = isAtom
      ? decodeEntities(((block.match(/<link[^>]+href=["']([^"']+)["']/i) || [])[1] || '')).trim()
      : stripTags((block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1] || '');
    const pubRaw = stripTags((block.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/i) || [])[1] || '');
    const desc = stripTags((block.match(/<(?:description|summary|content)[^>]*>([\s\S]*?)<\/(?:description|summary|content)>/i) || [])[1] || '').slice(0, 155);
    const image = extractImage(block);
    if (!title || !link) continue;
    const dt = pubRaw ? new Date(pubRaw) : new Date();
    const valid = !isNaN(dt);
    const meta = kind === 'financial'
      ? classifyFinancial(`${title} ${desc}`)
      : kind === 'crypto'
        ? classifyCrypto(`${title} ${desc}`)
        : { cat: 'housing', catLabel: 'AU Property', impact: 'Housing', impactColor: 'emerald' };
    items.push({
      ...meta,
      title,
      summary: desc.length >= 155 ? desc.replace(/\s+\S*$/, '') + '…' : desc,
      source,
      publishedAt: valid ? dt.toISOString() : new Date().toISOString(),
      date: valid ? new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(dt) + ' AEDT' : 'Today',
      url: link,
      image
    });
  }
  return items;
}

async function fetchNewsGroup(kind) {
  const feeds = NEWS_FEEDS[kind] || [];
  const nested = await Promise.all(feeds.map(async f => {
    try {
      const res = await fetchWithTimeout(f.rss, 9000);
      if (!res.ok) return [];
      const xml = await res.text();
      const parsed = parseRssItems(xml, f.source, kind, 5);
      const missing = parsed.filter(p => !p.image).slice(0, 3);
      await Promise.all(missing.map(async p => { p.image = await fetchOgImage(p.url); }));
      return parsed;
    } catch {
      return [];
    }
  }));
  const seen = new Set();
  const flat = nested.flat().sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  const deduped = [];
  for (const item of flat) {
    const k = item.title.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40);
    if (seen.has(k)) continue;
    seen.add(k);
    deduped.push(item);
  }
  return deduped.slice(0, kind === 'housing' ? 10 : 18);
}

async function fetchCryptoSnapshot() {
  try {
    const [mRes, gRes] = await Promise.all([
      fetchWithTimeout('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=12&page=1&sparkline=true&price_change_percentage=24h,7d', 9000),
      fetchWithTimeout('https://api.coingecko.com/api/v3/global', 9000)
    ]);
    const coins = mRes.ok ? (await mRes.json()).map(c => ({
      id: c.id,
      symbol: (c.symbol || '').toUpperCase(),
      name: c.name,
      image: c.image || '',
      price: Number(c.current_price) || 0,
      change24h: Number(c.price_change_percentage_24h) || 0,
      change7d: Number(c.price_change_percentage_7d_in_currency) || 0,
      mcap: Number(c.market_cap) || 0,
      sparkline: (c.sparkline_in_7d?.price || []).filter((_, i) => i % 6 === 0).slice(-24)
    })) : [];
    let global = null;
    if (gRes.ok) {
      const g = (await gRes.json())?.data || {};
      global = {
        totalMcapUsd: g.total_market_cap?.usd || null,
        mcapChange24h: g.market_cap_change_percentage_24h_usd ?? null,
        btcDominance: g.market_cap_percentage?.btc ?? null,
        ethDominance: g.market_cap_percentage?.eth ?? null
      };
    }
    return { coins, global };
  } catch {
    return { coins: [], global: null };
  }
}

async function fetchVnIndex() {
  try {
    const to = Math.floor(Date.now() / 1000);
    const from = to - 35 * 86400;
    const url = `https://dchart-api.vndirect.com.vn/dchart/history?resolution=D&symbol=VNINDEX&from=${from}&to=${to}`;
    const res = await fetchWithTimeout(url, 8000);
    if (res.ok) {
      const d = await res.json();
      if (Array.isArray(d.t) && Array.isArray(d.c) && d.c.length >= 2) {
        const pts = d.t.map((ts, i) => ({
          label: new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' }).format(new Date(ts * 1000)),
          price: Number(Number(d.c[i]).toFixed(2))
        })).filter(p => !isNaN(p.price));
        if (pts.length >= 2) {
          const last = pts[pts.length - 1].price;
          const prev = pts[pts.length - 2].price;
          const chg = prev ? Number((((last - prev) / prev) * 100).toFixed(2)) : 0;
          return {
            symbol: 'VN-INDEX',
            price: last,
            chg,
            cur: 'PTS',
            series: pts.slice(-14).map(p => p.price),
            labels: pts.slice(-14).map(p => p.label)
          };
        }
      }
    }
  } catch {}
  try {
    const res = await fetch('https://scanner.tradingview.com/vietnam/scan', {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbols: { tickers: ['HOSE:VNINDEX'] }, columns: ['close', 'change'] })
    });
    if (res.ok) {
      const j = await res.json();
      const row = j?.data?.[0]?.d;
      if (Array.isArray(row) && typeof row[0] === 'number') {
        return { symbol: 'VN-INDEX', price: Number(row[0].toFixed(2)), chg: Number((row[1] || 0).toFixed(2)), cur: 'PTS', series: [], labels: [] };
      }
    }
  } catch {}
  return null;
}

async function main() {
  const allSymbols = Object.values(EQUITY_UNIVERSE).flat();
  const [macroRaw, equityRaw, vnIndex, crypto, financialNews, cryptoNews, housingNews] = await Promise.all([
    runPool(MACRO_SYMBOLS, async m => ({ key: m.key, quote: await fetchYahooQuote(m.symbol) }), 7),
    runPool(allSymbols, fetchYahooQuote, 12),
    fetchVnIndex(),
    fetchCryptoSnapshot(),
    fetchNewsGroup('financial'),
    fetchNewsGroup('crypto'),
    fetchNewsGroup('housing')
  ]);

  const macro = {};
  for (const m of macroRaw) {
    if (m?.quote) macro[m.key] = m.quote;
  }
  if (vnIndex) macro.vnindex = vnIndex;

  const quotes = {};
  for (const q of equityRaw) {
    if (q?.symbol) quotes[q.symbol] = q;
  }
  if (vnIndex) quotes['VN-INDEX'] = vnIndex;

  const audPerUsd = macro.audusd?.price ? Number((1 / macro.audusd.price).toFixed(4)) : 1.50;
  const now = new Date();
  const updatedAtAedt = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Sydney', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false
  }).format(now) + ' AEDT';

  const payload = {
    updatedAtIso: now.toISOString(),
    updatedAtAedt,
    audPerUsd,
    macro,
    quotes,
    crypto,
    news: {
      financial: financialNews,
      crypto: cryptoNews,
      housing: housingNews
    }
  };

  await fs.mkdir('./marketpulse/data', { recursive: true });
  await fs.writeFile('./marketpulse/data/live-market.json', JSON.stringify(payload, null, 2), 'utf-8');
  console.log('Updated ./marketpulse/data/live-market.json at', updatedAtAedt, '| quotes:', Object.keys(quotes).length);
}

main();
