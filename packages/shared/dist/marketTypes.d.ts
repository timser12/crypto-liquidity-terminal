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
export type MarketTrade = {
    provider: ProviderName;
    symbol: string;
    aggregateTradeId: number;
    price: number;
    quantity: number;
    tradeTime: number;
    aggressiveSide: "buy" | "sell";
};
export type VolumeCandle = {
    type: "volume_candle";
    provider: ProviderName;
    symbol: string;
    /**
     * Synthetic chart timestamp in seconds.
     * Needed because volume candles can produce multiple candles in the same real second.
     */
    time: number;
    /**
     * Real exchange timestamps in milliseconds.
     */
    startTime: number;
    endTime: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    buyVolume: number;
    sellVolume: number;
    delta: number;
    tradeCount: number;
};
export type VolumeProfileLevel = {
    price: number;
    buyVolume: number;
    sellVolume: number;
    totalVolume: number;
    delta: number;
};
export type HistoricalVolumeResponse = {
    symbol: string;
    provider: ProviderName;
    targetVolume: number;
    priceBucketSize: number;
    candles: VolumeCandle[];
    profile: VolumeProfileLevel[];
};
export type FootprintPriceLevel = {
    price: number;
    buyVolume: number;
    sellVolume: number;
    totalVolume: number;
    delta: number;
};
export type OrderFlowVolumeCandle = {
    type: "orderflow_volume_candle";
    provider: ProviderName;
    symbol: string;
    index: number;
    startTime: number;
    endTime: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    buyVolume: number;
    sellVolume: number;
    delta: number;
    tradeCount: number;
    priceLevels: FootprintPriceLevel[];
};
export type OrderFlowHeatmapColumn = {
    candleIndex: number;
    timestamp: number;
    levels: {
        price: number;
        bidLiquidity: number;
        askLiquidity: number;
    }[];
};
export type HistoricalOrderFlowResponse = {
    provider: ProviderName;
    symbol: string;
    targetVolume: number;
    priceBucketSize: number;
    candles: OrderFlowVolumeCandle[];
    heatmap: OrderFlowHeatmapColumn[];
};
export type MarketMessage = OrderBookSnapshot | Candle | LiquidityHeatmapSnapshot;
//# sourceMappingURL=marketTypes.d.ts.map