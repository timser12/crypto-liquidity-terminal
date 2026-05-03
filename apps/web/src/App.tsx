import { useState } from "react";
import { CandlestickChart } from "./components/CandlestickChart";
import { OrderBook } from "./components/OrderBook";
import { OrderBookHeatmap } from "./components/OrderBookHeatmap";
import { useMarketSocket } from "./hooks/useMarketSocket";
import "./styles.css";

export default function App() {
  const [symbol, setSymbol] = useState("btcusdt");
  const [levels, setLevels] = useState(20);
  const [priceBucketSize, setPriceBucketSize] = useState(1);

  const { candles, orderbook, heatmapSnapshots, connected } = useMarketSocket({
    symbol,
    interval: "1m",
    depthLimit: 1000,
    heatmapMaxSnapshots: 1800,
  });

  return (
    <main className="terminal">
      <header className="topbar">
        <div>
          <h1>Crypto Liquidity Terminal</h1>
          <p>Live candlestick chart, order book, and liquidity heatmap</p>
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
            value={levels}
            onChange={(event) => setLevels(Number(event.target.value))}
          >
            <option value={5}>5 levels</option>
            <option value={10}>10 levels</option>
            <option value={20}>20 levels</option>
          </select>

          <select
            value={priceBucketSize}
            onChange={(event) => setPriceBucketSize(Number(event.target.value))}
          >
            <option value={0.1}>0.1 price bucket</option>
            <option value={0.5}>0.5 price bucket</option>
            <option value={1}>1 price bucket</option>
            <option value={5}>5 price bucket</option>
            <option value={10}>10 price bucket</option>
          </select>

          <span className={connected ? "status online" : "status offline"}>
            {connected ? "Live" : "Offline"}
          </span>
        </div>
      </header>

      <section className="layout">
        <div className="main-column">
          <div className="chart-panel">
            <CandlestickChart candles={candles} />
          </div>

          <OrderBookHeatmap
            snapshots={heatmapSnapshots}
            height={360}
            priceBucketSize={priceBucketSize}
          />
        </div>

        <OrderBook orderbook={orderbook} />
      </section>
    </main>
  );
}
