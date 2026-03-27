/**
 * P2P通信模块 - 基于PeerJS实现WebRTC多人实时交互
 * 支持最多20人同时在线，包含断线重连和心跳检测机制
 */

class P2PManager {
  constructor() {
    // PeerJS实例
    this.peer = null;
    // 当前节点ID
    this.peerId = null;
    // 是否为主持人（房主）
    this.isHost = false;
    // 房间ID
    this.roomId = null;
    // 连接映射表 { peerId: DataConnection }
    this.connections = new Map();
    // 玩家信息映射 { peerId: { name, joinTime, isHost } }
    this.players = new Map();
    // 最大玩家数
    this.maxPlayers = 20;
    // 事件回调
    this.eventHandlers = {};
    // 重连配置
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 2000;
    // 心跳配置
    this.heartbeatInterval = null;
    this.heartbeatTimeout = 15000;
    this.lastHeartbeats = new Map();
    // 连接状态
    this.isConnected = false;
    this.isDestroyed = false;
    // 玩家昵称
    this.playerName = '';
    // 消息队列（断线期间缓存）
    this.messageQueue = [];
    // PeerJS服务器配置（使用公共STUN/TURN服务器）
    this.peerConfig = {
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' },
          { urls: 'stun:stun4.l.google.com:19302' }
        ]
      },
      debug: 1 // 0:无日志 1:错误 2:警告 3:全部
    };
  }

  /**
   * 注册事件监听
   * @param {string} event - 事件名称
   * @param {Function} handler - 回调函数
   */
  on(event, handler) {
    if (!this.eventHandlers[event]) {
      this.eventHandlers[event] = [];
    }
    this.eventHandlers[event].push(handler);
  }

  /**
   * 触发事件
   * @param {string} event - 事件名称
   * @param {*} data - 事件数据
   */
  emit(event, data) {
    const handlers = this.eventHandlers[event] || [];
    handlers.forEach(handler => {
      try {
        handler(data);
      } catch (e) {
        console.error(`[P2P] 事件处理错误 (${event}):`, e);
      }
    });
  }

  /**
   * 生成房间ID（6位大写字母+数字）
   * @returns {string}
   */
  generateRoomId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  /**
   * 初始化PeerJS连接
   * @param {string} peerId - 节点ID（房间ID前缀+随机后缀）
   * @returns {Promise<string>} 实际分配的peerId
   */
  initPeer(peerId) {
    return new Promise((resolve, reject) => {
      if (this.peer && !this.peer.destroyed) {
        this.peer.destroy();
      }

      this.peer = new Peer(peerId, this.peerConfig);

      this.peer.on('open', (id) => {
        console.log('[P2P] 节点已连接，ID:', id);
        this.peerId = id;
        this.isConnected = true;
        this.isDestroyed = false;
        this.reconnectAttempts = 0;
        this.emit('connected', { peerId: id });
        resolve(id);
      });

      this.peer.on('connection', (conn) => {
        this.handleIncomingConnection(conn);
      });

      this.peer.on('disconnected', () => {
        console.warn('[P2P] 与信令服务器断开连接');
        this.isConnected = false;
        this.emit('disconnected', {});
        this.attemptReconnect();
      });

      this.peer.on('error', (err) => {
        console.error('[P2P] PeerJS错误:', err.type, err.message);
        this.handlePeerError(err, reject);
      });

      this.peer.on('close', () => {
        console.log('[P2P] Peer已关闭');
        this.isConnected = false;
        this.isDestroyed = true;
      });

      // 连接超时
      setTimeout(() => {
        if (!this.isConnected) {
          reject(new Error('连接超时，请检查网络'));
        }
      }, 10000);
    });
  }

  /**
   * 创建房间（主持人）
   * @param {string} playerName - 主持人昵称
   * @returns {Promise<string>} 房间ID
   */
  async createRoom(playerName) {
    this.playerName = playerName;
    this.isHost = true;
    this.roomId = this.generateRoomId();

    // 主持人的peerId = "HGT_" + 房间ID
    const hostPeerId = `HGT_${this.roomId}`;

    try {
      await this.initPeer(hostPeerId);

      // 将自己加入玩家列表
      this.players.set(this.peerId, {
        name: playerName,
        joinTime: Date.now(),
        isHost: true
      });

      // 启动心跳检测
      this.startHeartbeat();

      this.emit('roomCreated', {
        roomId: this.roomId,
        hostName: playerName
      });

      this.emit('playerListUpdated', this.getPlayerList());

      return this.roomId;
    } catch (err) {
      this.isHost = false;
      this.roomId = null;
      throw err;
    }
  }

  /**
   * 加入房间（玩家）
   * @param {string} roomId - 房间ID
   * @param {string} playerName - 玩家昵称
   * @returns {Promise<void>}
   */
  async joinRoom(roomId, playerName) {
    this.playerName = playerName;
    this.isHost = false;
    this.roomId = roomId.toUpperCase();

    // 玩家的peerId = "HGT_" + 房间ID + "_" + 随机后缀
    const suffix = Math.random().toString(36).substring(2, 8);
    const playerPeerId = `HGT_${this.roomId}_${suffix}`;

    try {
      await this.initPeer(playerPeerId);

      // 连接到主持人
      const hostPeerId = `HGT_${this.roomId}`;
      await this.connectToPeer(hostPeerId);

      // 发送加入请求
      this.sendTo(hostPeerId, {
        type: 'join_request',
        data: {
          name: playerName,
          peerId: this.peerId
        }
      });

      // 启动心跳
      this.startHeartbeat();

    } catch (err) {
      this.roomId = null;
      throw err;
    }
  }

  /**
   * 连接到指定节点
   * @param {string} targetPeerId - 目标节点ID
   * @returns {Promise<DataConnection>}
   */
  connectToPeer(targetPeerId) {
    return new Promise((resolve, reject) => {
      if (this.connections.has(targetPeerId)) {
        resolve(this.connections.get(targetPeerId));
        return;
      }

      const conn = this.peer.connect(targetPeerId, {
        reliable: true,
        serialization: 'json'
      });

      const timeout = setTimeout(() => {
        reject(new Error('连接目标节点超时'));
      }, 8000);

      conn.on('open', () => {
        clearTimeout(timeout);
        this.registerConnection(conn);
        resolve(conn);
      });

      conn.on('error', (err) => {
        clearTimeout(timeout);
        console.error('[P2P] 连接错误:', err);
        reject(err);
      });
    });
  }

  /**
   * 处理传入连接
   * @param {DataConnection} conn
   */
  handleIncomingConnection(conn) {
    conn.on('open', () => {
      console.log('[P2P] 收到新连接:', conn.peer);
      this.registerConnection(conn);
    });
  }

  /**
   * 注册并管理连接
   * @param {DataConnection} conn
   */
  registerConnection(conn) {
    const peerId = conn.peer;
    this.connections.set(peerId, conn);
    this.lastHeartbeats.set(peerId, Date.now());

    conn.on('data', (message) => {
      this.handleMessage(peerId, message);
    });

    conn.on('close', () => {
      console.log('[P2P] 连接关闭:', peerId);
      this.handlePeerDisconnect(peerId);
    });

    conn.on('error', (err) => {
      console.error('[P2P] 连接错误:', peerId, err);
      this.handlePeerDisconnect(peerId);
    });

    // 发送缓存的消息
    this.flushMessageQueue(peerId);
  }

  /**
   * 处理收到的消息
   * @param {string} fromPeerId - 发送者ID
   * @param {Object} message - 消息对象
   */
  handleMessage(fromPeerId, message) {
    if (!message || !message.type) return;

    // 更新心跳时间
    this.lastHeartbeats.set(fromPeerId, Date.now());

    switch (message.type) {
      case 'join_request':
        this.handleJoinRequest(fromPeerId, message.data);
        break;

      case 'join_approved':
        this.handleJoinApproved(message.data);
        break;

      case 'join_rejected':
        this.emit('joinRejected', message.data);
        break;

      case 'player_joined':
        this.handlePlayerJoined(message.data);
        break;

      case 'player_left':
        this.handlePlayerLeft(message.data);
        break;

      case 'sync_players':
        this.handleSyncPlayers(message.data);
        break;

      case 'game_message':
        this.emit('gameMessage', {
          from: fromPeerId,
          ...message.data
        });
        break;

      case 'heartbeat':
        this.sendTo(fromPeerId, { type: 'heartbeat_ack' });
        break;

      case 'heartbeat_ack':
        // 心跳响应，已在上面更新了时间
        break;

      case 'host_transfer':
        this.handleHostTransfer(message.data);
        break;

      case 'room_closed':
        this.emit('roomClosed', message.data);
        this.cleanup();
        break;

      default:
        // 转发自定义消息类型
        this.emit(message.type, {
          from: fromPeerId,
          ...message.data
        });
        break;
    }
  }

  /**
   * 处理加入请求（仅主持人）
   * @param {string} fromPeerId
   * @param {Object} data
   */
  handleJoinRequest(fromPeerId, data) {
    if (!this.isHost) return;

    // 检查人数上限
    if (this.players.size >= this.maxPlayers) {
      this.sendTo(fromPeerId, {
        type: 'join_rejected',
        data: { reason: '房间已满（最多20人）' }
      });
      return;
    }

    // 检查昵称重复
    const existingNames = Array.from(this.players.values()).map(p => p.name);
    if (existingNames.includes(data.name)) {
      this.sendTo(fromPeerId, {
        type: 'join_rejected',
        data: { reason: '昵称已被使用，请更换' }
      });
      return;
    }

    // 添加玩家
    const playerInfo = {
      name: data.name,
      joinTime: Date.now(),
      isHost: false
    };
    this.players.set(fromPeerId, playerInfo);

    // 通知新玩家加入成功，同步完整玩家列表
    this.sendTo(fromPeerId, {
      type: 'join_approved',
      data: {
        roomId: this.roomId,
        players: this.getPlayerListData()
      }
    });

    // 广播新玩家加入消息给其他人
    this.broadcast({
      type: 'player_joined',
      data: {
        peerId: fromPeerId,
        ...playerInfo
      }
    }, fromPeerId);

    this.emit('playerListUpdated', this.getPlayerList());
    this.emit('playerJoined', { peerId: fromPeerId, ...playerInfo });
  }

  /**
   * 处理加入批准（玩家端）
   * @param {Object} data
   */
  handleJoinApproved(data) {
    // 同步玩家列表
    this.players.clear();
    if (data.players) {
      Object.entries(data.players).forEach(([peerId, info]) => {
        this.players.set(peerId, info);
      });
    }

    // 将自己加入
    this.players.set(this.peerId, {
      name: this.playerName,
      joinTime: Date.now(),
      isHost: false
    });

    this.emit('joinApproved', { roomId: data.roomId });
    this.emit('playerListUpdated', this.getPlayerList());
  }

  /**
   * 处理新玩家加入通知
   * @param {Object} data
   */
  handlePlayerJoined(data) {
    this.players.set(data.peerId, {
      name: data.name,
      joinTime: data.joinTime,
      isHost: data.isHost
    });
    this.emit('playerListUpdated', this.getPlayerList());
    this.emit('playerJoined', data);
  }

  /**
   * 处理玩家离开通知
   * @param {Object} data
   */
  handlePlayerLeft(data) {
    this.players.delete(data.peerId);
    this.emit('playerListUpdated', this.getPlayerList());
    this.emit('playerLeft', data);
  }

  /**
   * 处理玩家断开连接
   * @param {string} peerId
   */
  handlePeerDisconnect(peerId) {
    this.connections.delete(peerId);
    this.lastHeartbeats.delete(peerId);

    const playerInfo = this.players.get(peerId);
    if (playerInfo) {
      this.players.delete(peerId);

      // 如果是主持人，广播通知
      if (this.isHost) {
        this.broadcast({
          type: 'player_left',
          data: {
            peerId: peerId,
            name: playerInfo.name
          }
        });
      }

      this.emit('playerListUpdated', this.getPlayerList());
      this.emit('playerLeft', { peerId, name: playerInfo.name });

      // 如果断开的是主持人，尝试转移主持人
      if (playerInfo.isHost && !this.isHost) {
        this.emit('hostDisconnected', {});
      }
    }
  }

  /**
   * 处理同步玩家列表
   * @param {Object} data
   */
  handleSyncPlayers(data) {
    this.players.clear();
    Object.entries(data.players).forEach(([peerId, info]) => {
      this.players.set(peerId, info);
    });
    this.emit('playerListUpdated', this.getPlayerList());
  }

  /**
   * 处理主持人转移
   * @param {Object} data
   */
  handleHostTransfer(data) {
    if (data.newHostPeerId === this.peerId) {
      this.isHost = true;
      this.emit('becameHost', {});
    }

    // 更新玩家列表中的主持人标记
    this.players.forEach((info, peerId) => {
      info.isHost = (peerId === data.newHostPeerId);
    });

    this.emit('playerListUpdated', this.getPlayerList());
    this.emit('hostTransferred', data);
  }

  /**
   * 向指定节点发送消息
   * @param {string} targetPeerId - 目标节点ID
   * @param {Object} message - 消息对象
   */
  sendTo(targetPeerId, message) {
    const conn = this.connections.get(targetPeerId);
    if (conn && conn.open) {
      try {
        conn.send(message);
      } catch (e) {
        console.error('[P2P] 发送消息失败:', e);
        this.messageQueue.push({ target: targetPeerId, message });
      }
    } else {
      this.messageQueue.push({ target: targetPeerId, message });
    }
  }

  /**
   * 广播消息给所有连接的节点
   * @param {Object} message - 消息对象
   * @param {string} excludePeerId - 排除的节点ID
   */
  broadcast(message, excludePeerId = null) {
    this.connections.forEach((conn, peerId) => {
      if (peerId !== excludePeerId && conn.open) {
        try {
          conn.send(message);
        } catch (e) {
          console.error('[P2P] 广播消息失败:', peerId, e);
        }
      }
    });
  }

  /**
   * 发送游戏消息（封装为game_message类型）
   * @param {Object} data - 游戏数据
   * @param {string} targetPeerId - 目标节点（为空则广播）
   */
  sendGameMessage(data, targetPeerId = null) {
    const message = {
      type: 'game_message',
      data: {
        ...data,
        senderName: this.playerName,
        timestamp: Date.now()
      }
    };

    if (targetPeerId) {
      this.sendTo(targetPeerId, message);
    } else {
      // 广播给所有人
      this.broadcast(message);
      // 同时触发本地事件（自己也能看到）
      this.emit('gameMessage', {
        from: this.peerId,
        ...message.data
      });
    }
  }

  /**
   * 发送缓存的消息
   * @param {string} peerId
   */
  flushMessageQueue(peerId) {
    const pending = this.messageQueue.filter(m => m.target === peerId);
    this.messageQueue = this.messageQueue.filter(m => m.target !== peerId);

    pending.forEach(({ message }) => {
      this.sendTo(peerId, message);
    });
  }

  /**
   * 启动心跳检测
   */
  startHeartbeat() {
    this.stopHeartbeat();

    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();

      // 发送心跳
      this.connections.forEach((conn, peerId) => {
        if (conn.open) {
          try {
            conn.send({ type: 'heartbeat' });
          } catch (e) {
            // 忽略
          }
        }
      });

      // 检测超时节点
      this.lastHeartbeats.forEach((lastTime, peerId) => {
        if (now - lastTime > this.heartbeatTimeout) {
          console.warn('[P2P] 心跳超时，断开:', peerId);
          this.handlePeerDisconnect(peerId);
        }
      });
    }, 5000);
  }

  /**
   * 停止心跳检测
   */
  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /**
   * 尝试重连
   */
  attemptReconnect() {
    if (this.isDestroyed || this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.emit('reconnectFailed', {
        attempts: this.reconnectAttempts
      });
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * this.reconnectAttempts;

    console.log(`[P2P] 尝试重连 (${this.reconnectAttempts}/${this.maxReconnectAttempts})，${delay}ms后...`);

    this.emit('reconnecting', {
      attempt: this.reconnectAttempts,
      maxAttempts: this.maxReconnectAttempts
    });

    setTimeout(() => {
      if (this.peer && !this.peer.destroyed) {
        this.peer.reconnect();
      }
    }, delay);
  }

  /**
   * 处理PeerJS错误
   * @param {Error} err
   * @param {Function} reject - Promise reject回调
   */
  handlePeerError(err, reject) {
    switch (err.type) {
      case 'peer-unavailable':
        // 目标节点不可用（房间不存在）
        this.emit('error', { message: '房间不存在或已关闭' });
        if (reject) reject(new Error('房间不存在或已关闭'));
        break;

      case 'unavailable-id':
        // ID已被占用（房间已存在）
        this.emit('error', { message: '房间号已被占用，请重试' });
        if (reject) reject(new Error('房间号已被占用'));
        break;

      case 'network':
        // 网络错误
        this.emit('error', { message: '网络连接失败，请检查网络' });
        this.attemptReconnect();
        break;

      case 'disconnected':
        // 断开连接
        this.attemptReconnect();
        break;

      case 'server-error':
        this.emit('error', { message: '信令服务器错误，请稍后重试' });
        if (reject) reject(new Error('服务器错误'));
        break;

      default:
        this.emit('error', { message: `连接错误: ${err.message}` });
        if (reject) reject(err);
        break;
    }
  }

  /**
   * 获取玩家列表（数组格式）
   * @returns {Array<Object>}
   */
  getPlayerList() {
    const list = [];
    this.players.forEach((info, peerId) => {
      list.push({
        peerId,
        name: info.name,
        isHost: info.isHost,
        joinTime: info.joinTime,
        isMe: peerId === this.peerId
      });
    });
    // 按加入时间排序，主持人在最前
    list.sort((a, b) => {
      if (a.isHost) return -1;
      if (b.isHost) return 1;
      return a.joinTime - b.joinTime;
    });
    return list;
  }

  /**
   * 获取玩家列表（对象格式，用于同步）
   * @returns {Object}
   */
  getPlayerListData() {
    const data = {};
    this.players.forEach((info, peerId) => {
      data[peerId] = { ...info };
    });
    return data;
  }

  /**
   * 获取当前玩家数量
   * @returns {number}
   */
  getPlayerCount() {
    return this.players.size;
  }

  /**
   * 关闭房间（仅主持人）
   */
  closeRoom() {
    if (!this.isHost) return;

    this.broadcast({
      type: 'room_closed',
      data: { reason: '主持人关闭了房间' }
    });

    setTimeout(() => {
      this.cleanup();
    }, 500);
  }

  /**
   * 离开房间（玩家）
   */
  leaveRoom() {
    if (this.isHost) {
      // 主持人离开 = 关闭房间
      this.closeRoom();
    } else {
      // 通知主持人
      const hostPeerId = `HGT_${this.roomId}`;
      this.sendTo(hostPeerId, {
        type: 'player_leave',
        data: {
          peerId: this.peerId,
          name: this.playerName
        }
      });

      setTimeout(() => {
        this.cleanup();
      }, 300);
    }
  }

  /**
   * 清理所有连接和状态
   */
  cleanup() {
    this.stopHeartbeat();

    // 关闭所有连接
    this.connections.forEach((conn) => {
      try {
        conn.close();
      } catch (e) {
        // 忽略
      }
    });
    this.connections.clear();
    this.players.clear();
    this.lastHeartbeats.clear();
    this.messageQueue = [];

    // 销毁Peer
    if (this.peer && !this.peer.destroyed) {
      this.peer.destroy();
    }

    this.isConnected = false;
    this.isDestroyed = true;
    this.isHost = false;
    this.roomId = null;

    this.emit('cleanup', {});
  }

  /**
   * 获取连接状态信息
   * @returns {Object}
   */
  getStatus() {
    return {
      isConnected: this.isConnected,
      isHost: this.isHost,
      roomId: this.roomId,
      peerId: this.peerId,
      playerCount: this.players.size,
      connectionCount: this.connections.size,
      playerName: this.playerName
    };
  }
}

// 导出单例
window.P2PManager = P2PManager;
