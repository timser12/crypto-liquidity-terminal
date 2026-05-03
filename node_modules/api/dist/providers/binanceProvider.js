import WebSocket from "ws";
class LocalOrderBook {
    bids = new Map();
    asks = new Map();
    lastUpdateId = 0;
    ready = false;
    initialize(snapshot) {
        this.bids.clear();
        this.asks.clear();
        for (const [priceRaw, qtyRaw] of snapshot.bids) {
            const price = Number(priceRaw);
            const quantity = Number(qtyRaw);
            if (quantity > 0)
                this.bids.set(price, quantity);
        }
        for (const [priceRaw, qtyRaw] of snapshot.asks) {
            const price = Number(priceRaw);
            const quantity = Number(qtyRaw);
            if (quantity > 0)
                this.asks.set(price, quantity);
        }
        this.lastUpdateId = snapshot.lastUpdateId;
        this.ready = true;
    }
    applyDepthUpdate(update) {
        if (!this.ready)
            return;
        if (update.u <= this.lastUpdateId) {
            return;
        }
        if (update.U > this.lastUpdateId + 1) {
            throw new Error(`Missed depth update. Expected ${this.lastUpdateId + 1}, received ${update.U}`);
        }
        this.applyLevels(this.bids, update.b);
        this.applyLevels(this.asks, update.a);
        this.lastUpdateId = update.u;
    }
    applyLevels(side, updates) {
        for (const [priceRaw, qtyRaw] of updates) {
            const price = Number(priceRaw);
            const quantity = Number(qtyRaw);
            if (quantity === 0) {
                side.delete(price);
            }
            else {
                side.set(price, quantity);
            }
        }
    }
    getTopBids(limit) {
        return [...this.bids.entries()]
            .sort((a, b) => b[0] - a[0])
            .slice(0, limit)
            .map(([price, quantity]) => ({ price, quantity }));
    }
    getTopAsks(limit) {
        return [...this.asks.entries()]
            .sort((a, b) => a[0] - b[0])
            .slice(0, limit)
            .map(([price, quantity]) => ({ price, quantity }));
    }
    getBestBid() {
        return this.getTopBids(1)[0]?.price ?? null;
    }
    getBestAsk() {
        return this.getTopAsks(1)[0]?.price ?? null;
    }
}
function withTotals(levels, side) {
    let runningTotal = 0;
    const sorted = side === "bid"
        ? [...levels].sort((a, b) => b.price - a.price)
        : [...levels].sort((a, b) => a.price - b.price);
    return sorted.map((level) => {
        runningTotal += level.quantity;
        return {
            price: level.price,
            quantity: level.quantity,
            total: runningTotal,
        };
    });
}
function normalizeCandle(symbol, data) {
    const k = data.k;
    return {
        type: "candle",
        provider: "binance",
        symbol: symbol.toUpperCase(),
        interval: k.i,
        time: Math.floor(k.t / 1000),
        open: Number(k.o),
        high: Number(k.h),
        low: Number(k.l),
        close: Number(k.c),
        volume: Number(k.v),
        closed: Boolean(k.x),
    };
}
async function fetchDepthSnapshot(symbol, limit) {
    const url = `https://api.binance.com/api/v3/depth?symbol=${symbol.toUpperCase()}&limit=${limit}`;
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to fetch Binance depth snapshot: ${response.status}`);
    }
    return (await response.json());
}
function createTradeAccumulator() {
    const tradesByPrice = new Map();
    return {
        addTrade(trade) {
            const price = Number(trade.p);
            const quantity = Number(trade.q);
            const current = tradesByPrice.get(price) ?? {
                buyVolume: 0,
                sellVolume: 0,
            };
            /**
             * Binance m === true means buyer is maker.
             * That means seller was taker/aggressor.
             */
            if (trade.m) {
                current.sellVolume += quantity;
            }
            else {
                current.buyVolume += quantity;
            }
            tradesByPrice.set(price, current);
        },
        flush() {
            const result = [...tradesByPrice.entries()].map(([price, value]) => ({
                price,
                buyVolume: value.buyVolume,
                sellVolume: value.sellVolume,
                totalVolume: value.buyVolume + value.sellVolume,
            }));
            tradesByPrice.clear();
            return result;
        },
    };
}
export async function connectBinanceMarketStream(params) {
    const symbol = params.symbol.toLowerCase();
    const interval = params.interval;
    const depthLimit = params.depthLimit ?? 1000;
    const book = new LocalOrderBook();
    const tradeAccumulator = createTradeAccumulator();
    const bufferedDepthUpdates = [];
    const streams = [
        `${symbol}@kline_${interval}`,
        `${symbol}@depth`,
        `${symbol}@aggTrade`,
    ].join("/");
    const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;
    let socket = new WebSocket(url);
    let snapshotTimer = null;
    let closed = false;
    async function initializeBook() {
        params.onStatus?.(`Fetching ${depthLimit}-level Binance order book snapshot...`);
        const snapshot = await fetchDepthSnapshot(symbol, depthLimit);
        const firstBuffered = bufferedDepthUpdates[0];
        if (firstBuffered && snapshot.lastUpdateId < firstBuffered.U) {
            throw new Error("Snapshot too old compared to buffered depth stream events.");
        }
        book.initialize(snapshot);
        const applicableUpdates = bufferedDepthUpdates.filter((event) => event.u > snapshot.lastUpdateId);
        bufferedDepthUpdates.length = 0;
        for (const update of applicableUpdates) {
            book.applyDepthUpdate(update);
        }
        params.onStatus?.("Local order book initialized");
    }
    function publishSnapshots() {
        if (!book.ready)
            return;
        const bids = book.getTopBids(depthLimit);
        const asks = book.getTopAsks(depthLimit);
        const bestBid = book.getBestBid();
        const bestAsk = book.getBestAsk();
        const mid = bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2 : null;
        const heatmapMessage = {
            type: "liquidity_heatmap",
            provider: "binance",
            symbol: symbol.toUpperCase(),
            timestamp: Date.now(),
            bestBid,
            bestAsk,
            mid,
            bids,
            asks,
            trades: tradeAccumulator.flush(),
        };
        params.onMessage(heatmapMessage);
        const topBookMessage = {
            type: "orderbook",
            provider: "binance",
            symbol: symbol.toUpperCase(),
            timestamp: Date.now(),
            bids: withTotals(bids.slice(0, 20), "bid"),
            asks: withTotals(asks.slice(0, 20), "ask"),
        };
        params.onMessage(topBookMessage);
    }
    socket.on("open", async () => {
        try {
            params.onStatus?.(`Connected to Binance streams: ${streams}`);
            await initializeBook();
            snapshotTimer = setInterval(() => {
                publishSnapshots();
            }, 1000);
        }
        catch (error) {
            console.error(error);
            socket?.close();
        }
    });
    socket.on("message", (raw) => {
        try {
            const parsed = JSON.parse(raw.toString());
            if (parsed.stream.includes("@kline")) {
                params.onMessage(normalizeCandle(symbol, parsed.data));
                return;
            }
            if (parsed.stream.includes("@aggTrade")) {
                tradeAccumulator.addTrade(parsed.data);
                return;
            }
            if (parsed.stream.includes("@depth")) {
                const update = parsed.data;
                if (!book.ready) {
                    bufferedDepthUpdates.push(update);
                    return;
                }
                try {
                    book.applyDepthUpdate(update);
                }
                catch (error) {
                    console.error("Local order book out of sync. Restarting stream.", error);
                    socket?.close();
                    if (!closed) {
                        setTimeout(() => {
                            connectBinanceMarketStream(params);
                        }, 1000);
                    }
                }
            }
        }
        catch (error) {
            console.error("Failed to parse Binance message:", error);
        }
    });
    socket.on("close", () => {
        params.onStatus?.("Binance socket closed");
        if (snapshotTimer) {
            clearInterval(snapshotTimer);
            snapshotTimer = null;
        }
    });
    socket.on("error", (error) => {
        console.error("Binance socket error:", error);
    });
    return {
        close() {
            closed = true;
            if (snapshotTimer) {
                clearInterval(snapshotTimer);
                snapshotTimer = null;
            }
            socket?.close();
            socket = null;
        },
    };
}
