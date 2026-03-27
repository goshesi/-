/**
 * 海龟汤游戏 - UI交互控制模块
 * 负责页面切换、表单验证、Toast提示、游戏界面更新、
 * 玩家列表显示、问答记录渲染、实时状态更新等功能
 */

class UIManager {
  constructor() {
    // 当前显示的页面ID
    this.currentPage = 'page-home';
    // 页面历史栈（用于返回导航）
    this.pageHistory = [];
    // Toast定时器
    this.toastTimer = null;
    // Loading状态
    this.isLoading = false;
    // 游戏菜单是否展开
    this.menuOpen = false;
    // 题库当前筛选类型
    this.libraryFilterType = 'all';
    // 创建房间页的题库筛选类型
    this.createFilterType = 'all';
    // 选中的题库题目ID
    this.selectedPuzzleId = null;
    // 滚动锁定（防止问答列表自动滚动被用户手动滚动打断）
    this.autoScrollEnabled = true;
    // 游戏管理器引用（外部注入）
    this.game = null;
    // 题库管理器引用（外部注入）
    this.puzzleLib = null;
    // 数据库引用（外部注入）
    this.database = null;
  }

  /**
   * 初始化UI管理器
   * @param {Object} options
   * @param {GameManager} options.game - 游戏管理器实例
   * @param {PuzzleLibrary} options.puzzleLib - 题库管理器实例
   * @param {DatabaseManager} options.database - 数据库实例
   */
  init({ game, puzzleLib, database }) {
    this.game = game;
    this.puzzleLib = puzzleLib;
    this.database = database;

    // 绑定全局UI事件
    this._bindGlobalEvents();
    // 绑定游戏事件到UI更新
    this._bindGameEvents();
    // 绑定题库事件
    this._bindPuzzleLibEvents();

    console.log('[UI] UI管理器初始化完成');
  }

  // ==================== 页面导航 ====================

  /**
   * 显示指定页面
   * @param {string} pageId - 页面元素ID
   */
  showPage(pageId) {
    const targetPage = document.getElementById(pageId);
    if (!targetPage) {
      console.warn('[UI] 页面不存在:', pageId);
      return;
    }

    // 隐藏当前页面
    const currentPageEl = document.getElementById(this.currentPage);
    if (currentPageEl) {
      currentPageEl.classList.remove('active');
    }

    // 记录历史
    if (this.currentPage !== pageId) {
      this.pageHistory.push(this.currentPage);
    }

    // 显示目标页面
    targetPage.classList.add('active');
    this.currentPage = pageId;

    // 关闭游戏菜单
    this.closeGameMenu();

    // 页面切换后的特殊处理
    this._onPageShown(pageId);

    // 滚动到顶部
    targetPage.scrollTop = 0;
  }

  /**
   * 返回上一页
   */
  goBack() {
    if (this.pageHistory.length > 0) {
      const prevPage = this.pageHistory.pop();
      const currentPageEl = document.getElementById(this.currentPage);
      if (currentPageEl) {
        currentPageEl.classList.remove('active');
      }

      const prevPageEl = document.getElementById(prevPage);
      if (prevPageEl) {
        prevPageEl.classList.add('active');
      }

      this.currentPage = prevPage;
      this._onPageShown(prevPage);
    }
  }

  /**
   * 页面显示后的回调处理
   * @param {string} pageId - 页面ID
   * @private
   */
  _onPageShown(pageId) {
    switch (pageId) {
      case 'page-library':
        this.renderLibraryList();
        break;
      case 'page-create-room':
        this._initCreateRoomPage();
        break;
      case 'page-add-puzzle':
        // 进入添加页面时始终清空表单，编辑模式由 editPuzzle 方法负责填充
        this._clearPuzzleForm();
        break;
      case 'page-game':
        this._focusQuestionInput();
        break;
    }
  }

  // ==================== Toast提示 ====================

  /**
   * 显示Toast提示
   * @param {string} message - 提示消息
   * @param {string} [type='info'] - 类型：info/success/error/warning
   * @param {number} [duration=2500] - 显示时长（毫秒）
   */
  showToast(message, type = 'info', duration = 2500) {
    const toast = document.getElementById('toast');
    if (!toast) return;

    // 清除之前的定时器
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }

    // 设置内容和样式
    const iconMap = {
      info: 'ℹ️',
      success: '✅',
      error: '❌',
      warning: '⚠️',
    };

    toast.innerHTML = `<span class="toast-icon">${iconMap[type] || ''}</span> ${message}`;
    toast.className = `toast toast-${type}`;

    // 显示
    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    // 自动隐藏
    this.toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => {
        toast.classList.add('hidden');
      }, 300);
    }, duration);
  }

  // ==================== Loading ====================

  /**
   * 显示Loading
   * @param {string} [text='加载中...'] - 加载提示文字
   */
  showLoading(text = '加载中...') {
    const loading = document.getElementById('loading');
    if (!loading) return;

    const loadingText = loading.querySelector('.loading-text');
    if (loadingText) {
      loadingText.textContent = text;
    }

    loading.classList.remove('hidden');
    this.isLoading = true;
  }

  /**
   * 隐藏Loading
   */
  hideLoading() {
    const loading = document.getElementById('loading');
    if (loading) {
      loading.classList.add('hidden');
    }
    this.isLoading = false;
  }

  // ==================== 模态框 ====================

  /**
   * 显示模态框
   * @param {string} modalId - 模态框元素ID
   */
  showModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.remove('hidden');
      // 防止背景滚动
      document.body.style.overflow = 'hidden';
    }
  }

  /**
   * 关闭模态框
   * @param {string} modalId - 模态框元素ID
   */
  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
  }

  // ==================== 游戏菜单 ====================

  /**
   * 切换游戏菜单显示/隐藏
   */
  toggleGameMenu() {
    const menu = document.getElementById('game-menu');
    if (!menu) return;

    this.menuOpen = !this.menuOpen;
    if (this.menuOpen) {
      menu.classList.remove('hidden');
    } else {
      menu.classList.add('hidden');
    }
  }

  /**
   * 关闭游戏菜单
   */
  closeGameMenu() {
    const menu = document.getElementById('game-menu');
    if (menu) {
      menu.classList.add('hidden');
    }
    this.menuOpen = false;
  }

  // ==================== 游戏界面更新 ====================

  /**
   * 更新游戏房间信息显示
   * @param {Object} info
   * @param {string} info.roomId - 房间号
   * @param {string} info.surface - 汤面
   * @param {string} info.type - 题目类型
   * @param {number} info.questionLimit - 提问上限
   */
  updateGameInfo(info) {
    // 房间号
    const roomIdEl = document.getElementById('display-room-id');
    if (roomIdEl) {
      roomIdEl.textContent = info.roomId || '--';
    }

    // 题目标题
    const titleEl = document.getElementById('puzzle-title-display');
    if (titleEl) {
      if (info.title) {
        titleEl.textContent = info.title;
        titleEl.classList.remove('hidden');
      } else {
        titleEl.textContent = '';
        titleEl.classList.add('hidden');
      }
    }

    // 汤面
    const surfaceEl = document.getElementById('puzzle-surface-display');
    if (surfaceEl) {
      surfaceEl.textContent = info.surface || '等待主持人开始游戏...';
    }

    // 题目类型标签
    const typeBadge = document.getElementById('puzzle-type-badge');
    if (typeBadge && info.type) {
      const typeInfo = GameManager.getTypeInfo(info.type);
      typeBadge.textContent = `${typeInfo.emoji} ${typeInfo.label}`;
      typeBadge.className = `type-badge ${typeInfo.className}`;
    }

    // 提问次数上限
    this.updateQuestionCount(0, info.questionLimit || 0);

    // 主持人专属按钮
    const endGameBtn = document.getElementById('btn-end-game');
    if (endGameBtn && this.game) {
      if (this.game.state.isHost) {
        endGameBtn.classList.remove('hidden');
      } else {
        endGameBtn.classList.add('hidden');
      }
    }
  }

  /**
   * 更新玩家数量显示
   * @param {number} count - 当前玩家数
   */
  updatePlayerCount(count) {
    const el = document.getElementById('player-count');
    if (el) {
      el.textContent = count;
    }
  }

  /**
   * 更新提问次数显示
   * @param {number} current - 当前提问数
   * @param {number} limit - 提问上限（0=无限制）
   */
  updateQuestionCount(current, limit) {
    const area = document.getElementById('question-count-area');
    if (!area) return;

    if (limit > 0) {
      area.textContent = `❓ ${current}/${limit}`;
      area.classList.remove('hidden');
    } else if (current > 0) {
      area.textContent = `❓ ${current}`;
      area.classList.remove('hidden');
    } else {
      area.textContent = '';
    }
  }

  /**
   * 渲染玩家列表（模态框中）
   * @param {Array} players - 玩家列表
   */
  renderPlayerList(players) {
    const listEl = document.getElementById('player-list');
    if (!listEl) return;

    if (!players || players.length === 0) {
      listEl.innerHTML = '<p class="empty-tip">暂无玩家</p>';
      return;
    }

    listEl.innerHTML = players.map((player) => {
      const hostBadge = player.isHost ? '<span class="badge badge-host">👑 主持人</span>' : '';
      const meBadge = player.isMe ? '<span class="badge badge-me">我</span>' : '';
      return `
        <div class="player-item ${player.isMe ? 'is-me' : ''}">
          <div class="player-avatar">${player.name.charAt(0)}</div>
          <div class="player-info">
            <span class="player-name">${this._escapeHtml(player.name)}</span>
            ${hostBadge}${meBadge}
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== 问答记录渲染 ====================

  /**
   * 添加一条问答记录到列表
   * @param {Object} qa - 问答项
   * @param {string} qa.question - 问题
   * @param {string} qa.answer - 回答
   * @param {string} qa.answerType - 回答类型
   * @param {string} qa.askerName - 提问者昵称
   * @param {boolean} [qa.isManual] - 是否为手动回答
   */
  addQAItem(qa) {
    const listEl = document.getElementById('qa-list');
    if (!listEl) return;

    // 移除空提示
    const emptyTip = listEl.querySelector('.qa-empty');
    if (emptyTip) {
      emptyTip.remove();
    }

    // 创建问答项元素
    const qaEl = document.createElement('div');
    qaEl.className = 'qa-item';
    qaEl.id = `qa-${qa.id}`;

    const answerInfo = GameManager.getAnswerInfo(qa.answerType);
    const manualTag = qa.isManual ? '<span class="manual-tag">手动</span>' : '';
    const isHost = this.game && this.game.state.isHost;

    qaEl.innerHTML = `
      <div class="qa-question">
        <span class="qa-asker">${this._escapeHtml(qa.askerName)}</span>
        <span class="qa-text">${this._escapeHtml(qa.question)}</span>
      </div>
      <div class="qa-answer ${answerInfo.className}">
        <span class="qa-answer-icon">${answerInfo.emoji}</span>
        <span class="qa-answer-text">${answerInfo.label}</span>
        ${manualTag}
        ${isHost ? this._renderHostControls(qa.id, qa.answerType) : ''}
      </div>
    `;

    listEl.appendChild(qaEl);

    // 自动滚动到底部
    if (this.autoScrollEnabled) {
      this._scrollToBottom(listEl);
    }
  }

  /**
   * 渲染主持人控制按钮（修正答案）
   * @param {string} qaId - 问答项ID
   * @param {string} currentType - 当前回答类型
   * @returns {string} HTML字符串
   * @private
   */
  _renderHostControls(qaId, currentType) {
    return `
      <div class="host-controls">
        <button class="btn-correct ${currentType === 'yes' ? 'active' : ''}" 
                onclick="App.correctAnswer('${qaId}', 'yes')" title="修正为：是">✅</button>
        <button class="btn-correct ${currentType === 'no' ? 'active' : ''}" 
                onclick="App.correctAnswer('${qaId}', 'no')" title="修正为：不是">❌</button>
        <button class="btn-correct ${currentType === 'irrelevant' ? 'active' : ''}" 
                onclick="App.correctAnswer('${qaId}', 'irrelevant')" title="修正为：无关">➖</button>
      </div>
    `;
  }

  /**
   * 更新已有的问答项（答案修正时）
   * @param {Object} qa - 更新后的问答项
   */
  updateQAItem(qa) {
    const qaEl = document.getElementById(`qa-${qa.id}`);
    if (!qaEl) return;

    const answerInfo = GameManager.getAnswerInfo(qa.answerType);
    const manualTag = qa.isManual ? '<span class="manual-tag">手动</span>' : '';
    const isHost = this.game && this.game.state.isHost;

    const answerEl = qaEl.querySelector('.qa-answer');
    if (answerEl) {
      answerEl.className = `qa-answer ${answerInfo.className}`;
      answerEl.innerHTML = `
        <span class="qa-answer-icon">${answerInfo.emoji}</span>
        <span class="qa-answer-text">${answerInfo.label}</span>
        ${manualTag}
        ${isHost ? this._renderHostControls(qa.id, qa.answerType) : ''}
      `;
    }
  }

  /**
   * 批量渲染问答历史（同步时使用）
   * @param {Array} qaHistory - 问答历史列表
   */
  renderQAHistory(qaHistory) {
    const listEl = document.getElementById('qa-list');
    if (!listEl) return;

    // 清空列表
    listEl.innerHTML = '';

    if (!qaHistory || qaHistory.length === 0) {
      listEl.innerHTML = `
        <div class="qa-empty">
          <p>🤔 开始提问吧！</p>
          <p class="tip">向系统提出是非题，推理出汤底的完整故事</p>
        </div>
      `;
      return;
    }

    // 逐条渲染
    qaHistory.forEach((qa) => {
      this.addQAItem(qa);
    });
  }

  /**
   * 显示仅问题（等待回答时）
   * @param {Object} qa - 问答项（只有问题，没有答案）
   */
  addPendingQuestion(qa) {
    const listEl = document.getElementById('qa-list');
    if (!listEl) return;

    // 移除空提示
    const emptyTip = listEl.querySelector('.qa-empty');
    if (emptyTip) {
      emptyTip.remove();
    }

    const qaEl = document.createElement('div');
    qaEl.className = 'qa-item qa-pending';
    qaEl.id = `qa-${qa.id}`;

    qaEl.innerHTML = `
      <div class="qa-question">
        <span class="qa-asker">${this._escapeHtml(qa.askerName)}</span>
        <span class="qa-text">${this._escapeHtml(qa.question)}</span>
      </div>
      <div class="qa-answer qa-waiting">
        <span class="qa-answer-icon">⏳</span>
        <span class="qa-answer-text">等待回答...</span>
      </div>
    `;

    listEl.appendChild(qaEl);

    if (this.autoScrollEnabled) {
      this._scrollToBottom(listEl);
    }
  }

  // ==================== 汤底揭晓 ====================

  /**
   * 显示汤底答案
   * @param {Object} data
   * @param {string} data.answer - 汤底答案
   * @param {string} data.reason - 揭晓原因
   * @param {string} [data.triggerPlayer] - 触发的玩家名
   */
  showAnswer(data) {
    const revealEl = document.getElementById('answer-reveal');
    const answerDisplay = document.getElementById('puzzle-answer-display');

    if (!revealEl || !answerDisplay) return;

    // 设置答案内容
    answerDisplay.textContent = data.answer;

    // 显示揭晓区域
    revealEl.classList.remove('hidden');

    // 禁用提问输入
    this._disableQuestionInput();

    // 显示提示
    let message = '🎯 汤底已揭晓！';
    if (data.reason === 'player_surrender') {
      message = `🏳️ ${data.triggerPlayer || '玩家'} 选择了认输，汤底已揭晓！`;
    } else if (data.reason === 'host_reveal') {
      message = '👑 主持人公布了汤底！';
    }

    this.showToast(message, 'info', 4000);

    // 滚动到答案区域
    setTimeout(() => {
      revealEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 300);
  }

  /**
   * 显示游戏被猜中
   * @param {Object} data
   * @param {string} data.solverName - 猜中的玩家名
   * @param {string} data.answer - 汤底答案
   * @param {number} data.questionCount - 总提问次数
   */
  showGameSolved(data) {
    // 显示答案
    this.showAnswer({ answer: data.answer, reason: 'solved' });

    // 显示祝贺提示
    this.showToast(
      `🎉 ${data.solverName} 猜中了汤底！共提问 ${data.questionCount} 次`,
      'success',
      5000
    );
  }

  /**
   * 显示游戏结束
   * @param {Object} data
   * @param {number} data.questionCount - 总提问次数
   * @param {number} data.duration - 游戏时长（毫秒）
   */
  showGameEnded(data) {
    const durationText = this._formatDuration(data.duration);
    this.showToast(
      `🔚 游戏结束！共提问 ${data.questionCount} 次，用时 ${durationText}`,
      'info',
      5000
    );

    this._disableQuestionInput();
  }

  // ==================== 题库管理界面 ====================

  /**
   * 渲染题库列表
   * @param {string} [filterType='all'] - 筛选类型
   */
  async renderLibraryList(filterType) {
    const type = filterType || this.libraryFilterType;
    this.libraryFilterType = type;

    const listEl = document.getElementById('library-list');
    if (!listEl || !this.puzzleLib) return;

    // 更新筛选按钮状态
    this._updateFilterButtons('page-library', type);

    // 获取题目列表
    let puzzles;
    try {
      puzzles = await this.puzzleLib.getPuzzlesByType(type);
    } catch (e) {
      console.error('[UI] 获取题目列表失败:', e);
      listEl.innerHTML = '<p class="empty-tip">加载失败，请重试</p>';
      return;
    }

    if (!puzzles || puzzles.length === 0) {
      listEl.innerHTML = '<p class="empty-tip">暂无题目，点击上方按钮添加</p>';
      return;
    }

    listEl.innerHTML = puzzles.map((puzzle) => {
      const typeInfo = GameManager.getTypeInfo(puzzle.type);
      const playCount = puzzle.playCount || 0;
      const sourceTag = puzzle.source === 'online' ? '🌐' : (puzzle.source === 'builtin' ? '📦' : '✏️');

      const originText = puzzle.origin ? `<span class="library-item-origin">📌 ${this._escapeHtml(puzzle.origin)}</span>` : '';
      return `
        <div class="library-item" data-id="${puzzle.id}">
          <div class="library-item-header">
            <span class="library-item-type ${typeInfo.className}">${typeInfo.emoji} ${typeInfo.label}</span>
            <span class="library-item-source">${sourceTag}</span>
          </div>
          <h3 class="library-item-title">${this._escapeHtml(puzzle.title)}</h3>
          <p class="library-item-surface">${this._escapeHtml(this._truncate(puzzle.surface, 60))}</p>
          <div class="library-item-footer">
            <span class="play-count">🎮 已玩 ${playCount} 次</span>${originText}
            <div class="library-item-actions">
              <button class="btn btn-xs btn-outline" onclick="UI.editPuzzle(${puzzle.id})">✏️ 编辑</button>
              <button class="btn btn-xs btn-danger" onclick="UI.deletePuzzle(${puzzle.id}, '${this._escapeHtml(puzzle.title)}')">🗑️ 删除</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  /**
   * 编辑题目 - 跳转到编辑页面并填充数据
   * @param {number} puzzleId - 题目ID
   */
  /**
   * 编辑题目 - 跳转到编辑页面并填充数据
   * @param {number} puzzleId - 题目ID
   */
  async editPuzzle(puzzleId) {
    if (!this.puzzleLib) return;

    try {
      const puzzle = await this.puzzleLib.getPuzzle(puzzleId);
      if (!puzzle) {
        this.showToast('题目不存在', 'error');
        return;
      }

      // 先跳转到编辑页面（会触发表单清空），再填充数据
      this.showPage('page-add-puzzle');

      // 填充表单
      document.getElementById('edit-puzzle-id').value = puzzle.id;
      document.getElementById('add-puzzle-name').value = puzzle.title || '';
      document.getElementById('add-puzzle-type').value = puzzle.type || 'white';
      document.getElementById('add-puzzle-surface').value = puzzle.surface || '';
      document.getElementById('add-puzzle-answer').value = puzzle.bottom || '';
      document.getElementById('add-puzzle-keywords').value = (puzzle.keywords || []).join(',');
      const sourceEl = document.getElementById('add-puzzle-source');
      if (sourceEl) sourceEl.value = puzzle.origin || '';

      // 更新页面标题
      document.getElementById('add-puzzle-title').textContent = '编辑题目';
    } catch (e) {
      console.error('[UI] 加载题目失败:', e);
      this.showToast('加载题目失败', 'error');
    }
  }

  /**
   * 删除题目（带确认）
   * @param {number} puzzleId - 题目ID
   * @param {string} title - 题目标题
   */
  async deletePuzzle(puzzleId, title) {
    if (!confirm(`确定要删除题目"${title}"吗？此操作不可恢复。`)) {
      return;
    }

    try {
      await this.puzzleLib.deletePuzzle(puzzleId);
      this.showToast('题目已删除', 'success');
      this.renderLibraryList();
    } catch (e) {
      console.error('[UI] 删除题目失败:', e);
      this.showToast('删除失败: ' + e.message, 'error');
    }
  }

  /**
   * 清空题目编辑表单
   * @private
   */
  _clearPuzzleForm() {
    document.getElementById('edit-puzzle-id').value = '';
    document.getElementById('add-puzzle-name').value = '';
    document.getElementById('add-puzzle-type').value = 'white';
    document.getElementById('add-puzzle-surface').value = '';
    document.getElementById('add-puzzle-answer').value = '';
    document.getElementById('add-puzzle-keywords').value = '';
    const sourceEl = document.getElementById('add-puzzle-source');
    if (sourceEl) sourceEl.value = '';
    document.getElementById('add-puzzle-title').textContent = '添加题目';
  }

  // ==================== 创建房间页面 ====================

  /**
   * 初始化创建房间页面
   * @private
   */
  _initCreateRoomPage() {
    // 绑定题目来源切换
    const radioItems = document.querySelectorAll('#page-create-room .radio-item');
    radioItems.forEach((item) => {
      item.addEventListener('click', () => {
        radioItems.forEach((r) => r.classList.remove('active'));
        item.classList.add('active');

        const value = item.dataset.value;
        const customArea = document.getElementById('custom-puzzle-area');
        const libraryArea = document.getElementById('library-puzzle-area');

        if (value === 'custom') {
          customArea.classList.remove('hidden');
          libraryArea.classList.add('hidden');
        } else {
          customArea.classList.add('hidden');
          libraryArea.classList.remove('hidden');
          this._loadLibraryPuzzlesForCreate();
        }
      });
    });
  }

  /**
   * 加载题库列表到创建房间页面
   * @private
   */
  async _loadLibraryPuzzlesForCreate() {
    const listEl = document.getElementById('library-puzzle-list');
    if (!listEl || !this.puzzleLib) return;

    try {
      const puzzles = await this.puzzleLib.getPuzzlesByType(this.createFilterType);

      if (!puzzles || puzzles.length === 0) {
        listEl.innerHTML = '<p class="empty-tip">题库为空，请先添加题目</p>';
        return;
      }

      listEl.innerHTML = puzzles.map((puzzle) => {
        const typeInfo = GameManager.getTypeInfo(puzzle.type);
        const isSelected = this.selectedPuzzleId === puzzle.id;

        return `
          <div class="puzzle-select-item ${isSelected ? 'selected' : ''}" 
               data-id="${puzzle.id}" onclick="UI.selectPuzzle(${puzzle.id})">
            <div class="puzzle-select-type ${typeInfo.className}">${typeInfo.emoji}</div>
            <div class="puzzle-select-info">
              <div class="puzzle-select-title">${this._escapeHtml(puzzle.title)}</div>
              <div class="puzzle-select-preview">${this._escapeHtml(this._truncate(puzzle.surface, 40))}</div>
            </div>
            <div class="puzzle-select-check">${isSelected ? '✓' : ''}</div>
          </div>
        `;
      }).join('');

      // 绑定创建页面的筛选按钮
      const filterBtns = document.querySelectorAll('#library-puzzle-area .filter-btn');
      filterBtns.forEach((btn) => {
        btn.onclick = () => {
          filterBtns.forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.createFilterType = btn.dataset.type;
          this._loadLibraryPuzzlesForCreate();
        };
      });
    } catch (e) {
      console.error('[UI] 加载题库失败:', e);
      listEl.innerHTML = '<p class="empty-tip">加载失败，请重试</p>';
    }
  }

  /**
   * 选择题库中的题目（创建房间时）
   * @param {number} puzzleId - 题目ID
   */
  selectPuzzle(puzzleId) {
    this.selectedPuzzleId = (this.selectedPuzzleId === puzzleId) ? null : puzzleId;
    this._loadLibraryPuzzlesForCreate();
  }

  /**
   * 获取创建房间的表单数据
   * @returns {Object|null} 表单数据，校验失败返回null
   */
  getCreateRoomData() {
    const nickname = document.getElementById('host-nickname').value.trim();
    if (!nickname) {
      this.showToast('请输入昵称', 'warning');
      document.getElementById('host-nickname').focus();
      return null;
    }

    const source = document.querySelector('input[name="puzzle-source"]:checked').value;
    let puzzle = null;

    if (source === 'custom') {
      const surface = document.getElementById('puzzle-surface').value.trim();
      const bottom = document.getElementById('puzzle-answer').value.trim();
      const type = document.getElementById('puzzle-type').value;

      if (!surface) {
        this.showToast('请输入汤面（谜题描述）', 'warning');
        document.getElementById('puzzle-surface').focus();
        return null;
      }
      if (!bottom) {
        this.showToast('请输入汤底（正确答案）', 'warning');
        document.getElementById('puzzle-answer').focus();
        return null;
      }

      puzzle = {
        surface,
        bottom,
        type,
        title: '自定义题目',
        keywords: [],
      };
    } else {
      // 从题库选择
      if (!this.selectedPuzzleId) {
        this.showToast('请从题库中选择一道题目', 'warning');
        return null;
      }

      // 题目数据将在App层异步获取
      puzzle = { fromLibrary: true, id: this.selectedPuzzleId };
    }

    const questionLimit = document.getElementById('question-limit').value;

    return {
      nickname,
      puzzle,
      questionLimit: questionLimit ? parseInt(questionLimit) : 0,
    };
  }

  /**
   * 获取加入房间的表单数据
   * @returns {Object|null} 表单数据，校验失败返回null
   */
  getJoinRoomData() {
    const nickname = document.getElementById('player-nickname').value.trim();
    if (!nickname) {
      this.showToast('请输入昵称', 'warning');
      document.getElementById('player-nickname').focus();
      return null;
    }

    const roomId = document.getElementById('room-id-input').value.trim();
    if (!roomId) {
      this.showToast('请输入房间号', 'warning');
      document.getElementById('room-id-input').focus();
      return null;
    }

    return { nickname, roomId };
  }

  // ==================== 事件绑定 ====================

  /**
   * 绑定全局UI事件
   * @private
   */
  _bindGlobalEvents() {
    // 问答列表滚动检测（判断是否在底部，控制自动滚动）
    const qaList = document.getElementById('qa-list');
    if (qaList) {
      qaList.addEventListener('scroll', () => {
        const { scrollTop, scrollHeight, clientHeight } = qaList;
        // 如果用户滚动到距底部50px以内，启用自动滚动
        this.autoScrollEnabled = (scrollHeight - scrollTop - clientHeight) < 50;
      });
    }

    // 提问输入框回车发送
    const questionInput = document.getElementById('question-input');
    if (questionInput) {
      questionInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          if (typeof App !== 'undefined' && App.sendQuestion) {
            App.sendQuestion();
          }
        }
      });
    }

    // 点击页面其他区域关闭游戏菜单
    document.addEventListener('click', (e) => {
      if (this.menuOpen) {
        const menu = document.getElementById('game-menu');
        const menuBtn = document.querySelector('.btn-menu');
        if (menu && !menu.contains(e.target) && !menuBtn.contains(e.target)) {
          this.closeGameMenu();
        }
      }
    });

    // 监听网络状态变化
    window.addEventListener('online', () => {
      this.showToast('网络已恢复', 'success');
    });

    window.addEventListener('offline', () => {
      this.showToast('网络已断开，请检查连接', 'error', 5000);
    });

    // 阻止微信浏览器下拉刷新
    document.addEventListener('touchmove', (e) => {
      if (e.target.closest('.qa-list') || e.target.closest('.page-body') || e.target.closest('.library-list')) {
        // 允许这些区域滚动
        return;
      }
      // 其他区域阻止默认行为
      if (document.body.scrollTop === 0) {
        e.preventDefault();
      }
    }, { passive: false });
  }

  /**
   * 绑定游戏事件到UI更新
   * @private
   */
  _bindGameEvents() {
    if (!this.game) return;

    // 新问题（等待回答）
    this.game.on('newQuestion', (data) => {
      // 如果已有该问答项（可能是自己发的），不重复添加
      const existing = document.getElementById(`qa-${data.qa.id}`);
      if (!existing) {
        this.addPendingQuestion(data.qa);
      }
    });

    // 新回答
    this.game.on('newAnswer', (data) => {
      const existing = document.getElementById(`qa-${data.qa.id}`);
      if (existing) {
        // 更新已有的待回答项
        this.updateQAItem(data.qa);
        existing.classList.remove('qa-pending');
      } else {
        this.addQAItem(data.qa);
      }
      this.updateQuestionCount(data.questionCount, data.questionLimit);
    });

    // 答案修正
    this.game.on('answerCorrected', (data) => {
      this.updateQAItem(data.qa);
    });

    // 汤底揭晓
    this.game.on('answerRevealed', (data) => {
      this.showAnswer(data);
    });

    // 游戏被猜中
    this.game.on('gameSolved', (data) => {
      this.showGameSolved(data);
    });

    // 游戏结束
    this.game.on('gameEnded', (data) => {
      this.showGameEnded(data);
    });

    // 玩家列表更新
    this.game.on('playerListUpdated', (players) => {
      this.updatePlayerCount(players.length);
      this.renderPlayerList(players);
    });

    // 玩家离开
    this.game.on('playerLeft', (data) => {
      this.showToast(`${data.name} 离开了房间`, 'info');
    });

    // 房间关闭
    this.game.on('roomClosed', (data) => {
      this.showToast(data.message || '房间已关闭', 'warning', 4000);
      setTimeout(() => {
        this.showPage('page-home');
        this._resetGameUI();
      }, 2000);
    });

    // 主持人断开
    this.game.on('hostDisconnected', () => {
      this.showToast('主持人已断开连接', 'warning', 5000);
    });

    // 提问上限达到
    this.game.on('questionLimitReached', (data) => {
      this.showToast(`已达到提问上限（${data.limit}次）`, 'warning', 4000);
      this._disableQuestionInput();
    });

    // 题目信息接收（新玩家加入时）
    this.game.on('puzzleInfoReceived', (data) => {
      this.updateGameInfo({
        roomId: this.game.state.roomId,
        surface: data.surface,
        type: data.type,
        title: data.title,
        questionLimit: data.questionLimit,
      });
      this.updateQuestionCount(data.questionCount, data.questionLimit);

      // 渲染历史问答
      if (data.qaHistory && data.qaHistory.length > 0) {
        this.renderQAHistory(data.qaHistory);
      }
    });

    // 游戏状态同步
    this.game.on('gameSync', (data) => {
      if (data.qaHistory) {
        this.renderQAHistory(data.qaHistory);
      }
      this.updateQuestionCount(data.questionCount, data.questionLimit);
    });

    // 游戏离开
    this.game.on('gameLeft', () => {
      this.showPage('page-home');
      this._resetGameUI();
    });
  }

  /**
   * 绑定题库事件
   * @private
   */
  _bindPuzzleLibEvents() {
    if (!this.puzzleLib) return;

    this.puzzleLib.on('fetchStart', () => {
      this.showLoading('正在获取热门题目...');
    });

    this.puzzleLib.on('fetchComplete', (result) => {
      this.hideLoading();
      this.showToast(result.message, result.added > 0 ? 'success' : 'info');
      this.renderLibraryList();
    });

    this.puzzleLib.on('fetchError', (data) => {
      this.hideLoading();
      this.showToast('获取题目失败: ' + data.error, 'error');
    });

    this.puzzleLib.on('puzzleAdded', () => {
      this.renderLibraryList();
    });

    this.puzzleLib.on('puzzleUpdated', () => {
      this.renderLibraryList();
    });

    this.puzzleLib.on('puzzleDeleted', () => {
      this.renderLibraryList();
    });
  }

  // ==================== 内部工具方法 ====================

  /**
   * 更新筛选按钮的激活状态
   * @param {string} pageId - 页面ID
   * @param {string} activeType - 激活的类型
   * @private
   */
  _updateFilterButtons(pageId, activeType) {
    const page = document.getElementById(pageId);
    if (!page) return;

    const filterBtns = page.querySelectorAll('.library-filter .filter-btn');
    filterBtns.forEach((btn) => {
      if (btn.dataset.type === activeType) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });
  }

  /**
   * 聚焦提问输入框
   * @private
   */
  _focusQuestionInput() {
    setTimeout(() => {
      const input = document.getElementById('question-input');
      if (input) {
        input.focus();
      }
    }, 300);
  }

  /**
   * 禁用提问输入
   * @private
   */
  _disableQuestionInput() {
    const input = document.getElementById('question-input');
    const sendBtn = document.querySelector('.btn-send');

    if (input) {
      input.disabled = true;
      input.placeholder = '游戏已结束';
    }
    if (sendBtn) {
      sendBtn.disabled = true;
    }
  }

  /**
   * 启用提问输入
   * @private
   */
  _enableQuestionInput() {
    const input = document.getElementById('question-input');
    const sendBtn = document.querySelector('.btn-send');

    if (input) {
      input.disabled = false;
      input.placeholder = '输入你的问题（是非题）...';
    }
    if (sendBtn) {
      sendBtn.disabled = false;
    }
  }

  /**
   * 重置游戏界面
   * @private
   */
  _resetGameUI() {
    // 清空问答列表
    const qaList = document.getElementById('qa-list');
    if (qaList) {
      qaList.innerHTML = `
        <div class="qa-empty">
          <p>🤔 开始提问吧！</p>
          <p class="tip">向系统提出是非题，推理出汤底的完整故事</p>
        </div>
      `;
    }

    // 隐藏答案区域
    const answerReveal = document.getElementById('answer-reveal');
    if (answerReveal) {
      answerReveal.classList.add('hidden');
    }

    // 重置输入
    this._enableQuestionInput();
    const questionInput = document.getElementById('question-input');
    if (questionInput) {
      questionInput.value = '';
    }

    // 重置房间信息
    const roomIdEl = document.getElementById('display-room-id');
    if (roomIdEl) roomIdEl.textContent = '--';

    const playerCountEl = document.getElementById('player-count');
    if (playerCountEl) playerCountEl.textContent = '0';

    const questionCountArea = document.getElementById('question-count-area');
    if (questionCountArea) questionCountArea.textContent = '';

    const titleDisplayEl = document.getElementById('puzzle-title-display');
    if (titleDisplayEl) {
      titleDisplayEl.textContent = '';
      titleDisplayEl.classList.add('hidden');
    }

    const surfaceEl = document.getElementById('puzzle-surface-display');
    if (surfaceEl) surfaceEl.textContent = '等待主持人开始游戏...';

    const typeBadge = document.getElementById('puzzle-type-badge');
    if (typeBadge) {
      typeBadge.textContent = '';
      typeBadge.className = 'type-badge';
    }

    // 关闭菜单
    this.closeGameMenu();

    // 重置选中的题目
    this.selectedPuzzleId = null;
  }

  /**
   * 滚动到底部
   * @param {HTMLElement} element - 滚动容器
   * @private
   */
  _scrollToBottom(element) {
    requestAnimationFrame(() => {
      element.scrollTop = element.scrollHeight;
    });
  }

  /**
   * HTML转义（防XSS）
   * @param {string} text - 原始文本
   * @returns {string} 转义后的文本
   * @private
   */
  _escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * 截断文本
   * @param {string} text - 原始文本
   * @param {number} maxLen - 最大长度
   * @returns {string} 截断后的文本
   * @private
   */
  _truncate(text, maxLen) {
    if (!text) return '';
    if (text.length <= maxLen) return text;
    return text.substring(0, maxLen) + '...';
  }

  /**
   * 格式化时长
   * @param {number} ms - 毫秒数
   * @returns {string} 格式化后的时长
   * @private
   */
  _formatDuration(ms) {
    if (!ms) return '0分钟';
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;

    if (minutes === 0) {
      return `${seconds}秒`;
    }
    if (seconds === 0) {
      return `${minutes}分钟`;
    }
    return `${minutes}分${seconds}秒`;
  }

  /**
   * 复制文本到剪贴板
   * @param {string} text - 要复制的文本
   * @returns {Promise<boolean>} 是否成功
   */
  async copyToClipboard(text) {
    try {
      // 优先使用Clipboard API
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }

      // 降级方案：使用临时textarea
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const success = document.execCommand('copy');
      document.body.removeChild(textarea);
      return success;
    } catch (e) {
      console.error('[UI] 复制失败:', e);
      return false;
    }
  }
}

// 创建全局UI实例
const UI = new UIManager();
window.UI = UI;
