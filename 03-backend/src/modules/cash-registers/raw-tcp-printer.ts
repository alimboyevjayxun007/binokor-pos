import { createConnection } from 'node:net';

export interface RawTcpTimeouts {
  connectMs: number;
  writeMs: number;
}

export const DEFAULT_RAW_TCP_TIMEOUTS: RawTcpTimeouts = {
  connectMs: 3000,
  writeMs: 3000,
};

/**
 * Sends `data` to a raw-TCP (port 9100 style) printer and closes the socket.
 * Rejects on connection errors and when connecting or flushing the data takes
 * longer than the given timeouts.
 */
export function sendRawTcp(
  address: string,
  port: number,
  data: Buffer,
  timeouts: RawTcpTimeouts = DEFAULT_RAW_TCP_TIMEOUTS,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host: address, port });
    let settled = false;
    let timer = setTimeout(
      () => fail(new Error('connect timeout')),
      timeouts.connectMs,
    );

    function fail(error: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      reject(error);
    }

    // `on`, not `once`: a second error after the first must not become an unhandled 'error' event.
    socket.on('error', fail);
    socket.once('connect', () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => fail(new Error('write timeout')),
        timeouts.writeMs,
      );
      socket.end(data, () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        resolve();
      });
    });
  });
}
