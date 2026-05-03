export function normalizeAggTrade(symbol, trade) {
    return {
        provider: "binance",
        symbol: symbol.toUpperCase(),
        aggregateTradeId: trade.a,
        price: Number(trade.p),
        quantity: Number(trade.q),
        tradeTime: trade.T,
        /**
         * Binance m === true means buyer was maker.
         * Therefore seller was taker/aggressor.
         */
        aggressiveSide: trade.m ? "sell" : "buy",
    };
}
function bucketPrice(price, bucketSize) {
    return Math.round(price / bucketSize) * bucketSize;
}
export function buildVolumeProfile(params) {
    const levels = new Map();
    for (const trade of params.trades) {
        const price = bucketPrice(trade.price, params.priceBucketSize);
        const current = levels.get(price) ?? {
            buyVolume: 0,
            sellVolume: 0,
        };
        if (trade.aggressiveSide === "buy") {
            current.buyVolume += trade.quantity;
        }
        else {
            current.sellVolume += trade.quantity;
        }
        levels.set(price, current);
    }
    return [...levels.entries()]
        .map(([price, value]) => ({
        price,
        buyVolume: value.buyVolume,
        sellVolume: value.sellVolume,
        totalVolume: value.buyVolume + value.sellVolume,
        delta: value.buyVolume - value.sellVolume,
    }))
        .sort((a, b) => b.price - a.price);
}
function createEmptyVolumeCandle(params) {
    return {
        type: "volume_candle",
        provider: params.provider,
        symbol: params.symbol.toUpperCase(),
        time: params.chartTime,
        startTime: params.realTime,
        endTime: params.realTime,
        open: params.price,
        high: params.price,
        low: params.price,
        close: params.price,
        volume: 0,
        buyVolume: 0,
        sellVolume: 0,
        delta: 0,
        tradeCount: 0,
    };
}
export function buildVolumeCandles(params) {
    const candles = [];
    if (params.trades.length === 0) {
        return candles;
    }
    const firstTrade = params.trades[0];
    let syntheticChartTime = Math.floor(firstTrade.tradeTime / 1000);
    let current = null;
    for (const trade of params.trades) {
        let remainingQuantity = trade.quantity;
        let countedTrade = false;
        while (remainingQuantity > 0) {
            if (!current) {
                current = createEmptyVolumeCandle({
                    provider: trade.provider,
                    symbol: trade.symbol,
                    chartTime: syntheticChartTime + candles.length,
                    realTime: trade.tradeTime,
                    price: trade.price,
                });
            }
            const remainingSpace = params.targetVolume - current.volume;
            const usedQuantity = Math.min(remainingQuantity, remainingSpace);
            current.high = Math.max(current.high, trade.price);
            current.low = Math.min(current.low, trade.price);
            current.close = trade.price;
            current.endTime = trade.tradeTime;
            current.volume += usedQuantity;
            if (trade.aggressiveSide === "buy") {
                current.buyVolume += usedQuantity;
            }
            else {
                current.sellVolume += usedQuantity;
            }
            if (!countedTrade) {
                current.tradeCount += 1;
                countedTrade = true;
            }
            current.delta = current.buyVolume - current.sellVolume;
            remainingQuantity -= usedQuantity;
            if (current.volume >= params.targetVolume - 1e-12) {
                candles.push(current);
                current = null;
            }
        }
    }
    if (current && current.volume > 0) {
        candles.push(current);
    }
    return candles;
}
