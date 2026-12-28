// scripts/sync-rig/src/phone/ps-shim.ts
// Stand-in for `@powersync/react-native` in the headless phone: the same `@powersync/common`
// version the app pins, with the Node SDK's database (node:sqlite plus the PowerSync core
// extension) where the app has op-sqlite with SQLCipher. Not encrypted: the key is ignored.
export * from '@powersync/common';
import { PowerSyncDatabase as NodeDatabase } from '@powersync/node';
import { join, dirname } from 'node:path';
import { isRigSyncAddress, net, refuseStray } from './net';

const RETRY_MS = Number(process.env.RIG_RETRY_MS ?? 1000);

// The sync stream is a WebSocket the SDK opens itself (not through fetch): hand it out through
// the rig's network so a scenario can cut it. The file is imported by path because the
// package's export map names only its entry point; it is the same module the SDK loads.
const nodeEntry = Bun.resolveSync('@powersync/node', import.meta.dir);
const remoteModule = await import(join(dirname(nodeEntry), 'sync/stream/NodeRemote.js'));
const realCreateSocket = remoteModule.NodeRemote.prototype.createSocket;
remoteModule.NodeRemote.prototype.createSocket = function createSocket(url: string) {
  // Only the rig's own sync service: a stream to anything else is refused (src/phone/net.ts).
  if (!isRigSyncAddress(url)) throw refuseStray(url);
  // Port 9 (discard) is closed: the connection is refused, as with no network.
  const socket = realCreateSocket.call(this, net.sync === 'down' ? 'ws://127.0.0.1:9/offline' : url);
  net.sockets.add(socket);
  socket.addEventListener?.('close', () => net.sockets.delete(socket));
  return socket;
};

export class PowerSyncDatabase extends NodeDatabase {
  constructor(options: any) {
    const { database, ...rest } = options;
    super({
      ...rest,
      database: {
        dbFilename: database.dbFilename,
        dbLocation: process.env.RIG_PHONE_DIR,
        implementation: { type: 'node:sqlite' },
      },
    });
  }

  // The app passes only the transport. Retries are sped up (the SDK's default is 5 s) so a
  // scenario does not wait on them; nothing else about connecting changes.
  connect(connector: any, options?: any) {
    return super.connect(connector, { retryDelayMs: RETRY_MS, crudUploadThrottleMs: 200, ...options });
  }
}
