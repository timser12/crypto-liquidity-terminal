export type BinanceAggTrade = {
  a: number; // aggregate trade id
  p: string; // price
  q: string; // quantity
  f: number;
  l: number;
  T: number; // trade time
  m: boolean; // buyer is maker
  M: boolean;
};

export async function fetchBinanceAggTrades(params: {
  symbol: string;
  startTime: number;
  endTime: number;
  maxPages?: number;
}) {
  const symbol = params.symbol.toUpperCase();
  const maxPages = params.maxPages ?? 20;

  const result: BinanceAggTrade[] = [];
  let fromId: number | undefined = undefined;

  for (let page = 0; page < maxPages; page++) {
    const url = new URL("https://api.binance.com/api/v3/aggTrades");

    url.searchParams.set("symbol", symbol);
    url.searchParams.set("limit", "1000");

    if (fromId === undefined) {
      url.searchParams.set("startTime", String(params.startTime));
      url.searchParams.set("endTime", String(params.endTime));
    } else {
      url.searchParams.set("fromId", String(fromId));
    }

    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Binance aggTrades request failed: ${response.status}`);
    }

    const batch = (await response.json()) as BinanceAggTrade[];

    if (batch.length === 0) break;

    const filtered = batch.filter(
      (trade) => trade.T >= params.startTime && trade.T <= params.endTime,
    );

    result.push(...filtered);

    const last = batch[batch.length - 1];

    if (!last) break;
    if (last.T > params.endTime) break;
    if (batch.length < 1000) break;

    fromId = last.a + 1;
  }

  return result.sort((a, b) => a.T - b.T || a.a - b.a);
}
