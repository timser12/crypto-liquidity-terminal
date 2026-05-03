import { useEffect, useState } from "react";
import type {
  Candle,
  LiquidityHeatmapSnapshot,
  MarketMessage,
  OrderBookSnapshot,
} from "@crypto-terminal/shared";

export function useMarketSocket(params: {
  symbol: string;
  interval: string;
  depthLimit?: number;
  heatmapMaxSnapshots?: number;
}) {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [orderbook, setOrderbook] = useState<OrderBookSnapshot | null>(null);
  const [heatmapSnapshots, setHeatmapSnapshots] = useState<
    LiquidityHeatmapSnapshot[]
  >([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    setCandles([]);
    setOrderbook(null);
    setHeatmapSnapshots([]);

    const depthLimit = params.depthLimit ?? 1000;
    const maxSnapshots = params.heatmapMaxSnapshots ?? 1800;

    const url = `ws://localhost:8080/market?symbol=${params.symbol}&interval=${params.interval}&depthLimit=${depthLimit}`;
    const socket = new WebSocket(url);

    socket.onopen = () => setConnected(true);
    socket.onclose = () => setConnected(false);

    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as MarketMessage;

      if (message.type === "orderbook") {
        setOrderbook(message);
      }

      if (message.type === "liquidity_heatmap") {
        setHeatmapSnapshots((previous) => {
          const next = [...previous, message];
          return next.slice(-maxSnapshots);
        });
      }

      if (message.type === "candle") {
        setCandles((previous) => {
          const existingIndex = previous.findIndex(
            (c) => c.time === message.time,
          );

          if (existingIndex >= 0) {
            const copy = [...previous];
            copy[existingIndex] = message;
            return copy.slice(-200);
          }

          return [...previous, message].slice(-200);
        });
      }
    };

    return () => socket.close();
  }, [
    params.symbol,
    params.interval,
    params.depthLimit,
    params.heatmapMaxSnapshots,
  ]);

  return {
    candles,
    orderbook,
    heatmapSnapshots,
    connected,
  };
}
