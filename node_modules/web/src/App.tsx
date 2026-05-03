import { useState } from "react";
import { OrderFlowChart } from "./components/OrderFlowChart";
import { OrderBook } from "./components/OrderBook";
import { OrderBookHeatmap } from "./components/OrderBookHeatmap";
import { useMarketSocket } from "./hooks/useMarketSocket";
import { useVolumeCandles } from "./hooks/useVolumeCandles";
import "./styles.css";

export default function App() {
  const [symbol, setSymbol] = useState("btcusdt");
  const [priceBucketSize, setPriceBucketSize] = useState(10);
  const [targetVolume, setTargetVolume] = useState(5);
  const [lookbackMinutes, setLookbackMinutes] = useState(120);

  const { orderbook, heatmapSnapshots, connected } = useMarketSocket({
    symbol,
    interval: "1m",
    depthLimit: 1000,
    heatmapMaxSnapshots: 1800,
  });

  const {
    candles: volumeCandles,
    heatmap: historicalHeatmap,
    loading,
    error,
  } = useVolumeCandles({
    symbol,
    lookbackMinutes,
    targetVolume,
    priceBucketSize,
  });

  return (
    <main className="terminal">
      <header className="topbar">
        <div>
          <h1>Crypto Liquidity Terminal</h1>
          <p>
            Volume candles, historical volume profile, live order book, and
            liquidity heatmap
          </p>
        </div>

        <div className="controls">
          <select
            value={symbol}
            onChange={(event) => setSymbol(event.target.value)}
          >
            <option value="btcusdt">BTC/USDT</option>
            <option value="ethusdt">ETH/USDT</option>
            <option value="solusdt">SOL/USDT</option>
            <option value="bnbusdt">BNB/USDT</option>
          </select>

          <select
            value={targetVolume}
            onChange={(event) => setTargetVolume(Number(event.target.value))}
          >
            <option value={1}>1 volume candle</option>
            <option value={2}>2 volume candle</option>
            <option value={5}>5 volume candle</option>
            <option value={10}>10 volume candle</option>
            <option value={25}>25 volume candle</option>
            <option value={50}>50 volume candle</option>
          </select>

          <select
            value={priceBucketSize}
            onChange={(event) => setPriceBucketSize(Number(event.target.value))}
          >
            <option value={0.1}>0.1 profile bucket</option>
            <option value={0.5}>0.5 profile bucket</option>
            <option value={1}>1 profile bucket</option>
            <option value={5}>5 profile bucket</option>
            <option value={10}>10 profile bucket</option>
            <option value={25}>25 profile bucket</option>
            <option value={50}>50 profile bucket</option>
          </select>

          <select
            value={lookbackMinutes}
            onChange={(event) => setLookbackMinutes(Number(event.target.value))}
          >
            <option value={30}>30m history</option>
            <option value={60}>1h history</option>
            <option value={120}>2h history</option>
            <option value={240}>4h history</option>
            <option value={720}>12h history</option>
          </select>

          <span className={connected ? "status online" : "status offline"}>
            {connected ? "Live" : "Offline"}
          </span>
        </div>
      </header>

      {loading && (
        <div className="info-banner">Loading historical volume data...</div>
      )}
      {error && <div className="error-banner">{error}</div>}

      <section className="layout">
        <div className="main-column">
          <div className="chart-panel">
            <OrderFlowChart
              candles={volumeCandles}
              heatmap={historicalHeatmap}
              height={720}
              priceBucketSize={priceBucketSize}
            />
          </div>

          <OrderBookHeatmap
            snapshots={heatmapSnapshots}
            height={520}
            priceBucketSize={priceBucketSize}
          />
        </div>

        <OrderBook orderbook={orderbook} />
      </section>
    </main>
  );
}
