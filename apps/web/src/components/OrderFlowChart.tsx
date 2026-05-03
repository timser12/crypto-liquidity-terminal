import { useEffect, useMemo, useRef, useState } from "react";
import type {
  OrderFlowHeatmapColumn,
  OrderFlowVolumeCandle,
} from "@crypto-terminal/shared";

type Props = {
  candles: OrderFlowVolumeCandle[];
  heatmap?: OrderFlowHeatmapColumn[];
  height?: number;
  priceBucketSize: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatPrice(price: number) {
  return price.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
}

export function OrderFlowChart({
  candles,
  heatmap = [],
  height = 720,
  priceBucketSize,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const [visibleCandles, setVisibleCandles] = useState(80);
  const [endIndex, setEndIndex] = useState<number | null>(null);
  const [priceZoom, setPriceZoom] = useState(1);

  const draggingRef = useRef(false);
  const lastMouseXRef = useRef(0);

  const resolvedEnd = endIndex ?? candles.length;
  const viewEnd = clamp(resolvedEnd, 0, candles.length);
  const viewStart = clamp(viewEnd - visibleCandles, 0, candles.length);
  const visible = candles.slice(viewStart, viewEnd);

  const visibleHeatmap = useMemo(() => {
    const start = viewStart;
    const end = viewEnd;

    return heatmap.filter(
      (column) => column.candleIndex >= start && column.candleIndex < end,
    );
  }, [heatmap, viewStart, viewEnd]);

  function render() {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;

    if (!canvas || !wrapper) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = wrapper.clientWidth;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, width, height);

    if (visible.length === 0) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px system-ui";
      ctx.fillText("Waiting for order-flow candles...", 20, 32);
      return;
    }

    const leftPadding = 78;
    const rightPadding = 20;
    const topPadding = 20;
    const bottomPadding = 34;

    const plotWidth = width - leftPadding - rightPadding;
    const plotHeight = height - topPadding - bottomPadding;

    const minRawPrice = Math.min(...visible.map((c) => c.low));
    const maxRawPrice = Math.max(...visible.map((c) => c.high));
    const midPrice = (minRawPrice + maxRawPrice) / 2;
    const rawRange = Math.max(maxRawPrice - minRawPrice, priceBucketSize * 10);
    const visibleRange = rawRange / priceZoom;

    const minPrice = midPrice - visibleRange / 2;
    const maxPrice = midPrice + visibleRange / 2;

    const candleWidth = plotWidth / Math.max(visible.length, 1);

    const maxFootprintVolume = Math.max(
      ...visible.flatMap((candle) =>
        candle.priceLevels.map((level) => level.totalVolume),
      ),
      1,
    );

    const maxHeatmapLiquidity = Math.max(
      ...visibleHeatmap.flatMap((column) =>
        column.levels.map((level) =>
          Math.max(level.bidLiquidity, level.askLiquidity),
        ),
      ),
      1,
    );

    function xForCandleIndex(index: number) {
      return leftPadding + (index - viewStart) * candleWidth;
    }

    function yForPrice(price: number) {
      return (
        topPadding + ((maxPrice - price) / (maxPrice - minPrice)) * plotHeight
      );
    }

    function isVisiblePrice(price: number) {
      return price >= minPrice && price <= maxPrice;
    }

    function volumeAlpha(volume: number) {
      return Math.min(
        0.95,
        0.08 + Math.sqrt(volume / maxFootprintVolume) * 0.87,
      );
    }

    function liquidityAlpha(volume: number) {
      return Math.min(
        0.7,
        0.03 + Math.sqrt(volume / maxHeatmapLiquidity) * 0.67,
      );
    }

    /**
     * 1. Draw market-depth heatmap background.
     */
    for (const column of visibleHeatmap) {
      const x = xForCandleIndex(column.candleIndex);

      for (const level of column.levels) {
        if (!isVisiblePrice(level.price)) continue;

        const y = yForPrice(level.price);
        const y2 = yForPrice(level.price - priceBucketSize);
        const cellHeight = Math.max(1, Math.abs(y2 - y));

        if (level.bidLiquidity > 0) {
          ctx.fillStyle = `rgba(34, 197, 94, ${liquidityAlpha(level.bidLiquidity)})`;
          ctx.fillRect(x, y, candleWidth, cellHeight);
        }

        if (level.askLiquidity > 0) {
          ctx.fillStyle = `rgba(239, 68, 68, ${liquidityAlpha(level.askLiquidity)})`;
          ctx.fillRect(x, y, candleWidth, cellHeight);
        }
      }
    }

    /**
     * 2. Draw price grid.
     */
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;

    for (let i = 0; i <= 8; i++) {
      const price = minPrice + ((maxPrice - minPrice) / 8) * i;
      const y = yForPrice(price);

      ctx.beginPath();
      ctx.moveTo(leftPadding, y);
      ctx.lineTo(width - rightPadding, y);
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px JetBrains Mono, Consolas, monospace";
      ctx.textAlign = "right";
      ctx.fillText(formatPrice(price), leftPadding - 8, y + 4);
    }

    /**
     * 3. Draw footprint candles.
     */
    for (const candle of visible) {
      const x = xForCandleIndex(candle.index);
      const centerX = x + candleWidth / 2;

      const openY = yForPrice(candle.open);
      const closeY = yForPrice(candle.close);
      const highY = yForPrice(candle.high);
      const lowY = yForPrice(candle.low);

      const bodyTop = Math.min(openY, closeY);
      const bodyBottom = Math.max(openY, closeY);
      const bodyColor =
        candle.close >= candle.open
          ? "rgba(34, 197, 94, 0.8)"
          : "rgba(239, 68, 68, 0.8)";

      /**
       * Wick.
       */
      ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
      ctx.beginPath();
      ctx.moveTo(centerX, highY);
      ctx.lineTo(centerX, lowY);
      ctx.stroke();

      /**
       * Candle body outline.
       */
      ctx.strokeStyle = bodyColor;
      ctx.strokeRect(
        x + candleWidth * 0.18,
        bodyTop,
        candleWidth * 0.64,
        Math.max(2, bodyBottom - bodyTop),
      );

      /**
       * Footprint cells inside/around candle.
       */
      for (const level of candle.priceLevels) {
        if (!isVisiblePrice(level.price)) continue;

        const y = yForPrice(level.price);
        const y2 = yForPrice(level.price - priceBucketSize);
        const cellHeight = Math.max(1, Math.abs(y2 - y));

        const cellX = x + candleWidth * 0.12;
        const cellW = candleWidth * 0.76;

        const buyShare =
          level.totalVolume > 0 ? level.buyVolume / level.totalVolume : 0;

        /**
         * Total traded volume intensity.
         */
        ctx.fillStyle =
          level.delta >= 0
            ? `rgba(34, 197, 94, ${volumeAlpha(level.totalVolume)})`
            : `rgba(239, 68, 68, ${volumeAlpha(level.totalVolume)})`;

        ctx.fillRect(cellX, y, cellW, cellHeight);

        /**
         * Aggressive buy share stripe.
         */
        ctx.fillStyle = "rgba(56, 189, 248, 0.7)";
        ctx.fillRect(
          cellX,
          y,
          cellW * buyShare,
          Math.max(1, cellHeight * 0.25),
        );
      }

      /**
       * Optional candle delta text.
       */
      if (candleWidth > 16) {
        ctx.fillStyle = candle.delta >= 0 ? "#86efac" : "#fca5a5";
        ctx.font = "10px JetBrains Mono, Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(
          candle.delta.toFixed(2),
          centerX,
          Math.min(height - bottomPadding + 14, lowY + 14),
        );
      }
    }

    /**
     * 4. Bottom labels.
     */
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px system-ui";
    ctx.textAlign = "left";
    ctx.fillText(
      `${visible.length} volume candles visible`,
      leftPadding,
      height - 10,
    );

    ctx.textAlign = "right";
    ctx.fillText(
      endIndex === null || viewEnd === candles.length
        ? "live / latest"
        : "history",
      width - rightPadding,
      height - 10,
    );
  }

  function handleWheel(event: React.WheelEvent<HTMLCanvasElement>) {
    event.preventDefault();

    if (event.ctrlKey || event.metaKey) {
      setVisibleCandles((previous) =>
        clamp(Math.round(previous * (event.deltaY < 0 ? 0.85 : 1.15)), 10, 400),
      );

      if (endIndex === null) {
        setEndIndex(candles.length);
      }

      return;
    }

    if (event.shiftKey) {
      setPriceZoom((previous) =>
        clamp(previous * (event.deltaY < 0 ? 1.2 : 0.8), 0.25, 30),
      );

      return;
    }

    const direction = event.deltaY > 0 ? 1 : -1;

    setEndIndex((previous) => {
      const current = previous ?? candles.length;
      return clamp(current + direction * 5, visibleCandles, candles.length);
    });
  }

  function handleMouseDown(event: React.MouseEvent<HTMLCanvasElement>) {
    draggingRef.current = true;
    lastMouseXRef.current = event.clientX;
    setEndIndex((previous) => previous ?? candles.length);
  }

  function handleMouseMove(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!draggingRef.current) return;

    const dx = event.clientX - lastMouseXRef.current;
    lastMouseXRef.current = event.clientX;

    const columnsPerPixel =
      visibleCandles / Math.max(1, canvasRef.current?.clientWidth ?? 1);

    const candleDelta = Math.round(dx * columnsPerPixel);

    setEndIndex((previous) => {
      const current = previous ?? candles.length;
      return clamp(current - candleDelta, visibleCandles, candles.length);
    });
  }

  function stopDragging() {
    draggingRef.current = false;
  }

  useEffect(() => {
    requestAnimationFrame(render);
  }, [candles, heatmap, visibleCandles, endIndex, priceZoom, priceBucketSize]);

  return (
    <div className="orderflow-panel">
      <div className="orderflow-header">
        <div>
          <h2>Order Flow Volume Chart</h2>
          <span>
            Volume candles · footprint cells · market-depth heatmap background
          </span>
        </div>

        <button className="heatmap-button" onClick={() => setEndIndex(null)}>
          Latest
        </button>
      </div>

      <div className="heatmap-help">
        Wheel = scroll · Ctrl + wheel = candle zoom · Shift + wheel = price zoom
        · drag = pan
      </div>

      <div ref={wrapperRef} className="orderflow-canvas-wrapper">
        <canvas
          ref={(node) => {
            canvasRef.current = node;
            requestAnimationFrame(render);
          }}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopDragging}
          onMouseLeave={stopDragging}
        />
      </div>
    </div>
  );
}
