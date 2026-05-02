import Fastify from "fastify";
import cors from "@fastify/cors";
import { WebSocketServer } from "ws";
import { z } from "zod";
import { connectBinanceMarketStream } from "./providers/binanceProvider.js";
const app = Fastify({
    logger: true,
});
await app.register(cors, {
    origin: true,
});
app.get("/health", async () => {
    return {
        ok: true,
        service: "crypto-liquidity-terminal-api",
    };
});
const server = await app.listen({
    port: 8080,
    host: "0.0.0.0",
});
const wss = new WebSocketServer({
    server: app.server,
    path: "/market",
});
const QuerySchema = z.object({
    symbol: z.string().default("btcusdt"),
    interval: z.string().default("1m"),
    levels: z.coerce
        .number()
        .pipe(z.union([z.literal(5), z.literal(10), z.literal(20)]))
        .default(20),
});
wss.on("connection", (client, request) => {
    const url = new URL(request.url ?? "", `http://${request.headers.host}`);
    const query = QuerySchema.parse(Object.fromEntries(url.searchParams.entries()));
    app.log.info({ query }, "Client connected to market stream");
    const provider = connectBinanceMarketStream({
        symbol: query.symbol,
        interval: query.interval,
        levels: query.levels,
        onMessage: (message) => {
            if (client.readyState === client.OPEN) {
                client.send(JSON.stringify(message));
            }
        },
        onStatus: (status) => app.log.info(status),
    });
    client.on("close", () => {
        provider.close();
        app.log.info("Client disconnected from market stream");
    });
});
console.log(`API running at ${server}`);
