/**
 * 海龟汤游戏 - 应用主入口
 * 负责初始化所有模块、全局事件绑定、路由管理和模块间协调
 */

const App = {
  // 模块实例
  database: null,
  p2p: null,
  game: null,
  aiJudge: null,
  puzzleLib: null,

  // 应用状态
  initialized: false,
  version: '1.0.0',

  /**
   * 应用启动入口
   */
  async start() {
    console.log(`[App] 🐢 海龟汤游戏 v${this.version} 启动中...`);

    try {
      // 1. 初始化数据库
      this.database = db; // db.js 中导出的全局单例
      await this.database.init();
      console.log('[App] ✅ 数据库初始化完成');

      // 2. 自动清理过期游戏记录
      const cleaned = await this.database.cleanExpiredGames();
      if (cleaned > 0) {
        console.log(`[App] 🧹 已清理 ${cleaned} 条过期游戏记录`);
      }

      // 3. 初始化AI判断器
      this.aiJudge = new AIJudge();
      console.log('[App] ✅ AI判断器创建完成');

      // 4. 初始化P2P管理器
      this.p2p = new P2PManager();
      console.log('[App] ✅ P2P管理器创建完成');

      // 5. 初始化游戏管理器
      this.game = new GameManager();
      this.game.init({
        p2p: this.p2p,
        database: this.database,
        aiJudge: this.aiJudge,
      });
      console.log('[App] ✅ 游戏管理器初始化完成');

      // 6. 初始化题库管理器
      this.puzzleLib = new PuzzleLibrary();
      await this.puzzleLib.init({
        database: this.database,
      });
      console.log('[App] ✅ 题库管理器初始化完成');

      // 7. 初始化UI管理器
      UI.init({
        game: this.game,
        puzzleLib: this.puzzleLib,
        database: this.database,
      });
      console.log('[App] ✅ UI管理器初始化完成');

      // 8. 绑定P2P事件到UI
      this._bindP2PEvents();

      // 9. 绑定全局快捷操作
      this._bindGlobalActions();

      // 10. 恢复上次的昵称
      await this._restoreNickname();

      this.initialized = true;
      console.log('[App] 🎉 应用启动完成！');

    } catch (error) {
      console.error('[App] ❌ 应用启动失败:', error);
      UI.showToast('应用启动失败，请刷新页面重试', 'error', 5000);
    }
  },

  // ==================== 房间操作 ====================

  /**
   * 创建房间
   */
  async createRoom() {
    if (!this.initialized) {
      UI.showToast('应用正在初始化，请稍候', 'warning');
      return;
    }

    // 获取并校验表单数据
    const formData = UI.getCreateRoomData();
    if (!formData) return;

    UI.showLoading('正在创建房间...');

    try {
      let puzzle = formData.puzzle;

      // 如果是从题库选择的题目，异步获取完整数据
      if (puzzle.fromLibrary) {
        const fullPuzzle = await this.puzzleLib.getPuzzle(puzzle.id);
        if (!fullPuzzle) {
          UI.hideLoading();
          UI.showToast('选择的题目不存在，请重新选择', 'error');
          return;
        }
        puzzle = {
          id: fullPuzzle.id,
          title: fullPuzzle.title,
          surface: fullPuzzle.surface,
          bottom: fullPuzzle.bottom,
          type: fullPuzzle.type,
          keywords: fullPuzzle.keywords || [],
        };

        // 增加游玩次数
        await this.puzzleLib.incrementPlayCount(fullPuzzle.id);
      }

      // 保存昵称
      await this._saveNickname(formData.nickname);

      // 创建游戏
      const roomId = await this.game.createGame({
        nickname: formData.nickname,
        puzzle: puzzle,
        questionLimit: formData.questionLimit,
      });

      UI.hideLoading();

      // 切换到游戏页面
      UI.showPage('page-game');

      // 更新游戏界面信息
      UI.updateGameInfo({
        roomId: roomId,
        surface: puzzle.surface,
        type: puzzle.type,
        title: puzzle.title,
        questionLimit: formData.questionLimit,
      });

      UI.updatePlayerCount(1);

      UI.showToast(`房间已创建！房间号: ${roomId}`, 'success', 3000);

    } catch (error) {
      UI.hideLoading();
      console.error('[App] 创建房间失败:', error);
      UI.showToast('创建房间失败: ' + error.message, 'error');
    }
  },

  /**
   * 加入房间
   */
  async joinRoom() {
    if (!this.initialized) {
      UI.showToast('应用正在初始化，请稍候', 'warning');
      return;
    }

    // 获取并校验表单数据
    const formData = UI.getJoinRoomData();
    if (!formData) return;

    UI.showLoading('正在加入房间...');

    try {
      // 保存昵称
      await this._saveNickname(formData.nickname);

      // 加入游戏
      await this.game.joinGame(formData.roomId, formData.nickname);

      UI.hideLoading();

      // 切换到游戏页面
      UI.showPage('page-game');

      // 基本信息先显示房间号
      const roomIdEl = document.getElementById('display-room-id');
      if (roomIdEl) {
        roomIdEl.textContent = formData.roomId.toUpperCase();
      }

      UI.showToast('成功加入房间！', 'success');

    } catch (error) {
      UI.hideLoading();
      console.error('[App] 加入房间失败:', error);
      UI.showToast('加入房间失败: ' + error.message, 'error');
    }
  },

  /**
   * 离开房间
   */
  leaveRoom() {
    if (!this.game || !this.game.state.roomId) return;

    const isHost = this.game.state.isHost;
    const confirmMsg = isHost
      ? '你是主持人，离开将关闭房间，所有玩家将被踢出。确定离开吗？'
      : '确定要离开房间吗？';

    if (!confirm(confirmMsg)) return;

    this.game.leaveGame();
    UI.showToast('已离开房间', 'info');
  },

  // ==================== 游戏操作 ====================

  /**
   * 发送提问
   */
  async sendQuestion() {
    if (!this.game || !this.game.isPlaying()) {
      UI.showToast('游戏未在进行中', 'warning');
      return;
    }

    const input = document.getElementById('question-input');
    if (!input) return;

    const question = input.value.trim();
    if (!question) {
      UI.showToast('请输入问题', 'warning');
      input.focus();
      return;
    }

    // 检查是否可以提问
    if (!this.game.canAskQuestion()) {
      UI.showToast('已达到提问上限', 'warning');
      return;
    }

    try {
      // 清空输入框
      input.value = '';

      // 发送问题
      await this.game.sendQuestion(question);

    } catch (error) {
      console.error('[App] 发送问题失败:', error);
      UI.showToast('发送失败: ' + error.message, 'error');
      // 恢复输入框内容
      input.value = question;
    }
  },

  /**
   * 修正答案（主持人功能）
   * @param {string} qaId - 问答项ID
   * @param {string} answerType - 新的回答类型
   */
  correctAnswer(qaId, answerType) {
    if (!this.game || !this.game.state.isHost) {
      UI.showToast('只有主持人可以修正答案', 'warning');
      return;
    }

    this.game.manualAnswer(qaId, answerType);
    UI.showToast('答案已修正', 'success', 1500);
  },

  /**
   * 认输（查看汤底）
   */
  giveUp() {
    if (!this.game || !this.game.isPlaying()) return;

    const confirmMsg = this.game.state.isHost
      ? '确定要公布汤底吗？所有玩家都将看到答案。'
      : '确定要认输吗？认输后将公布汤底答案。';

    if (!confirm(confirmMsg)) return;

    UI.closeGameMenu();
    this.game.giveUp();
  },

  /**
   * 结束游戏（主持人功能）
   */
  endGame() {
    if (!this.game || !this.game.state.isHost) return;

    if (!confirm('确定要结束本局游戏吗？')) return;

    UI.closeGameMenu();
    this.game.endGame();
  },

  /**
   * 查看玩家列表
   */
  showPlayers() {
    if (!this.game) return;

    UI.closeGameMenu();

    const players = this.p2p ? this.p2p.getPlayerList() : [];
    UI.renderPlayerList(players);
    UI.showModal('modal-players');
  },

  /**
   * 复制房间号
   */
  async copyRoomId() {
    const roomId = this.game ? this.game.state.roomId : null;
    if (!roomId) {
      UI.showToast('暂无房间号', 'warning');
      return;
    }

    const success = await UI.copyToClipboard(roomId);
    if (success) {
      UI.showToast(`房间号 ${roomId} 已复制`, 'success', 2000);
    } else {
      UI.showToast('复制失败，请手动复制: ' + roomId, 'warning', 4000);
    }
  },

  // ==================== 题库操作（供HTML直接调用） ====================

  /**
   * 保存题目（添加/编辑页面调用）
   * 注意：PuzzleLibrary.savePuzzle 在 HTML 中被直接调用，
   * 这里提供一个 App 层的封装以便统一管理
   */

  // ==================== P2P事件绑定 ====================

  /**
   * 绑定P2P事件到UI提示
   * @private
   */
  _bindP2PEvents() {
    if (!this.p2p) return;

    // 连接状态变化
    this.p2p.on('connected', () => {
      console.log('[App] P2P已连接');
    });

    this.p2p.on('disconnected', () => {
      UI.showToast('连接已断开，正在尝试重连...', 'warning', 3000);
    });

    this.p2p.on('reconnecting', (data) => {
      UI.showToast(`正在重连 (${data.attempt}/${data.maxAttempts})...`, 'info', 2000);
    });

    this.p2p.on('reconnectFailed', () => {
      UI.showToast('重连失败，请检查网络后刷新页面', 'error', 8000);
    });

    // 错误处理
    this.p2p.on('error', (data) => {
      UI.showToast(data.message || '连接错误', 'error');
    });

    // 新玩家加入通知
    this.p2p.on('playerJoined', (data) => {
      UI.showToast(`${data.name} 加入了房间`, 'info', 2000);

      // 主持人向新玩家同步游戏状态
      if (this.game && this.game.state.isHost && this.game.isPlaying()) {
        setTimeout(() => {
          this.game.syncGameToPlayer(data.peerId);
        }, 800);
      }
    });

    // 清理事件
    this.p2p.on('cleanup', () => {
      console.log('[App] P2P已清理');
    });
  },

  // ==================== 全局操作绑定 ====================

  /**
   * 绑定全局快捷操作
   * @private
   */
  _bindGlobalActions() {
    // 监听浏览器后退按钮（微信环境中很重要）
    window.addEventListener('popstate', (e) => {
      e.preventDefault();

      // 如果在游戏页面，提示确认
      if (UI.currentPage === 'page-game' && this.game && this.game.state.roomId) {
        if (confirm('确定要离开游戏吗？')) {
          this.game.leaveGame();
        } else {
          // 阻止后退，重新推入历史
          history.pushState(null, '', '');
        }
        return;
      }

      // 其他页面正常返回
      UI.goBack();
    });

    // 推入初始历史状态（用于拦截后退）
    history.pushState(null, '', '');

    // 页面关闭前清理
    window.addEventListener('beforeunload', (e) => {
      if (this.game && this.game.state.roomId && this.game.isPlaying()) {
        e.preventDefault();
        e.returnValue = '游戏正在进行中，确定要离开吗？';
        return e.returnValue;
      }
    });

    // 页面卸载时清理P2P连接
    window.addEventListener('unload', () => {
      if (this.p2p) {
        this.p2p.cleanup();
      }
    });

    // 页面可见性变化（微信切后台/切前台）
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        // 页面恢复可见，检查连接状态
        if (this.p2p && this.game && this.game.state.roomId) {
          if (!this.p2p.isConnected) {
            UI.showToast('正在恢复连接...', 'info', 2000);
            this.p2p.attemptReconnect();
          }
        }
      }
    });
  },

  // ==================== 昵称管理 ====================

  /**
   * 保存昵称到本地
   * @param {string} nickname - 昵称
   * @private
   */
  async _saveNickname(nickname) {
    try {
      await this.database.setSetting('lastNickname', nickname);
    } catch (e) {
      console.warn('[App] 保存昵称失败:', e);
    }
  },

  /**
   * 恢复上次使用的昵称
   * @private
   */
  async _restoreNickname() {
    try {
      const nickname = await this.database.getSetting('lastNickname', '');
      if (nickname) {
        const hostInput = document.getElementById('host-nickname');
        const playerInput = document.getElementById('player-nickname');
        if (hostInput) hostInput.value = nickname;
        if (playerInput) playerInput.value = nickname;
      }
    } catch (e) {
      console.warn('[App] 恢复昵称失败:', e);
    }
  },

  // ==================== 工具方法 ====================

  /**
   * 获取应用状态信息（调试用）
   * @returns {Object}
   */
  getStatus() {
    return {
      version: this.version,
      initialized: this.initialized,
      p2p: this.p2p ? this.p2p.getStatus() : null,
      game: this.game ? this.game.getGameSummary() : null,
      aiJudge: this.aiJudge ? this.aiJudge.getStatus() : null,
      puzzleLib: this.puzzleLib ? this.puzzleLib.getStatistics() : null,
    };
  },
};

// 将App挂载到全局
window.App = App;

// ==================== 应用启动 ====================

// DOM加载完成后启动应用
document.addEventListener('DOMContentLoaded', () => {
  App.start();
});
