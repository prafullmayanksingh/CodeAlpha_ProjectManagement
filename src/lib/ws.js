/**
 * Native RFC 6455 WebSocket Server Hub (Zero npm dependencies)
 * Handles handshake upgrade, frame decoding (text, ping, close), frame encoding,
 * and room-based / user-based broadcasting for live Kanban updates & notifications.
 */

const crypto = require('crypto');
const { verifyToken } = require('./crypto');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

class WebSocketHub {
  constructor() {
    // Set of connected client objects: { socket, userId, projectId, buffer }
    this.clients = new Set();
  }

  attach(httpServer) {
    httpServer.on('upgrade', (req, socket) => {
      const urlObj = new URL(req.url, 'http://localhost');
      if (urlObj.pathname !== '/ws') {
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.destroy();
        return;
      }

      const token = urlObj.searchParams.get('token') || '';
      const userId = verifyToken(token);

      const acceptKey = crypto
        .createHash('sha1')
        .update(key + WS_GUID)
        .digest('base64');

      const responseHeaders = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n'
      ];

      socket.write(responseHeaders.join('\r\n'));

      const client = {
        socket,
        userId: userId || null,
        projectId: null,
        buffer: Buffer.alloc(0)
      };

      this.clients.add(client);

      socket.on('data', (chunk) => {
        this._handleChunk(client, chunk);
      });

      socket.on('close', () => {
        this.clients.delete(client);
      });

      socket.on('error', () => {
        this.clients.delete(client);
      });

      // Confirm connection
      this.sendToClient(client, {
        type: 'connected',
        authenticated: Boolean(userId)
      });
    });
  }

  _handleChunk(client, chunk) {
    client.buffer = Buffer.concat([client.buffer, chunk]);

    while (client.buffer.length >= 2) {
      const firstByte = client.buffer[0];
      const secondByte = client.buffer[1];
      const opcode = firstByte & 0x0f;
      const isMasked = Boolean(secondByte & 0x80);
      let payloadLength = secondByte & 0x7f;
      let offset = 2;

      if (payloadLength === 126) {
        if (client.buffer.length < 4) return;
        payloadLength = client.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLength === 127) {
        if (client.buffer.length < 10) return;
        payloadLength = Number(client.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLength = isMasked ? 4 : 0;
      const totalFrameLength = offset + maskLength + payloadLength;
      if (client.buffer.length < totalFrameLength) return;

      let payload = client.buffer.subarray(offset + maskLength, totalFrameLength);

      if (isMasked) {
        const mask = client.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLength);
        for (let i = 0; i < payloadLength; i++) {
          unmasked[i] = payload[i] ^ mask[i % 4];
        }
        payload = unmasked;
      }

      client.buffer = client.buffer.subarray(totalFrameLength);

      // Opcode 0x8 = Close
      if (opcode === 0x8) {
        client.socket.end();
        this.clients.delete(client);
        return;
      }

      // Opcode 0x9 = Ping -> send Pong (0xA)
      if (opcode === 0x9) {
        this._writeFrame(client.socket, 0x0a, payload);
        continue;
      }

      // Opcode 0x1 = Text frame
      if (opcode === 0x1) {
        try {
          const message = JSON.parse(payload.toString('utf8'));
          this._onMessage(client, message);
        } catch (_err) {
          // Ignore malformed JSON frames
        }
      }
    }
  }

  _onMessage(client, msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'subscribe_project' && typeof msg.projectId === 'string') {
      client.projectId = msg.projectId;
      this.broadcastPresence(msg.projectId);
    } else if (msg.type === 'auth' && typeof msg.token === 'string') {
      client.userId = verifyToken(msg.token);
    }
  }

  _writeFrame(socket, opcode, payloadBuffer) {
    if (socket.destroyed) return;
    const length = payloadBuffer.length;
    let header;

    if (length < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = length;
    } else if (length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(length), 2);
    }

    try {
      socket.write(Buffer.concat([header, payloadBuffer]));
    } catch (_err) {
      // Socket closed mid-write
    }
  }

  sendToClient(client, data) {
    const jsonBuf = Buffer.from(JSON.stringify(data), 'utf8');
    this._writeFrame(client.socket, 0x01, jsonBuf);
  }

  broadcastToProject(projectId, data) {
    for (const client of this.clients) {
      if (client.projectId === projectId) {
        this.sendToClient(client, data);
      }
    }
  }

  sendToUser(userId, data) {
    for (const client of this.clients) {
      if (client.userId === userId) {
        this.sendToClient(client, data);
      }
    }
  }

  broadcastPresence(projectId) {
    const activeUserIds = Array.from(this.clients)
      .filter((c) => c.projectId === projectId && c.userId)
      .map((c) => c.userId);

    const uniqueIds = Array.from(new Set(activeUserIds));
    this.broadcastToProject(projectId, {
      type: 'presence_update',
      projectId,
      onlineUserIds: uniqueIds
    });
  }
}

const wsHub = new WebSocketHub();
module.exports = { wsHub };
