// Display names for CoinGecko's DEX ids on Solana. "raydium" covers two programs (AMM v4 and CPMM,
// SPEC 4.4) and "meteora" is Meteora's DLMM. An id not listed is shown as it is.
const NAMES: Record<string, string> = {
  orca: "Orca",
  raydium: "Raydium",
  "raydium-clmm": "Raydium CLMM",
  meteora: "Meteora DLMM",
  "meteora-damm-v2": "Meteora DAMM v2",
  byreal: "Byreal",
  humidifi: "HumidiFi",
  "meteora-dbc": "Meteora DBC",
  "pancakeswap-v3-solana": "PancakeSwap v3",
  "pump-fun": "Pump.fun",
  pumpswap: "PumpSwap",
  metadao: "MetaDAO",
  zerofi: "ZeroFi",
};

export function dexName(id: string): string {
  return NAMES[id] ?? id;
}
