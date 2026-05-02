import { useEffect, useState } from "react";
import type {
  Candle,
  MarketMessage,
  OrderBookSnapshot,
} from "@crypto-terminal/shared";

export function useMarketSocket(params: {
  symbol: string;
  interval: string;
  levels: number;
}) {
  const [candles, setCandles] = useState<Candle[]>([]);
  const [orderbook, setOrderbook] = useState<OrderBookSnapshot | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const url = `ws://localhost:8080/market?symbol=${params.symbol}&interval=${params.interval}&levels=${params.levels}`;
    const socket = new WebSocket(url);

    socket.onopen = () => setConnected(true);
    socket.onclose = () => setConnected(false);

    socket.onmessage = (event) => {
      const message = JSON.parse(event.data) as MarketMessage;

      if (message.type === "orderbook") {
        setOrderbook(message);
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
  }, [params.symbol, params.interval, params.levels]);

  return {
    candles,
    orderbook,
    connected,
  };
}
