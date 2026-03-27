/**
 * 海龟汤游戏 - 游戏核心逻辑模块
 * 负责游戏状态管理、问答流程控制、多人同步等核心功能
 */

// 游戏状态枚举
const GameStatus = {
  WAITING: 'waiting',       // 等待开始
  PLAYING: 'playing',       // 游戏进行中
  SOLVED: 'solved',         // 已被猜中
  SURRENDERED: 'surrendered', // 已认输
  ENDED: 'ended',           // 已结束
};

// 回答类型枚举
const AnswerType = {
  YES: 'yes',
  NO: 'no',
  IRRELEVANT: 'irrelevant',
};

class GameManager {
  constructor() {
    // P2P管理器实例（外部注入）
    this.p2p = null;
    // 数据库实例（外部注入）
    this.database = null;
    // AI判断器实例（外部注入）
    this.aiJudge = null;

    // 当前游戏状态
    this.state = {
      status: GameStatus.WAITING,
      roomId: null,
      isHost: false,
      // 题目信息
      puzzle: {
        id: null,
        title: '',
        surface: '',    // 汤面
        bottom: '',     // 汤底（仅主持人持有）
        type: 'white',
        keywords: [],
      },
      // 问答历史记录
      qaHistory: [],
      // 提问次数上限（0=无限制）
      questionLimit: 0,
      // 当前提问计数
      questionCount: 0,
      // 玩家列表
      players: [],
      // 游戏开始时间
      startTime: null,
      // 游戏记录ID（数据库中的ID）
      gameRecordId: null,
    };

    // 事件回调
    this.eventHandlers = {};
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
    handlers.forEach((handler) => {
      try {
        handler(data);
      } catch (e) {
        console.error(`[Game] 事件处理错误 (${event}):`, e);
      }
    });
  }

  /**
   * 初始化游戏管理器
   * @param {Object} options
   * @param {P2PManager} options.p2p - P2P管理器实例
   * @param {DatabaseManager} options.database - 数据库实例
   * @param {Object} options.aiJudge - AI判断器实例
   */
  init({ p2p, database, aiJudge }) {
    this.p2p = p2p;
    this.database = database;
    this.aiJudge = aiJudge;

    // 监听P2P游戏消息
    this.p2p.on('gameMessage', (msg) => this.handleGameMessage(msg));
    // 监听玩家列表变化
    this.p2p.on('playerListUpdated', (players) => this.handlePlayerListUpdated(players));
    // 监听玩家离开
    this.p2p.on('playerLeft', (data) => this.handlePlayerLeft(data));
    // 监听房间关闭
    this.p2p.on('roomClosed', () => this.handleRoomClosed());
    // 监听主持人断开
    this.p2p.on('hostDisconnected', () => this.handleHostDisconnected());

    console.log('[Game] 游戏管理器初始化完成');
  }

  /**
   * 重置游戏状态
   */
  resetState() {
    this.state = {
      status: GameStatus.WAITING,
      roomId: null,
      isHost: false,
      puzzle: {
        id: null,
        title: '',
        surface: '',
        bottom: '',
        type: 'white',
        keywords: [],
      },
      qaHistory: [],
      questionLimit: 0,
      questionCount: 0,
      players: [],
      startTime: null,
      gameRecordId: null,
    };
  }

  // ==================== 游戏创建与加入 ====================

  /**
   * 创建游戏房间（主持人调用）
   * @param {Object} options
   * @param {string} options.nickname - 主持人昵称
   * @param {Object} options.puzzle - 题目信息
   * @param {string} options.puzzle.surface - 汤面
   * @param {string} options.puzzle.bottom - 汤底
   * @param {string} options.puzzle.type - 类型
   * @param {string} [options.puzzle.title] - 标题
   * @param {Array} [options.puzzle.keywords] - 关键词
   * @param {number} [options.questionLimit=0] - 提问上限
   * @returns {Promise<string>} 房间ID
   */
  async createGame(options) {
    const { nickname, puzzle, questionLimit = 0 } = options;

    // 参数校验
    if (!nickname || !nickname.trim()) {
      throw new Error('请输入昵称');
    }
    if (!puzzle || !puzzle.surface || !puzzle.surface.trim()) {
      throw new Error('请输入汤面（谜题描述）');
    }
    if (!puzzle.bottom || !puzzle.bottom.trim()) {
      throw new Error('请输入汤底（正确答案）');
    }

    this.resetState();

    // 设置游戏状态
    this.state.isHost = true;
    this.state.puzzle = {
      id: puzzle.id || null,
      title: puzzle.title || '自定义题目',
      surface: puzzle.surface.trim(),
      bottom: puzzle.bottom.trim(),
      type: puzzle.type || 'white',
      keywords: puzzle.keywords || [],
    };
    this.state.questionLimit = parseInt(questionLimit) || 0;

    // 创建P2P房间
    const roomId = await this.p2p.createRoom(nickname.trim());
    this.state.roomId = roomId;
    this.state.status = GameStatus.PLAYING;
    this.state.startTime = Date.now();

    // 初始化AI判断器
    if (this.aiJudge) {
      this.aiJudge.init({
        surface: this.state.puzzle.surface,
        bottom: this.state.puzzle.bottom,
        keywords: this.state.puzzle.keywords,
      });
    }

    // 保存游戏记录到数据库
    await this.saveGameRecord();

    this.emit('gameCreated', {
      roomId,
      puzzle: {
        surface: this.state.puzzle.surface,
        type: this.state.puzzle.type,
        title: this.state.puzzle.title,
      },
      questionLimit: this.state.questionLimit,
    });

    console.log(`[Game] 游戏已创建，房间号: ${roomId}`);
    return roomId;
  }

  /**
   * 加入游戏房间（玩家调用）
   * @param {string} roomId - 房间号
   * @param {string} nickname - 玩家昵称
   * @returns {Promise<void>}
   */
  async joinGame(roomId, nickname) {
    if (!roomId || !roomId.trim()) {
      throw new Error('请输入房间号');
    }
    if (!nickname || !nickname.trim()) {
      throw new Error('请输入昵称');
    }

    this.resetState();
    this.state.isHost = false;
    this.state.roomId = roomId.trim().toUpperCase();

    // 设置加入成功的回调
    return new Promise((resolve, reject) => {
      let resolved = false;

      // 监听加入成功
      const onJoinApproved = (data) => {
        if (resolved) return;
        resolved = true;
        this.state.status = GameStatus.PLAYING;
        this.emit('gameJoined', { roomId: data.roomId });
        resolve();
      };

      // 监听加入被拒绝
      const onJoinRejected = (data) => {
        if (resolved) return;
        resolved = true;
        this.resetState();
        reject(new Error(data.reason || '加入房间失败'));
      };

      // 监听错误
      const onError = (data) => {
        if (resolved) return;
        resolved = true;
        this.resetState();
        reject(new Error(data.message || '连接失败'));
      };

      this.p2p.on('joinApproved', onJoinApproved);
      this.p2p.on('joinRejected', onJoinRejected);
      this.p2p.on('error', onError);

      // 超时处理
      setTimeout(() => {
        if (!resolved) {
          resolved = true;
          this.resetState();
          reject(new Error('加入房间超时，请检查房间号是否正确'));
        }
      }, 12000);

      // 发起加入
      this.p2p.joinRoom(roomId.trim(), nickname.trim()).catch((err) => {
        if (!resolved) {
          resolved = true;
          this.resetState();
          reject(err);
        }
      });
    });
  }

  // ==================== 问答流程 ====================

  /**
   * 发送提问
   * @param {string} question - 问题内容
   * @returns {Promise<void>}
   */
  async sendQuestion(question) {
    if (!question || !question.trim()) {
      throw new Error('请输入问题');
    }

    if (this.state.status !== GameStatus.PLAYING) {
      throw new Error('游戏未在进行中');
    }

    // 检查提问次数上限
    if (this.state.questionLimit > 0 && this.state.questionCount >= this.state.questionLimit) {
      throw new Error(`已达到提问上限（${this.state.questionLimit}次）`);
    }

    const trimmedQuestion = question.trim();
    const qaItem = {
      id: this.generateQAId(),
      question: trimmedQuestion,
      answer: null,
      answerType: null,
      askerName: this.p2p.playerName,
      askerPeerId: this.p2p.peerId,
      timestamp: Date.now(),
    };

    // 通过P2P发送问题
    this.p2p.sendGameMessage({
      action: 'question',
      qa: qaItem,
    });

    // 如果是主持人，直接处理问题
    if (this.state.isHost) {
      await this.processQuestion(qaItem);
    }
  }

  /**
   * 处理收到的问题（仅主持人执行）
   * @param {Object} qaItem - 问答项
   */
  async processQuestion(qaItem) {
    if (!this.state.isHost) return;

    // 使用AI判断答案
    let answerType = AnswerType.IRRELEVANT;
    let answerText = '无关';

    if (this.aiJudge) {
      const result = this.aiJudge.judge(qaItem.question);
      answerType = result.type;
      answerText = result.text;
    }

    // 更新问答项
    qaItem.answer = answerText;
    qaItem.answerType = answerType;

    // 更新计数
    this.state.questionCount++;

    // 添加到历史记录
    this.state.qaHistory.push(qaItem);

    // 广播答案给所有玩家
    this.p2p.sendGameMessage({
      action: 'answer',
      qa: qaItem,
      questionCount: this.state.questionCount,
      questionLimit: this.state.questionLimit,
    });

    // 触发本地UI更新
    this.emit('newAnswer', {
      qa: qaItem,
      questionCount: this.state.questionCount,
      questionLimit: this.state.questionLimit,
    });

    // 检查是否达到提问上限
    if (this.state.questionLimit > 0 && this.state.questionCount >= this.state.questionLimit) {
      this.emit('questionLimitReached', {
        limit: this.state.questionLimit,
      });
    }

    // 定期保存游戏记录
    if (this.state.questionCount % 5 === 0) {
      await this.saveGameRecord();
    }
  }

  /**
   * 主持人手动回答问题（覆盖AI判断）
   * @param {string} qaId - 问答项ID
   * @param {string} answerType - 回答类型：yes/no/irrelevant
   */
  manualAnswer(qaId, answerType) {
    if (!this.state.isHost) return;

    const qaItem = this.state.qaHistory.find((qa) => qa.id === qaId);
    if (!qaItem) return;

    const answerTextMap = {
      [AnswerType.YES]: '是',
      [AnswerType.NO]: '不是',
      [AnswerType.IRRELEVANT]: '无关',
    };

    qaItem.answerType = answerType;
    qaItem.answer = answerTextMap[answerType] || '无关';
    qaItem.isManual = true;

    // 广播修正后的答案
    this.p2p.sendGameMessage({
      action: 'answer_correction',
      qa: qaItem,
    });

    this.emit('answerCorrected', { qa: qaItem });
  }

  // ==================== 游戏控制 ====================

  /**
   * 认输 - 查看汤底
   * @param {string} [playerName] - 认输的玩家名
   */
  giveUp(playerName) {
    if (this.state.status !== GameStatus.PLAYING) return;

    const name = playerName || this.p2p.playerName;

    if (this.state.isHost) {
      // 主持人认输 = 公布答案
      this.revealAnswer('host_reveal', name);
    } else {
      // 玩家请求认输
      this.p2p.sendGameMessage({
        action: 'give_up_request',
        playerName: name,
      });
    }
  }

  /**
   * 公布汤底答案（仅主持人）
   * @param {string} reason - 公布原因
   * @param {string} [triggerPlayer] - 触发的玩家名
   */
  revealAnswer(reason, triggerPlayer) {
    if (!this.state.isHost) return;

    this.state.status = GameStatus.SURRENDERED;

    // 广播汤底答案
    this.p2p.sendGameMessage({
      action: 'reveal_answer',
      answer: this.state.puzzle.bottom,
      reason: reason,
      triggerPlayer: triggerPlayer || '',
      puzzleTitle: this.state.puzzle.title,
    });

    // 触发本地事件
    this.emit('answerRevealed', {
      answer: this.state.puzzle.bottom,
      reason: reason,
      triggerPlayer: triggerPlayer || '',
    });

    // 保存游戏记录
    this.saveGameRecord();
  }

  /**
   * 标记游戏已被猜中（仅主持人）
   * @param {string} solverName - 猜中的玩家名
   */
  markSolved(solverName) {
    if (!this.state.isHost) return;

    this.state.status = GameStatus.SOLVED;

    this.p2p.sendGameMessage({
      action: 'game_solved',
      solverName: solverName,
      answer: this.state.puzzle.bottom,
      questionCount: this.state.questionCount,
    });

    this.emit('gameSolved', {
      solverName: solverName,
      answer: this.state.puzzle.bottom,
      questionCount: this.state.questionCount,
    });

    this.saveGameRecord();
  }

  /**
   * 结束游戏（仅主持人）
   */
  endGame() {
    if (!this.state.isHost) return;

    this.state.status = GameStatus.ENDED;

    this.p2p.sendGameMessage({
      action: 'game_ended',
      summary: {
        questionCount: this.state.questionCount,
        playerCount: this.state.players.length,
        duration: Date.now() - this.state.startTime,
      },
    });

    this.emit('gameEnded', {
      questionCount: this.state.questionCount,
      duration: Date.now() - this.state.startTime,
    });

    this.saveGameRecord();
  }

  /**
   * 离开游戏
   */
  leaveGame() {
    if (this.p2p) {
      this.p2p.leaveRoom();
    }
    this.resetState();
    this.emit('gameLeft', {});
  }

  // ==================== 消息处理 ====================

  /**
   * 处理P2P游戏消息
   * @param {Object} msg - 消息对象
   */
  handleGameMessage(msg) {
    if (!msg || !msg.action) return;

    switch (msg.action) {
      case 'question':
        this.handleReceivedQuestion(msg);
        break;

      case 'answer':
        this.handleReceivedAnswer(msg);
        break;

      case 'answer_correction':
        this.handleAnswerCorrection(msg);
        break;

      case 'reveal_answer':
        this.handleRevealAnswer(msg);
        break;

      case 'game_solved':
        this.handleGameSolved(msg);
        break;

      case 'game_ended':
        this.handleGameEnded(msg);
        break;

      case 'give_up_request':
        this.handleGiveUpRequest(msg);
        break;

      case 'game_sync':
        this.handleGameSync(msg);
        break;

      case 'puzzle_info':
        this.handlePuzzleInfo(msg);
        break;

      default:
        console.log('[Game] 未知游戏消息:', msg.action);
        break;
    }
  }

  /**
   * 处理收到的问题
   * @param {Object} msg
   */
  handleReceivedQuestion(msg) {
    if (this.state.isHost) {
      // 主持人处理问题并回答
      this.processQuestion(msg.qa);
    }
    // 非主持人只显示问题（等待答案）
    this.emit('newQuestion', { qa: msg.qa });
  }

  /**
   * 处理收到的答案
   * @param {Object} msg
   */
  handleReceivedAnswer(msg) {
    // 更新本地问答历史
    const existingIndex = this.state.qaHistory.findIndex((qa) => qa.id === msg.qa.id);
    if (existingIndex >= 0) {
      this.state.qaHistory[existingIndex] = msg.qa;
    } else {
      this.state.qaHistory.push(msg.qa);
    }

    // 更新计数
    this.state.questionCount = msg.questionCount || this.state.questionCount;
    this.state.questionLimit = msg.questionLimit || this.state.questionLimit;

    this.emit('newAnswer', {
      qa: msg.qa,
      questionCount: this.state.questionCount,
      questionLimit: this.state.questionLimit,
    });
  }

  /**
   * 处理答案修正
   * @param {Object} msg
   */
  handleAnswerCorrection(msg) {
    const index = this.state.qaHistory.findIndex((qa) => qa.id === msg.qa.id);
    if (index >= 0) {
      this.state.qaHistory[index] = msg.qa;
    }
    this.emit('answerCorrected', { qa: msg.qa });
  }

  /**
   * 处理汤底揭晓
   * @param {Object} msg
   */
  handleRevealAnswer(msg) {
    this.state.status = GameStatus.SURRENDERED;
    this.state.puzzle.bottom = msg.answer;

    this.emit('answerRevealed', {
      answer: msg.answer,
      reason: msg.reason,
      triggerPlayer: msg.triggerPlayer,
      puzzleTitle: msg.puzzleTitle,
    });
  }

  /**
   * 处理游戏被猜中
   * @param {Object} msg
   */
  handleGameSolved(msg) {
    this.state.status = GameStatus.SOLVED;
    this.state.puzzle.bottom = msg.answer;

    this.emit('gameSolved', {
      solverName: msg.solverName,
      answer: msg.answer,
      questionCount: msg.questionCount,
    });
  }

  /**
   * 处理游戏结束
   * @param {Object} msg
   */
  handleGameEnded(msg) {
    this.state.status = GameStatus.ENDED;

    this.emit('gameEnded', {
      questionCount: msg.summary.questionCount,
      playerCount: msg.summary.playerCount,
      duration: msg.summary.duration,
    });
  }

  /**
   * 处理认输请求（仅主持人）
   * @param {Object} msg
   */
  handleGiveUpRequest(msg) {
    if (!this.state.isHost) return;

    // 主持人收到认输请求，公布答案
    this.revealAnswer('player_surrender', msg.playerName);
  }

  /**
   * 处理游戏状态同步
   * @param {Object} msg
   */
  handleGameSync(msg) {
    if (msg.qaHistory) {
      this.state.qaHistory = msg.qaHistory;
    }
    if (msg.questionCount !== undefined) {
      this.state.questionCount = msg.questionCount;
    }
    if (msg.questionLimit !== undefined) {
      this.state.questionLimit = msg.questionLimit;
    }
    if (msg.status) {
      this.state.status = msg.status;
    }

    this.emit('gameSync', {
      qaHistory: this.state.qaHistory,
      questionCount: this.state.questionCount,
      questionLimit: this.state.questionLimit,
      status: this.state.status,
    });
  }

  /**
   * 处理题目信息（新玩家加入时接收）
   * @param {Object} msg
   */
  handlePuzzleInfo(msg) {
    this.state.puzzle.surface = msg.surface || '';
    this.state.puzzle.type = msg.type || 'white';
    this.state.puzzle.title = msg.title || '';
    this.state.questionLimit = msg.questionLimit || 0;
    this.state.questionCount = msg.questionCount || 0;
    this.state.status = msg.status || GameStatus.PLAYING;

    if (msg.qaHistory) {
      this.state.qaHistory = msg.qaHistory;
    }

    this.emit('puzzleInfoReceived', {
      surface: this.state.puzzle.surface,
      type: this.state.puzzle.type,
      title: this.state.puzzle.title,
      questionLimit: this.state.questionLimit,
      questionCount: this.state.questionCount,
      qaHistory: this.state.qaHistory,
    });
  }

  /**
   * 向新加入的玩家同步游戏状态（仅主持人）
   * @param {string} targetPeerId - 目标玩家ID
   */
  syncGameToPlayer(targetPeerId) {
    if (!this.state.isHost) return;

    this.p2p.sendGameMessage({
      action: 'puzzle_info',
      surface: this.state.puzzle.surface,
      type: this.state.puzzle.type,
      title: this.state.puzzle.title,
      questionLimit: this.state.questionLimit,
      questionCount: this.state.questionCount,
      status: this.state.status,
      qaHistory: this.state.qaHistory.map((qa) => ({
        id: qa.id,
        question: qa.question,
        answer: qa.answer,
        answerType: qa.answerType,
        askerName: qa.askerName,
        timestamp: qa.timestamp,
        isManual: qa.isManual || false,
      })),
    }, targetPeerId);
  }

  // ==================== 玩家管理 ====================

  /**
   * 处理玩家列表更新
   * @param {Array} players
   */
  handlePlayerListUpdated(players) {
    this.state.players = players;
    this.emit('playerListUpdated', players);

    // 如果是主持人，向新玩家同步游戏状态
    if (this.state.isHost && this.state.status === GameStatus.PLAYING) {
      const newPlayers = players.filter(
        (p) => !p.isHost && !p.isMe
      );
      newPlayers.forEach((player) => {
        // 延迟发送，确保连接已建立
        setTimeout(() => {
          this.syncGameToPlayer(player.peerId);
        }, 500);
      });
    }
  }

  /**
   * 处理玩家离开
   * @param {Object} data
   */
  handlePlayerLeft(data) {
    this.emit('playerLeft', {
      name: data.name,
      peerId: data.peerId,
    });
  }

  /**
   * 处理房间关闭
   */
  handleRoomClosed() {
    this.state.status = GameStatus.ENDED;
    this.emit('roomClosed', { message: '主持人关闭了房间' });
  }

  /**
   * 处理主持人断开
   */
  handleHostDisconnected() {
    this.emit('hostDisconnected', { message: '主持人已断开连接' });
  }

  // ==================== 数据持久化 ====================

  /**
   * 保存游戏记录到数据库
   * @returns {Promise<void>}
   */
  async saveGameRecord() {
    if (!this.database) return;

    try {
      const record = {
        puzzleId: this.state.puzzle.id,
        roomId: this.state.roomId,
        puzzleTitle: this.state.puzzle.title,
        puzzleSurface: this.state.puzzle.surface,
        puzzleType: this.state.puzzle.type,
        players: this.state.players.map((p) => ({
          name: p.name,
          isHost: p.isHost,
        })),
        qaHistory: this.state.qaHistory,
        questionCount: this.state.questionCount,
        questionLimit: this.state.questionLimit,
        status: this.state.status,
        startTime: this.state.startTime,
        playedAt: this.state.startTime || Date.now(),
      };

      if (this.state.gameRecordId) {
        record.id = this.state.gameRecordId;
      }

      const id = await this.database.saveGame(record);
      if (!this.state.gameRecordId) {
        this.state.gameRecordId = id;
      }

      console.log('[Game] 游戏记录已保存');
    } catch (e) {
      console.error('[Game] 保存游戏记录失败:', e);
    }
  }

  // ==================== 工具方法 ====================

  /**
   * 生成问答项唯一ID
   * @returns {string}
   */
  generateQAId() {
    return `qa_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  }

  /**
   * 获取游戏状态摘要
   * @returns {Object}
   */
  getGameSummary() {
    return {
      status: this.state.status,
      roomId: this.state.roomId,
      isHost: this.state.isHost,
      puzzleTitle: this.state.puzzle.title,
      puzzleType: this.state.puzzle.type,
      questionCount: this.state.questionCount,
      questionLimit: this.state.questionLimit,
      playerCount: this.state.players.length,
      qaCount: this.state.qaHistory.length,
      duration: this.state.startTime ? Date.now() - this.state.startTime : 0,
    };
  }

  /**
   * 获取格式化的游戏时长
   * @returns {string}
   */
  getFormattedDuration() {
    if (!this.state.startTime) return '00:00';
    const elapsed = Math.floor((Date.now() - this.state.startTime) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }

  /**
   * 检查游戏是否正在进行
   * @returns {boolean}
   */
  isPlaying() {
    return this.state.status === GameStatus.PLAYING;
  }

  /**
   * 检查是否可以提问
   * @returns {boolean}
   */
  canAskQuestion() {
    if (this.state.status !== GameStatus.PLAYING) return false;
    if (this.state.questionLimit > 0 && this.state.questionCount >= this.state.questionLimit) {
      return false;
    }
    return true;
  }

  /**
   * 获取提问次数显示文本
   * @returns {string}
   */
  getQuestionCountText() {
    if (this.state.questionLimit > 0) {
      return `${this.state.questionCount}/${this.state.questionLimit}`;
    }
    return `${this.state.questionCount}`;
  }

  /**
   * 获取汤类型的显示信息
   * @param {string} type - 类型标识
   * @returns {Object} { label, emoji, className }
   */
  static getTypeInfo(type) {
    const typeMap = {
      red: { label: '红汤', emoji: '❤️', className: 'type-red', desc: '恐怖悬疑' },
      white: { label: '白汤', emoji: '🤍', className: 'type-white', desc: '日常推理' },
      black: { label: '黑汤', emoji: '🖤', className: 'type-black', desc: '黑暗主题' },
    };
    return typeMap[type] || typeMap.white;
  }

  /**
   * 获取回答类型的显示信息
   * @param {string} answerType - 回答类型
   * @returns {Object} { label, className, emoji }
   */
  static getAnswerInfo(answerType) {
    const answerMap = {
      [AnswerType.YES]: { label: '是', className: 'answer-yes', emoji: '✅' },
      [AnswerType.NO]: { label: '不是', className: 'answer-no', emoji: '❌' },
      [AnswerType.IRRELEVANT]: { label: '无关', className: 'answer-irrelevant', emoji: '➖' },
    };
    return answerMap[answerType] || answerMap[AnswerType.IRRELEVANT];
  }
}

// 导出到全局
window.GameManager = GameManager;
window.GameStatus = GameStatus;
window.AnswerType = AnswerType;
