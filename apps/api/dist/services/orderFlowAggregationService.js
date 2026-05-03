function bucketPrice(price, bucketSize) {
    return Math.round(price / bucketSize) * bucketSize;
}
function finalizeCandle(candle) {
    return {
        ...candle,
        priceLevels: [...candle.priceLevelMap.values()].sort((a, b) => b.price - a.price),
    };
}
function createWorkingCandle(params) {
    return {
        type: "orderflow_volume_candle",
        provider: params.provider,
        symbol: params.symbol.toUpperCase(),
        index: params.index,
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
        priceLevelMap: new Map(),
    };
}
function addToPriceLevel(params) {
    const price = bucketPrice(params.price, params.priceBucketSize);
    const existing = params.candle.priceLevelMap.get(price) ?? {
        price,
        buyVolume: 0,
        sellVolume: 0,
        totalVolume: 0,
        delta: 0,
    };
    if (params.aggressiveSide === "buy") {
        existing.buyVolume += params.quantity;
    }
    else {
        existing.sellVolume += params.quantity;
    }
    existing.totalVolume = existing.buyVolume + existing.sellVolume;
    existing.delta = existing.buyVolume - existing.sellVolume;
    params.candle.priceLevelMap.set(price, existing);
}
export function buildOrderFlowVolumeCandles(params) {
    const candles = [];
    let working = null;
    for (const trade of params.trades) {
        let remainingQuantity = trade.quantity;
        let tradeWasCounted = false;
        while (remainingQuantity > 0) {
            if (!working) {
                working = createWorkingCandle({
                    provider: trade.provider,
                    symbol: trade.symbol,
                    index: candles.length,
                    realTime: trade.tradeTime,
                    price: trade.price,
                });
            }
            const remainingSpace = params.targetVolume - working.volume;
            const usedQuantity = Math.min(remainingQuantity, remainingSpace);
            working.high = Math.max(working.high, trade.price);
            working.low = Math.min(working.low, trade.price);
            working.close = trade.price;
            working.endTime = trade.tradeTime;
            working.volume += usedQuantity;
            if (trade.aggressiveSide === "buy") {
                working.buyVolume += usedQuantity;
            }
            else {
                working.sellVolume += usedQuantity;
            }
            working.delta = working.buyVolume - working.sellVolume;
            if (!tradeWasCounted) {
                working.tradeCount += 1;
                tradeWasCounted = true;
            }
            addToPriceLevel({
                candle: working,
                price: trade.price,
                quantity: usedQuantity,
                aggressiveSide: trade.aggressiveSide,
                priceBucketSize: params.priceBucketSize,
            });
            remainingQuantity -= usedQuantity;
            if (working.volume >= params.targetVolume - 1e-12) {
                candles.push(finalizeCandle(working));
                working = null;
            }
        }
    }
    if (working && working.volume > 0) {
        candles.push(finalizeCandle(working));
    }
    return candles;
}
/**
 * POC historical heatmap.
 *
 * This is aligned to candle.index.
 * It uses executed volume from aggTrades, not resting order-book liquidity.
 *
 * Mapping:
 * - sellVolume is displayed as bid-side pressure
 * - buyVolume is displayed as ask-side pressure
 *
 * Later, replace this with real stored historical order-book snapshots.
 */
export function buildExecutedVolumeHeatmapFromCandles(candles) {
    return candles.map((candle) => ({
        candleIndex: candle.index,
        timestamp: candle.endTime,
        levels: candle.priceLevels.map((level) => ({
            price: level.price,
            bidLiquidity: level.sellVolume,
            askLiquidity: level.buyVolume,
        })),
    }));
}
