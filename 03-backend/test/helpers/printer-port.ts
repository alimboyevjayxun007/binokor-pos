/**
 * ADR-13 — `printer_port` is limited to the RAW/JetDirect range 9100-9109, so a
 * fake network printer in tests must listen on a free port of that range.
 */
import { createServer, type Server } from 'node:net';

export const PRINTER_TEST_PORTS = [9100, 9101, 9102, 9103, 9104, 9105, 9106, 9107, 9108, 9109];

function tryListen(server: Server, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const onError = () => {
      server.off('listening', onListening);
      resolve(false);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve(true);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

/** Binds `server` to 127.0.0.1 on the first free port in 9100-9109 and returns it. */
export async function listenOnPrinterPort(server: Server): Promise<number> {
  for (const port of PRINTER_TEST_PORTS) {
    if (await tryListen(server, port)) return port;
  }
  throw new Error('No free port in 9100-9109 on 127.0.0.1 for the fake printer');
}

/** A port in 9100-9109 with nothing listening on it (bound and released). */
export async function freePrinterPort(): Promise<number> {
  const probe = createServer();
  const port = await listenOnPrinterPort(probe);
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}
