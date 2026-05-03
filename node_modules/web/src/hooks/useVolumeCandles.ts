import { useEffect, useState } from "react";
import type {
  HistoricalOrderFlowResponse,
  OrderFlowHeatmapColumn,
  OrderFlowVolumeCandle,
} from "@crypto-terminal/shared";

export function useVolumeCandles(params: {
  symbol: string;
  lookbackMinutes: number;
  targetVolume: number;
  priceBucketSize: number;
}) {
  const [candles, setCandles] = useState<OrderFlowVolumeCandle[]>([]);
  const [heatmap, setHeatmap] = useState<OrderFlowHeatmapColumn[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        setLoading(true);
        setError(null);

        const url = new URL("http://localhost:8080/api/history/volume-candles");

        url.searchParams.set("symbol", params.symbol.toUpperCase());
        url.searchParams.set("lookbackMinutes", String(params.lookbackMinutes));
        url.searchParams.set("targetVolume", String(params.targetVolume));
        url.searchParams.set("priceBucketSize", String(params.priceBucketSize));
        url.searchParams.set("maxPages", "30");

        const response = await fetch(url, {
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(
            `Failed to load order-flow candles: ${response.status}`,
          );
        }

        const data = (await response.json()) as HistoricalOrderFlowResponse;

        setCandles(data.candles);
        setHeatmap(data.heatmap ?? []);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }

        setError(error instanceof Error ? error.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }

    load();

    return () => controller.abort();
  }, [
    params.symbol,
    params.lookbackMinutes,
    params.targetVolume,
    params.priceBucketSize,
  ]);

  return {
    candles,
    heatmap,
    loading,
    error,
  };
}
