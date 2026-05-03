import { z } from "zod";
import { fetchBinanceAggTrades } from "../providers/binanceHistoricalClient.js";
import { normalizeAggTrade } from "../services/volumeAggregationService.js";
import { buildExecutedVolumeHeatmapFromCandles, buildOrderFlowVolumeCandles, } from "../services/orderFlowAggregationService.js";
const HistoricalVolumeQuerySchema = z.object({
    symbol: z.string().default("BTCUSDT"),
    lookbackMinutes: z.coerce.number().min(1).max(1440).default(120),
    targetVolume: z.coerce.number().positive().default(5),
    priceBucketSize: z.coerce.number().positive().default(10),
    maxPages: z.coerce.number().min(1).max(100).default(20),
});
export async function historyRoutes(app) {
    app.get("/api/history/volume-candles", async (request) => {
        const query = HistoricalVolumeQuerySchema.parse(request.query);
        const endTime = Date.now();
        const startTime = endTime - query.lookbackMinutes * 60 * 1000;
        const rawTrades = await fetchBinanceAggTrades({
            symbol: query.symbol,
            startTime,
            endTime,
            maxPages: query.maxPages,
        });
        const trades = rawTrades.map((trade) => normalizeAggTrade(query.symbol, trade));
        const candles = buildOrderFlowVolumeCandles({
            trades,
            targetVolume: query.targetVolume,
            priceBucketSize: query.priceBucketSize,
        });
        const heatmap = buildExecutedVolumeHeatmapFromCandles(candles);
        return {
            symbol: query.symbol.toUpperCase(),
            provider: "binance",
            targetVolume: query.targetVolume,
            priceBucketSize: query.priceBucketSize,
            candles,
            heatmap,
        };
    });
}
