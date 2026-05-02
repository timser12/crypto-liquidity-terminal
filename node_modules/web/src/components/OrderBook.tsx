import type { OrderBookSnapshot } from "@crypto-terminal/shared";

type Props = {
  orderbook: OrderBookSnapshot | null;
};

function formatNumber(value: number, decimals = 2) {
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function OrderBook({ orderbook }: Props) {
  if (!orderbook) {
    return <div className="panel">Waiting for order book...</div>;
  }

  const bestBid = orderbook.bids[0]?.price ?? 0;
  const bestAsk = orderbook.asks[0]?.price ?? 0;
  const spread = bestAsk - bestBid;
  const mid = (bestAsk + bestBid) / 2;
  const spreadBps = mid > 0 ? (spread / mid) * 10_000 : 0;

  const maxTotal = Math.max(
    ...orderbook.bids.map((level) => level.total),
    ...orderbook.asks.map((level) => level.total),
    1,
  );

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2>Order Book</h2>
          <span>
            {orderbook.provider.toUpperCase()} · {orderbook.symbol}
          </span>
        </div>
        <div className="spread">
          Spread: {formatNumber(spread, 2)} / {formatNumber(spreadBps, 2)} bps
        </div>
      </div>

      <div className="book-table header">
        <span>Price</span>
        <span>Quantity</span>
        <span>Total</span>
      </div>

      <div className="asks">
        {[...orderbook.asks].reverse().map((level) => (
          <div className="book-row ask" key={`ask-${level.price}`}>
            <div
              className="depth-bar"
              style={{ width: `${(level.total / maxTotal) * 100}%` }}
            />
            <span>{formatNumber(level.price, 2)}</span>
            <span>{formatNumber(level.quantity, 5)}</span>
            <span>{formatNumber(level.total, 5)}</span>
          </div>
        ))}
      </div>

      <div className="mid-price">Mid: {formatNumber(mid, 2)}</div>

      <div className="bids">
        {orderbook.bids.map((level) => (
          <div className="book-row bid" key={`bid-${level.price}`}>
            <div
              className="depth-bar"
              style={{ width: `${(level.total / maxTotal) * 100}%` }}
            />
            <span>{formatNumber(level.price, 2)}</span>
            <span>{formatNumber(level.quantity, 5)}</span>
            <span>{formatNumber(level.total, 5)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
