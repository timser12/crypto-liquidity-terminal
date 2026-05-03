import WebSocket from "ws";
import type {
  Candle,
  HeatmapTradeLevel,
  LiquidityHeatmapSnapshot,
  MarketMessage,
  OrderBookLevel,
  OrderBookSnapshot,
} from "@crypto-terminal/shared";

type BinanceCombinedMessage = {
  stream: string;
  data: any;
};

type DepthSnapshotResponse = {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
};

type DepthUpdate = {
  e: "depthUpdate";
  E: number;
  s: string;
  U: number;
  u: number;
  b: [string, string][];
  a: [string, string][];
};

type AggTrade = {
  e: "aggTrade";
  E: number;
  s: string;
  a: number;
  p: string;
  q: string;
  T: number;
  m: boolean;
};

type LocalBookSide = Map<number, number>;

class LocalOrderBook {
  private bids: LocalBookSide = new Map();
  private asks: LocalBookSide = new Map();

  public lastUpdateId = 0;
  public ready = false;

  initialize(snapshot: DepthSnapshotResponse) {
    this.bids.clear();
    this.asks.clear();

    for (const [priceRaw, qtyRaw] of snapshot.bids) {
      const price = Number(priceRaw);
      const quantity = Number(qtyRaw);
      if (quantity > 0) this.bids.set(price, quantity);
    }

    for (const [priceRaw, qtyRaw] of snapshot.asks) {
      const price = Number(priceRaw);
      const quantity = Number(qtyRaw);
      if (quantity > 0) this.asks.set(price, quantity);
    }

    this.lastUpdateId = snapshot.lastUpdateId;
    this.ready = true;
  }

  applyDepthUpdate(update: DepthUpdate) {
    if (!this.ready) return;

    if (update.u <= this.lastUpdateId) {
      return;
    }

    if (update.U > this.lastUpdateId + 1) {
      throw new Error(
        `Missed depth update. Expected ${this.lastUpdateId + 1}, received ${update.U}`,
      );
    }

    this.applyLevels(this.bids, update.b);
    this.applyLevels(this.asks, update.a);

    this.lastUpdateId = update.u;
  }

  private applyLevels(side: LocalBookSide, updates: [string, string][]) {
    for (const [priceRaw, qtyRaw] of updates) {
      const price = Number(priceRaw);
      const quantity = Number(qtyRaw);

      if (quantity === 0) {
        side.delete(price);
      } else {
        side.set(price, quantity);
      }
    }
  }

  getTopBids(limit: number) {
    return [...this.bids.entries()]
      .sort((a, b) => b[0] - a[0])
      .slice(0, limit)
      .map(([price, quantity]) => ({ price, quantity }));
  }

  getTopAsks(limit: number) {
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

function withTotals(
  levels: { price: number; quantity: number }[],
  side: "bid" | "ask",
): OrderBookLevel[] {
  let runningTotal = 0;

  const sorted =
    side === "bid"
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

function normalizeCandle(symbol: string, data: any): Candle {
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

async function fetchDepthSnapshot(symbol: string, limit: number) {
  const url = `https://api.binance.com/api/v3/depth?symbol=${symbol.toUpperCase()}&limit=${limit}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Failed to fetch Binance depth snapshot: ${response.status}`,
    );
  }

  return (await response.json()) as DepthSnapshotResponse;
}

function createTradeAccumulator() {
  const tradesByPrice = new Map<
    number,
    {
      buyVolume: number;
      sellVolume: number;
    }
  >();

  return {
    addTrade(trade: AggTrade) {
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
      } else {
        current.buyVolume += quantity;
      }

      tradesByPrice.set(price, current);
    },

    flush(): HeatmapTradeLevel[] {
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

export async function connectBinanceMarketStream(params: {
  symbol: string;
  interval: string;
  depthLimit?: number;
  onMessage: (message: MarketMessage) => void;
  onStatus?: (status: string) => void;
}) {
  const symbol = params.symbol.toLowerCase();
  const interval = params.interval;
  const depthLimit = params.depthLimit ?? 1000;

  const book = new LocalOrderBook();
  const tradeAccumulator = createTradeAccumulator();

  const bufferedDepthUpdates: DepthUpdate[] = [];

  const streams = [
    `${symbol}@kline_${interval}`,
    `${symbol}@depth`,
    `${symbol}@aggTrade`,
  ].join("/");

  const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;

  let socket: WebSocket | null = new WebSocket(url);
  let snapshotTimer: NodeJS.Timeout | null = null;
  let closed = false;

  async function initializeBook() {
    params.onStatus?.(
      `Fetching ${depthLimit}-level Binance order book snapshot...`,
    );

    const snapshot = await fetchDepthSnapshot(symbol, depthLimit);

    const firstBuffered = bufferedDepthUpdates[0];

    if (firstBuffered && snapshot.lastUpdateId < firstBuffered.U) {
      throw new Error(
        "Snapshot too old compared to buffered depth stream events.",
      );
    }

    book.initialize(snapshot);

    const applicableUpdates = bufferedDepthUpdates.filter(
      (event) => event.u > snapshot.lastUpdateId,
    );

    bufferedDepthUpdates.length = 0;

    for (const update of applicableUpdates) {
      book.applyDepthUpdate(update);
    }

    params.onStatus?.("Local order book initialized");
  }

  function publishSnapshots() {
    if (!book.ready) return;

    const bids = book.getTopBids(depthLimit);
    const asks = book.getTopAsks(depthLimit);

    const bestBid = book.getBestBid();
    const bestAsk = book.getBestAsk();
    const mid =
      bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2 : null;

    const heatmapMessage: LiquidityHeatmapSnapshot = {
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

    const topBookMessage: OrderBookSnapshot = {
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
    } catch (error) {
      console.error(error);
      socket?.close();
    }
  });

  socket.on("message", (raw) => {
    try {
      const parsed = JSON.parse(raw.toString()) as BinanceCombinedMessage;

      if (parsed.stream.includes("@kline")) {
        params.onMessage(normalizeCandle(symbol, parsed.data));
        return;
      }

      if (parsed.stream.includes("@aggTrade")) {
        tradeAccumulator.addTrade(parsed.data as AggTrade);
        return;
      }

      if (parsed.stream.includes("@depth")) {
        const update = parsed.data as DepthUpdate;

        if (!book.ready) {
          bufferedDepthUpdates.push(update);
          return;
        }

        try {
          book.applyDepthUpdate(update);
        } catch (error) {
          console.error(
            "Local order book out of sync. Restarting stream.",
            error,
          );
          socket?.close();

          if (!closed) {
            setTimeout(() => {
              connectBinanceMarketStream(params);
            }, 1000);
          }
        }
      }
    } catch (error) {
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
