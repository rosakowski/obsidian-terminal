export interface WatchlistPreset {
  id: string;
  name: string;
  shortName: string;
  description: string;
  symbols: string[]; // empty = full default S&P 500 + Nasdaq-100 universe
  defaultAllPrices?: boolean;
}

export const WATCHLIST_PRESETS: WatchlistPreset[] = [
  {
    id: 'all',
    name: 'All Liquid US Equities',
    shortName: 'All US (~534)',
    description: 'Full S&P 500 & Nasdaq-100 universe screened for the closest RSI-30 setups.',
    symbols: [],
  },
  {
    id: 'semis',
    name: 'Semiconductors',
    shortName: 'Semiconductors',
    description: 'High-liquidity chipmakers and equipment leaders.',
    symbols: [
      'NVDA', 'AMD', 'AVGO', 'QCOM', 'TXN', 'AMAT', 'LRCX', 'MU', 'ADI',
      'KLAC', 'MRVL', 'NXPI', 'ON', 'ARM', 'MPWR', 'SWKS', 'TER', 'SMH',
    ],
  },
  {
    id: 'megacap',
    name: 'Mega-Cap Tech',
    shortName: 'Mega-Cap Tech',
    description: 'Largest US technology and internet leaders.',
    symbols: [
      'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AVGO',
      'NFLX', 'AMD', 'ORCL', 'CRM', 'ADBE', 'CSCO', 'QCOM', 'INTC', 'PLTR', 'SHOP',
    ],
    defaultAllPrices: true,
  },
  {
    id: 'ai_cloud',
    name: 'AI, Cloud & Cybersecurity',
    shortName: 'AI & Cloud',
    description: 'Enterprise SaaS, cloud infrastructure, and cybersecurity leaders.',
    symbols: [
      'MSFT', 'PLTR', 'CRWD', 'PANW', 'NOW', 'SNOW', 'DDOG', 'NET', 'FTNT',
      'ZS', 'WDAY', 'ADSK', 'MDB', 'TEAM', 'HUBS', 'OKTA', 'TWLO', 'APP', 'CRM',
    ],
  },
  {
    id: 'financials',
    name: 'Financials & Fintech',
    shortName: 'Financials',
    description: 'Major US banks, card networks, brokers, and fintech platforms.',
    symbols: [
      'JPM', 'BAC', 'WFC', 'GS', 'MS', 'C', 'SCHW', 'V', 'MA', 'AXP',
      'PYPL', 'COIN', 'HOOD', 'SOFI', 'XYZ', 'AFRM', 'COF', 'BLK', 'KKR', 'BX',
    ],
  },
  {
    id: 'healthcare',
    name: 'Healthcare & Biotech',
    shortName: 'Healthcare',
    description: 'Pharma, medtech, managed care, and large-cap biotech.',
    symbols: [
      'LLY', 'UNH', 'JNJ', 'ABBV', 'MRK', 'PFE', 'TMO', 'ABT', 'AMGN', 'ISRG',
      'GILD', 'VRTX', 'REGN', 'BMY', 'CVS', 'CI', 'HCA', 'DXCM', 'MRNA', 'BIIB',
    ],
  },
  {
    id: 'consumer',
    name: 'Consumer & Retail',
    shortName: 'Consumer',
    description: 'Retailers, travel, restaurants, and consumer brands.',
    symbols: [
      'AMZN', 'WMT', 'COST', 'HD', 'LOW', 'TGT', 'NKE', 'SBUX', 'MCD', 'CMG',
      'DIS', 'ABNB', 'UBER', 'DASH', 'LULU', 'ROST', 'TJX', 'BBY', 'EBAY', 'DECK',
    ],
  },
  {
    id: 'energy_ind',
    name: 'Energy & Industrials',
    shortName: 'Energy & Ind.',
    description: 'Oil majors, aerospace, defense, transport, and heavy machinery.',
    symbols: [
      'XOM', 'CVX', 'COP', 'SLB', 'EOG', 'MPC', 'VLO', 'OXY', 'HAL', 'CAT',
      'DE', 'BA', 'GE', 'GEV', 'RTX', 'LMT', 'HON', 'UNP', 'UPS', 'FDX',
    ],
  },
  {
    id: 'defensive',
    name: 'Dividend & Defensive',
    shortName: 'Defensive',
    description: 'Consumer staples, utilities, telecom, and blue-chip income stocks.',
    symbols: [
      'KO', 'PEP', 'PG', 'CL', 'MDLZ', 'KMB', 'GIS', 'KHC', 'KDP', 'VZ',
      'T', 'NEE', 'SO', 'DUK', 'O', 'PLD', 'AMT', 'JNJ', 'XOM', 'CVX',
    ],
  },
  {
    id: 'etfs',
    name: 'Major Index & Sector ETFs',
    shortName: 'Major ETFs',
    description: 'Broad market benchmarks, sector SPDRs, and Treasury bonds.',
    symbols: ['SPY', 'QQQ', 'IWM', 'DIA', 'SMH', 'XLF', 'XLE', 'XLK', 'XLV', 'TLT'],
    defaultAllPrices: true,
  },
];

export function getPresetById(id: string | null | undefined): WatchlistPreset {
  return WATCHLIST_PRESETS.find((p) => p.id === id) ?? WATCHLIST_PRESETS[0];
}
