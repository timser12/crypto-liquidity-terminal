import { useEffect, useMemo, useRef, useState } from "react";
import type { LiquidityHeatmapSnapshot } from "@crypto-terminal/shared";

type Props = {
  snapshots: LiquidityHeatmapSnapshot[];
  height?: number;
  priceBucketSize?: number;
};

type RenderLevel = {
  price: number;
  bidVolume: number;
  askVolume: number;
  buyTradeVolume: number;
  sellTradeVolume: number;
};

function roundToBucket(price: number, bucketSize: number) {
  return Math.round(price / bucketSize) * bucketSize;
}

function formatPrice(price: number) {
  return price.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  });
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function buildColumns(
  snapshots: LiquidityHeatmapSnapshot[],
  priceBucketSize: number,
) {
  return snapshots.map((snapshot) => {
    const levels = new Map<number, RenderLevel>();

    for (const bid of snapshot.bids) {
      const price = roundToBucket(bid.price, priceBucketSize);

      const existing = levels.get(price) ?? {
        price,
        bidVolume: 0,
        askVolume: 0,
        buyTradeVolume: 0,
        sellTradeVolume: 0,
      };

      existing.bidVolume += bid.quantity;
      levels.set(price, existing);
    }

    for (const ask of snapshot.asks) {
      const price = roundToBucket(ask.price, priceBucketSize);

      const existing = levels.get(price) ?? {
        price,
        bidVolume: 0,
        askVolume: 0,
        buyTradeVolume: 0,
        sellTradeVolume: 0,
      };

      existing.askVolume += ask.quantity;
      levels.set(price, existing);
    }

    for (const trade of snapshot.trades) {
      const price = roundToBucket(trade.price, priceBucketSize);

      const existing = levels.get(price) ?? {
        price,
        bidVolume: 0,
        askVolume: 0,
        buyTradeVolume: 0,
        sellTradeVolume: 0,
      };

      existing.buyTradeVolume += trade.buyVolume;
      existing.sellTradeVolume += trade.sellVolume;
      levels.set(price, existing);
    }

    return {
      timestamp: snapshot.timestamp,
      mid: snapshot.mid,
      levels: [...levels.values()],
    };
  });
}

export function OrderBookHeatmap({
  snapshots,
  height = 520,
  priceBucketSize = 1,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const [visibleColumns, setVisibleColumns] = useState(240);
  const [endIndex, setEndIndex] = useState<number | null>(null);
  const [priceZoom, setPriceZoom] = useState(1);

  const draggingRef = useRef(false);
  const lastMouseXRef = useRef(0);

  const columns = useMemo(
    () => buildColumns(snapshots, priceBucketSize),
    [snapshots, priceBucketSize],
  );

  const resolvedEndIndex = endIndex ?? columns.length;
  const viewEnd = clamp(resolvedEndIndex, 0, columns.length);
  const viewStart = clamp(viewEnd - visibleColumns, 0, columns.length);
  const visible = columns.slice(viewStart, viewEnd);

  useEffect(() => {
    if (endIndex === null) return;
    if (endIndex > columns.length) {
      setEndIndex(columns.length);
    }
  }, [columns.length, endIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;

    if (!canvas || !wrapper) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = wrapper.clientWidth;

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
      ctx.fillText("Waiting for 1000-level heatmap data...", 20, 32);
      return;
    }

    const leftPadding = 76;
    const rightPadding = 14;
    const topPadding = 14;
    const bottomPadding = 30;

    const plotWidth = width - leftPadding - rightPadding;
    const plotHeight = height - topPadding - bottomPadding;

    const allPrices = visible.flatMap((column) =>
      column.levels.map((level) => level.price),
    );

    const mids = visible
      .map((column) => column.mid)
      .filter((value): value is number => value !== null);

    const minRawPrice = Math.min(...allPrices);
    const maxRawPrice = Math.max(...allPrices);

    const midReference =
      mids.length > 0
        ? mids[Math.floor(mids.length / 2)]
        : (minRawPrice + maxRawPrice) / 2;

    const rawRange = Math.max(maxRawPrice - minRawPrice, priceBucketSize);
    const zoomedRange = rawRange / priceZoom;

    const minPrice = midReference - zoomedRange / 2;
    const maxPrice = midReference + zoomedRange / 2;

    const maxBookVolume = Math.max(
      ...visible.flatMap((column) =>
        column.levels.map((level) =>
          Math.max(level.bidVolume, level.askVolume),
        ),
      ),
      1,
    );

    const maxTradeVolume = Math.max(
      ...visible.flatMap((column) =>
        column.levels.map((level) =>
          Math.max(level.buyTradeVolume, level.sellTradeVolume),
        ),
      ),
      1,
    );

    const columnWidth = plotWidth / Math.max(visible.length, 1);

    function yForPrice(price: number) {
      return (
        topPadding + ((maxPrice - price) / (maxPrice - minPrice)) * plotHeight
      );
    }

    function bookAlpha(volume: number) {
      const normalized = volume / maxBookVolume;
      return Math.min(0.95, 0.04 + Math.sqrt(normalized) * 0.9);
    }

    function tradeAlpha(volume: number) {
      const normalized = volume / maxTradeVolume;
      return Math.min(1, 0.15 + Math.sqrt(normalized) * 0.85);
    }

    function isVisiblePrice(price: number) {
      return price >= minPrice && price <= maxPrice;
    }

    for (let xIndex = 0; xIndex < visible.length; xIndex++) {
      const column = visible[xIndex];
      const x = leftPadding + xIndex * columnWidth;

      for (const level of column.levels) {
        if (!isVisiblePrice(level.price)) continue;

        const y = yForPrice(level.price);
        const nextY = yForPrice(level.price - priceBucketSize);
        const cellHeight = Math.max(1, Math.abs(nextY - y));

        if (level.askVolume > 0) {
          ctx.fillStyle = `rgba(239, 68, 68, ${bookAlpha(level.askVolume)})`;
          ctx.fillRect(x, y, Math.max(1, columnWidth), cellHeight);
        }

        if (level.bidVolume > 0) {
          ctx.fillStyle = `rgba(34, 197, 94, ${bookAlpha(level.bidVolume)})`;
          ctx.fillRect(x, y, Math.max(1, columnWidth), cellHeight);
        }

        const tradedVolume = level.buyTradeVolume + level.sellTradeVolume;

        if (tradedVolume > 0) {
          const buyShare =
            tradedVolume > 0 ? level.buyTradeVolume / tradedVolume : 0;

          const markerWidth = Math.max(2, columnWidth * 0.85);
          const markerHeight = Math.max(2, cellHeight * 0.9);
          const markerX = x + columnWidth * 0.075;

          /**
           * Yellow/white overlay = actual executed volume.
           * More opaque = more traded volume at that price during the 1-second snapshot.
           */
          ctx.fillStyle = `rgba(250, 204, 21, ${tradeAlpha(tradedVolume)})`;
          ctx.fillRect(markerX, y, markerWidth, markerHeight);

          /**
           * Small cyan line = buy-aggressive share.
           * Larger line means more of that executed volume was aggressive buying.
           */
          ctx.fillStyle = `rgba(56, 189, 248, 0.9)`;
          ctx.fillRect(
            markerX,
            y,
            markerWidth * buyShare,
            Math.max(1, markerHeight * 0.25),
          );
        }
      }

      if (column.mid && isVisiblePrice(column.mid)) {
        const midY = yForPrice(column.mid);
        ctx.fillStyle = "rgba(226, 232, 240, 0.45)";
        ctx.fillRect(x, midY, Math.max(1, columnWidth), 1);
      }
    }

    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;

    for (let i = 0; i <= 6; i++) {
      const price = minPrice + ((maxPrice - minPrice) / 6) * i;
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

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px system-ui";
    ctx.textAlign = "left";
    ctx.fillText(`${visible.length}s visible`, leftPadding, height - 8);

    ctx.textAlign = "right";
    ctx.fillText(
      endIndex === null || viewEnd === columns.length ? "live" : "history",
      width - rightPadding,
      height - 8,
    );
  }, [
    visible,
    columns.length,
    height,
    priceBucketSize,
    priceZoom,
    endIndex,
    viewEnd,
  ]);

  function handleWheel(event: React.WheelEvent<HTMLCanvasElement>) {
    event.preventDefault();

    if (event.ctrlKey || event.metaKey) {
      const zoomFactor = event.deltaY < 0 ? 0.85 : 1.15;

      setVisibleColumns((previous) =>
        clamp(Math.round(previous * zoomFactor), 20, 1800),
      );

      if (endIndex === null) {
        setEndIndex(columns.length);
      }

      return;
    }

    if (event.shiftKey) {
      const zoomFactor = event.deltaY < 0 ? 1.2 : 0.8;

      setPriceZoom((previous) => clamp(previous * zoomFactor, 0.25, 20));

      return;
    }

    const direction = event.deltaY > 0 ? 1 : -1;

    setEndIndex((previous) => {
      const current = previous ?? columns.length;
      return clamp(current + direction * 10, visibleColumns, columns.length);
    });
  }

  function handleMouseDown(event: React.MouseEvent<HTMLCanvasElement>) {
    draggingRef.current = true;
    lastMouseXRef.current = event.clientX;
    setEndIndex((previous) => previous ?? columns.length);
  }

  function handleMouseMove(event: React.MouseEvent<HTMLCanvasElement>) {
    if (!draggingRef.current) return;

    const dx = event.clientX - lastMouseXRef.current;
    lastMouseXRef.current = event.clientX;

    const columnsPerPixel =
      visibleColumns / Math.max(1, canvasRef.current?.clientWidth ?? 1);
    const columnDelta = Math.round(dx * columnsPerPixel);

    setEndIndex((previous) => {
      const current = previous ?? columns.length;
      return clamp(current - columnDelta, visibleColumns, columns.length);
    });
  }

  function handleMouseUp() {
    draggingRef.current = false;
  }

  function jumpToLive() {
    setEndIndex(null);
  }

  return (
    <div className="heatmap-panel">
      <div className="heatmap-header">
        <div>
          <h2>1000-Level Liquidity Heatmap</h2>
          <span>
            1s snapshots · resting liquidity + executed volume by price
          </span>
        </div>

        <div className="heatmap-legend">
          <span className="legend-bid">Bid liquidity</span>
          <span className="legend-ask">Ask liquidity</span>
          <span className="legend-trade">Traded volume</span>
          <button className="heatmap-button" onClick={jumpToLive}>
            Live
          </button>
        </div>
      </div>

      <div className="heatmap-help">
        Mouse wheel = scroll history · Ctrl + wheel = time zoom · Shift + wheel
        = price zoom · drag = pan
      </div>

      <div ref={wrapperRef} className="heatmap-canvas-wrapper">
        <canvas
          ref={canvasRef}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />
      </div>
    </div>
  );
}
