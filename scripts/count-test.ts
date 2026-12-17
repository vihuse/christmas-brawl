// M7.2 step 1: sends many WebSocket messages to the Counter of server/worker.ts and watches
// whether the server goes on counting past the free 100,000 requests a day.
//   node scripts/count-test.ts wss://christmas-brawl.<name>.workers.dev/count [messages] [per second]
// Node 22+ runs it as it is: it strips the types, and has WebSocket built in.
const [url, total = '120000', rate = '100'] = process.argv.slice(2);
if (!url) throw new Error('Give the address, such as wss://christmas-brawl.<name>.workers.dev/count');
const TOTAL = Number(total);
// Timers on Windows are coarse, so it sends a burst every 100 ms.
const BURST = Math.max(1, Math.round(Number(rate) / 10));
// Like an input message of the game, with two inputs.
const MESSAGE = JSON.stringify({ t: 'input', match: 1, i: [[1, 0.71, -0.71, 1, 0, 1, 0], [2, 0.71, -0.71, 1, 0, 1, 0]] });

const started = Date.now();
const time = () => `${((Date.now() - started) / 60000).toFixed(1)} min`;
let sent = 0;
let counted = 0;
let first: number | null = null;

function connect(): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', () => reject(new Error(`${time()}: could not connect`)));
    ws.addEventListener('message', (e) => {
      const data = JSON.parse(String(e.data));
      if (data.timer) console.log(`${time()}: 30 Hz timer on the server, gaps in ms:`, data.timer);
      if (data.count === undefined) return;
      first ??= data.count;
      counted = data.count;
      if (counted % 10000 === 0 || sent >= TOTAL) console.log(`${time()}: sent ${sent}, server counted ${counted}`);
    });
    ws.addEventListener('close', (e) => console.log(`${time()}: closed, code ${e.code} ${e.reason}, after ${sent} sent`));
  });
}

let ws = await connect();
ws.send('timer');
ws.send('count');
while (sent < TOTAL) {
  if (ws.readyState !== WebSocket.OPEN) {
    try {
      ws = await connect();
    } catch (e) {
      console.log(String(e));
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
  }
  for (let n = 0; n < BURST && sent < TOTAL; n++, sent++) ws.send(MESSAGE);
  await new Promise((r) => setTimeout(r, 100));
}
await new Promise((r) => setTimeout(r, 3000));
ws.send('count');
await new Promise((r) => setTimeout(r, 3000));
console.log(`\nDone in ${time()}: sent ${sent}; the server counted ${counted - (first ?? 0)} of them.`);
const lost = sent - (counted - (first ?? 0)) > 1000;
if (lost) console.log('Messages were lost: the free limit counts each message.');
else if (counted > 100000) console.log('All counted, past 100,000 today: 20 messages count as one.');
else console.log('All counted, but not past 100,000 today yet: send more to decide.');
ws.close();
