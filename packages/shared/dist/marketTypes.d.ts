export type ProviderName = "binance" | "coinbase" | "kraken" | "bybit";
export type OrderBookLevel = {
    price: number;
    quantity: number;
    total: number;
};
export type OrderBookSnapshot = {
    type: "orderbook";
    provider: ProviderName;
    symbol: string;
    bids: OrderBookLevel[];
    asks: OrderBookLevel[];
    timestamp: number;
};
export type Candle = {
    type: "candle";
    provider: ProviderName;
    symbol: string;
    interval: string;
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    closed: boolean;
};
export type HeatmapBookLevel = {
    price: number;
    quantity: number;
};
export type HeatmapTradeLevel = {
    price: number;
    buyVolume: number;
    sellVolume: number;
    totalVolume: number;
};
export type LiquidityHeatmapSnapshot = {
    type: "liquidity_heatmap";
    provider: ProviderName;
    symbol: string;
    timestamp: number;
    bestBid: number | null;
    bestAsk: number | null;
    mid: number | null;
    bids: HeatmapBookLevel[];
    asks: HeatmapBookLevel[];
    /**
     * Actual executed volume during this snapshot interval.
     * In our case: last 1 second.
     */
    trades: HeatmapTradeLevel[];
};
export type MarketMessage = OrderBookSnapshot | Candle | LiquidityHeatmapSnapshot;
//# sourceMappingURL=marketTypes.d.ts.map