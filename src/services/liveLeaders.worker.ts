import { ContractTape, emptySnapshot, horizons } from '../utils/liveLeaders';

// Parse the market-wide candle feed off the chart's rendering thread.
const tapes = new Map<string, ContractTape>();
let exchangeMs = 0;
let receivedAt = 0;
let startedAt = 0;

function subscribe(symbols: string[]) {
  const allowed = new Set(symbols);
  const params = symbols.map(symbol => symbol.toLowerCase() + '@kline_1m');
  let retries = 0;
  function connect() {
    const socket = new WebSocket('wss://fstream.binance.com/market/ws');
    let lastMessage = performance.now();
    const watchdog = setInterval(() => {
      if (performance.now() - lastMessage > 15_000) socket.close();
    }, 3_000);
    socket.onopen = () => socket.send(JSON.stringify({ method: 'SUBSCRIBE', params, id: 1 }));
    socket.onmessage = event => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.code !== undefined || data.error) { socket.close(); return; }
      if (!data.k || !allowed.has(data.s)) return;
      const now = performance.now();
      if (now - lastMessage > 15_000) { socket.close(); return; }
      lastMessage = now;
      retries = 0;
      let tape = tapes.get(data.s);
      if (!tape) { tape = new ContractTape(); tapes.set(data.s, tape); }
      tape.record(data.E, data.k.t, Number(data.k.c), Number(data.k.q), data.k.x === true);
      if (data.E > exchangeMs && tape.lastSecond > 0) {
        exchangeMs = data.E;
        receivedAt = now;
        if (!startedAt) startedAt = now;
      }
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      clearInterval(watchdog);
      for (const symbol of symbols) tapes.delete(symbol);
      if (!tapes.size) startedAt = 0;
      setTimeout(connect, Math.min(30_000, 1000 * 2 ** retries++) + Math.random() * 500);
    };
  }
  connect();
}

self.onmessage = (event: MessageEvent<string[]>) => {
  const symbols = event.data;
  for (let i = 0; i < symbols.length; i += 200) subscribe(symbols.slice(i, i + 200));
  setInterval(() => {
    const snapshot = emptySnapshot();
    const now = performance.now();
    snapshot.live = !!tapes.size && now - receivedAt < 6_000;
    snapshot.elapsed = startedAt ? Math.floor((now - startedAt) / 1000) : 0;
    const second = Math.floor((exchangeMs + now - receivedAt) / 1000);
    if (snapshot.live) {
      for (const [symbol, tape] of tapes) {
        if (second - tape.lastSecond > 4) continue;
        snapshot.seen++;
        for (const window of horizons) tape.collect(symbol, second, window, snapshot.boards[window]);
      }
      for (const window of horizons) {
        snapshot.boards[window].rows.sort((a, b) => b.acceleration - a.acceleration || b.gain - a.gain || a.symbol.localeCompare(b.symbol));
      }
    }
    self.postMessage(snapshot);
  }, 1000);
};
