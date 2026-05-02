import WebSocket from "ws";
import type {
  Candle,
  MarketMessage,
  OrderBookLevel,
  OrderBookSnapshot,
} from "@crypto-terminal/shared";

type BinanceCombinedMessage = {
  stream: string;
  data: any;
};

function withTotals(
  levels: [string, string][],
  side: "bid" | "ask",
): OrderBookLevel[] {
  let runningTotal = 0;

  const mapped = levels.map(([priceRaw, qtyRaw]) => {
    const price = Number(priceRaw);
    const quantity = Number(qtyRaw);
    runningTotal += quantity;

    return {
      price,
      quantity,
      total: runningTotal,
    };
  });

  if (side === "ask") {
    return mapped.sort((a, b) => a.price - b.price);
  }

  return mapped.sort((a, b) => b.price - a.price);
}

function normalizeOrderBook(symbol: string, data: any): OrderBookSnapshot {
  return {
    type: "orderbook",
    provider: "binance",
    symbol: symbol.toUpperCase(),
    bids: withTotals(data.bids ?? [], "bid"),
    asks: withTotals(data.asks ?? [], "ask"),
    timestamp: Date.now(),
  };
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

export function connectBinanceMarketStream(params: {
  symbol: string;
  interval: string;
  levels: 5 | 10 | 20;
  onMessage: (message: MarketMessage) => void;
  onStatus?: (status: string) => void;
}) {
  const symbol = params.symbol.toLowerCase();
  const interval = params.interval;
  const levels = params.levels;

  const streams = [
    `${symbol}@kline_${interval}`,
    `${symbol}@depth${levels}@100ms`,
  ].join("/");

  const url = `wss://stream.binance.com:9443/stream?streams=${streams}`;

  let socket: WebSocket | null = new WebSocket(url);

  params.onStatus?.(`Connecting to Binance: ${streams}`);

  socket.on("open", () => {
    params.onStatus?.("Connected to Binance");
  });

  socket.on("message", (raw) => {
    try {
      const parsed = JSON.parse(raw.toString()) as BinanceCombinedMessage;

      if (parsed.stream.includes("@depth")) {
        params.onMessage(normalizeOrderBook(symbol, parsed.data));
      }

      if (parsed.stream.includes("@kline")) {
        params.onMessage(normalizeCandle(symbol, parsed.data));
      }
    } catch (error) {
      console.error("Failed to parse Binance message:", error);
    }
  });

  socket.on("close", () => {
    params.onStatus?.("Binance socket closed");
  });

  socket.on("error", (error) => {
    console.error("Binance socket error:", error);
  });

  return {
    close() {
      socket?.close();
      socket = null;
    },
  };
}
