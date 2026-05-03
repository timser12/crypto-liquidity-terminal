import { useEffect, useRef } from "react";
import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  type IChartApi,
  type ISeriesApi,
} from "lightweight-charts";
import type {
  Candle,
  VolumeCandle,
  VolumeProfileLevel,
} from "@crypto-terminal/shared";

type ChartCandle = Pick<
  Candle | VolumeCandle,
  "time" | "open" | "high" | "low" | "close" | "volume"
> & {
  buyVolume?: number;
  sellVolume?: number;
  delta?: number;
};

type Props = {
  candles: ChartCandle[];
  volumeProfile?: VolumeProfileLevel[];
};

export function CandlestickChart({ candles, volumeProfile = [] }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);

  function renderVolumeProfileOverlay() {
    const container = containerRef.current;
    const canvas = overlayCanvasRef.current;
    const candleSeries = candleSeriesRef.current;

    if (!container || !canvas || !candleSeries) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (volumeProfile.length === 0) return;

    const maxVolume = Math.max(
      ...volumeProfile.map((level) => level.totalVolume),
      1,
    );

    const profileWidth = Math.min(180, width * 0.22);
    const right = width - 12;
    const minBarHeight = 2;

    for (const level of volumeProfile) {
      const y = candleSeries.priceToCoordinate(level.price);

      if (y === null) continue;
      if (y < 0 || y > height) continue;

      const barWidth = (level.totalVolume / maxVolume) * profileWidth;
      const buyShare =
        level.totalVolume > 0 ? level.buyVolume / level.totalVolume : 0;

      const x = right - barWidth;

      /**
       * Background profile bar.
       * More opaque/wider = more historical volume at that price.
       */
      ctx.fillStyle =
        level.delta >= 0
          ? "rgba(34, 197, 94, 0.22)"
          : "rgba(239, 68, 68, 0.22)";

      ctx.fillRect(x, y - minBarHeight / 2, barWidth, minBarHeight);

      /**
       * Cyan inner segment = aggressive buy share.
       */
      ctx.fillStyle = "rgba(56, 189, 248, 0.55)";
      ctx.fillRect(x, y - minBarHeight / 2, barWidth * buyShare, minBarHeight);
    }

    ctx.fillStyle = "rgba(148, 163, 184, 0.85)";
    ctx.font = "11px system-ui";
    ctx.textAlign = "right";
    ctx.fillText("Volume Profile", right, 18);
  }

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      height: 520,
      layout: {
        background: { color: "#0f172a" },
        textColor: "#cbd5e1",
      },
      grid: {
        vertLines: { color: "#1e293b" },
        horzLines: { color: "#1e293b" },
      },
      timeScale: {
        timeVisible: true,
        secondsVisible: true,
      },
      rightPriceScale: {
        scaleMargins: {
          top: 0.08,
          bottom: 0.22,
        },
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: {
        type: "volume",
      },
      priceScaleId: "",
    });

    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.78,
        bottom: 0,
      },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    const resize = () => {
      if (!containerRef.current) return;

      chart.applyOptions({
        width: containerRef.current.clientWidth,
      });

      requestAnimationFrame(renderVolumeProfileOverlay);
    };

    resize();

    chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
      requestAnimationFrame(renderVolumeProfileOverlay);
    });

    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
      chart.remove();
    };
  }, []);

  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current) return;

    candleSeriesRef.current.setData(
      candles.map((candle) => ({
        time: candle.time as any,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
      })),
    );

    volumeSeriesRef.current.setData(
      candles.map((candle) => ({
        time: candle.time as any,
        value: candle.volume,
        color:
          candle.close >= candle.open
            ? "rgba(34, 197, 94, 0.45)"
            : "rgba(239, 68, 68, 0.45)",
      })),
    );

    chartRef.current?.timeScale().fitContent();

    requestAnimationFrame(renderVolumeProfileOverlay);
  }, [candles, volumeProfile]);

  return (
    <div ref={containerRef} className="chart">
      <canvas ref={overlayCanvasRef} className="volume-profile-overlay" />
    </div>
  );
}
