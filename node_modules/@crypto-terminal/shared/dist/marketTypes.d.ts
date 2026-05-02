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
export type MarketMessage = OrderBookSnapshot | Candle;
//# sourceMappingURL=marketTypes.d.ts.map