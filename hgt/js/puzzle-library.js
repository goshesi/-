/**
 * 海龟汤游戏 - 题库管理模块
 * 负责题目的增删改查、分类管理、网络获取、内置示例题库等功能
 * 题目类型：红汤(red/恐怖悬疑)、白汤(white/日常推理)、黑汤(black/黑暗主题)
 */

class PuzzleLibrary {
  constructor() {
    // 数据库实例（外部注入）
    this.database = null;
    // 是否已初始化
    this.initialized = false;
    // 缓存的题目列表
    this.cachedPuzzles = [];
    // 上次从网络获取的时间戳
    this.lastFetchTime = 0;
    // 网络获取间隔（默认24小时）
    this.fetchInterval = 24 * 60 * 60 * 1000;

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
        console.error(`[PuzzleLib] 事件处理错误 (${event}):`, e);
      }
    });
  }

  /**
   * 初始化题库管理器
   * @param {Object} options
   * @param {DatabaseManager} options.database - 数据库实例
   * @returns {Promise<void>}
   */
  async init({ database }) {
    this.database = database;

    // 检查题库是否为空，如果为空则导入内置题目
    const count = await this.database.getPuzzleCount();
    if (count === 0) {
      console.log('[PuzzleLib] 题库为空，导入内置示例题目...');
      await this._importBuiltinPuzzles();
    }

    // 加载缓存
    await this.refreshCache();

    // 读取上次网络获取时间
    this.lastFetchTime = await this.database.getSetting('lastPuzzleFetchTime', 0);

    this.initialized = true;
    console.log(`[PuzzleLib] 题库初始化完成，共 ${this.cachedPuzzles.length} 道题目`);
  }

  // ==================== 题目CRUD操作 ====================

  /**
   * 添加题目
   * @param {Object} puzzle - 题目信息
   * @param {string} puzzle.title - 标题
   * @param {string} puzzle.surface - 汤面（谜题描述）
   * @param {string} puzzle.bottom - 汤底（正确答案）
   * @param {string} puzzle.type - 类型：red/white/black
   * @param {Array} [puzzle.keywords] - 关键词列表
   * @param {string} [puzzle.source='manual'] - 来源
   * @returns {Promise<number>} 新增题目ID
   */
  async addPuzzle(puzzle) {
    this._validatePuzzle(puzzle);

    // 检查题库上限
    const count = await this.database.getPuzzleCount();
    if (count >= 30) {
      throw new Error('题库已达上限（30道），请删除部分题目后再添加');
    }

    const data = {
      title: puzzle.title.trim(),
      surface: puzzle.surface.trim(),
      bottom: puzzle.bottom.trim(),
      type: puzzle.type || 'white',
      keywords: puzzle.keywords || [],
      source: puzzle.source || 'manual',
      origin: puzzle.origin ? puzzle.origin.trim() : '',
    };

    const id = await this.database.addPuzzle(data);
    await this.refreshCache();

    this.emit('puzzleAdded', { id, ...data });
    console.log(`[PuzzleLib] 题目已添加: ${data.title} (ID: ${id})`);
    return id;
  }

  /**
   * 更新题目
   * @param {number} id - 题目ID
   * @param {Object} updates - 更新内容
   * @returns {Promise<void>}
   */
  async updatePuzzle(id, updates) {
    const existing = await this.database.getPuzzle(id);
    if (!existing) {
      throw new Error('题目不存在');
    }

    const data = { id };
    if (updates.title !== undefined) data.title = updates.title.trim();
    if (updates.surface !== undefined) data.surface = updates.surface.trim();
    if (updates.bottom !== undefined) data.bottom = updates.bottom.trim();
    if (updates.type !== undefined) data.type = updates.type;
    if (updates.keywords !== undefined) data.keywords = updates.keywords;
    if (updates.origin !== undefined) data.origin = updates.origin;

    // 校验更新后的数据
    const merged = { ...existing, ...data };
    this._validatePuzzle(merged);

    await this.database.updatePuzzle(data);
    await this.refreshCache();

    this.emit('puzzleUpdated', { id, updates: data });
    console.log(`[PuzzleLib] 题目已更新: ID ${id}`);
  }

  /**
   * 删除题目
   * @param {number} id - 题目ID
   * @returns {Promise<void>}
   */
  async deletePuzzle(id) {
    const existing = await this.database.getPuzzle(id);
    if (!existing) {
      throw new Error('题目不存在');
    }

    await this.database.deletePuzzle(id);
    await this.refreshCache();

    this.emit('puzzleDeleted', { id, title: existing.title });
    console.log(`[PuzzleLib] 题目已删除: ${existing.title} (ID: ${id})`);
  }

  /**
   * 获取单个题目
   * @param {number} id - 题目ID
   * @returns {Promise<Object|null>}
   */
  async getPuzzle(id) {
    return await this.database.getPuzzle(id) || null;
  }

  /**
   * 获取所有题目
   * @returns {Promise<Array>}
   */
  async getAllPuzzles() {
    return await this.database.getAllPuzzles();
  }

  // ==================== 题目筛选与搜索 ====================

  /**
   * 按类型获取题目
   * @param {string} type - 类型：red/white/black/all
   * @returns {Promise<Array>}
   */
  async getPuzzlesByType(type) {
    if (type === 'all' || !type) {
      return await this.getAllPuzzles();
    }
    return await this.database.getPuzzlesByType(type);
  }

  /**
   * 搜索题目（按标题和汤面内容模糊匹配）
   * @param {string} keyword - 搜索关键词
   * @param {string} [type] - 可选的类型过滤
   * @returns {Array} 匹配的题目列表
   */
  searchPuzzles(keyword, type) {
    if (!keyword || !keyword.trim()) {
      return type ? this.cachedPuzzles.filter((p) => p.type === type) : [...this.cachedPuzzles];
    }

    const kw = keyword.trim().toLowerCase();
    let results = this.cachedPuzzles.filter((puzzle) => {
      const titleMatch = puzzle.title && puzzle.title.toLowerCase().includes(kw);
      const surfaceMatch = puzzle.surface && puzzle.surface.toLowerCase().includes(kw);
      const keywordMatch = puzzle.keywords && puzzle.keywords.some((k) => k.toLowerCase().includes(kw));
      return titleMatch || surfaceMatch || keywordMatch;
    });

    if (type && type !== 'all') {
      results = results.filter((p) => p.type === type);
    }

    return results;
  }

  /**
   * 随机获取一道题目
   * @param {string} [type] - 可选的类型过滤
   * @param {Array} [excludeIds=[]] - 排除的题目ID列表
   * @returns {Object|null} 随机题目
   */
  getRandomPuzzle(type, excludeIds = []) {
    let candidates = [...this.cachedPuzzles];

    // 类型过滤
    if (type && type !== 'all') {
      candidates = candidates.filter((p) => p.type === type);
    }

    // 排除已玩过的题目
    if (excludeIds.length > 0) {
      candidates = candidates.filter((p) => !excludeIds.includes(p.id));
    }

    if (candidates.length === 0) {
      return null;
    }

    const randomIndex = Math.floor(Math.random() * candidates.length);
    return candidates[randomIndex];
  }

  /**
   * 获取推荐题目（优先选择未玩过的、游玩次数少的）
   * @param {number} [count=5] - 推荐数量
   * @param {string} [type] - 可选的类型过滤
   * @returns {Array} 推荐题目列表
   */
  getRecommendedPuzzles(count = 5, type) {
    let candidates = [...this.cachedPuzzles];

    if (type && type !== 'all') {
      candidates = candidates.filter((p) => p.type === type);
    }

    // 按游玩次数升序排列（优先推荐未玩过的）
    candidates.sort((a, b) => (a.playCount || 0) - (b.playCount || 0));

    return candidates.slice(0, count);
  }

  // ==================== 网络获取题目 ====================

  /**
   * 从网络获取热门题目并更新本地数据库
   * 由于纯前端无后端，这里使用内置的"网络模拟"题库
   * 实际部署时可替换为真实API调用
   * @param {boolean} [force=false] - 是否强制获取（忽略时间间隔）
   * @returns {Promise<Object>} { added: number, total: number }
   */
  async fetchOnlinePuzzles() {
    this.emit('fetchStart', {});

    try {
      // 模拟网络请求延迟
      await this._delay(800 + Math.random() * 1200);

      // 获取模拟的网络题目
      const onlinePuzzles = this._getOnlinePuzzlePool();

      // 去重：检查本地是否已存在相同标题的题目
      const existingTitles = new Set(this.cachedPuzzles.map((p) => p.title));
      const newPuzzles = onlinePuzzles.filter((p) => !existingTitles.has(p.title));

      // 检查题库上限，最多只添加到30道
      const currentCount = this.cachedPuzzles.length;
      const remaining = 30 - currentCount;
      const puzzlesToFetch = newPuzzles.slice(0, Math.max(0, remaining));

      let addedCount = 0;
      if (puzzlesToFetch.length > 0) {
        // 标记来源为网络
        const puzzlesToAdd = puzzlesToFetch.map((p) => ({
          ...p,
          source: 'online',
        }));
        await this.database.batchAddPuzzles(puzzlesToAdd);
        addedCount = puzzlesToFetch.length;
        await this.refreshCache();
      }

      let message;
      if (remaining <= 0) {
        message = '题库已达上限（30道），无法继续获取';
      } else if (newPuzzles.length === 0) {
        message = '暂无新题目';
      } else {
        message = `成功获取 ${addedCount} 道新题目`;
      }

      const result = {
        added: addedCount,
        total: this.cachedPuzzles.length,
        message,
      };

      this.emit('fetchComplete', result);
      console.log(`[PuzzleLib] 网络获取完成: 新增 ${addedCount} 道题目`);
      return result;
    } catch (error) {
      console.error('[PuzzleLib] 网络获取失败:', error);
      this.emit('fetchError', { error: error.message });
      throw error;
    }
  }

  // ==================== 数据统计 ====================

  /**
   * 获取题库统计信息
   * @returns {Object} 统计数据
   */
  getStatistics() {
    const stats = {
      total: this.cachedPuzzles.length,
      byType: {
        red: 0,
        white: 0,
        black: 0,
      },
      bySource: {
        manual: 0,
        online: 0,
        builtin: 0,
      },
      totalPlayCount: 0,
      neverPlayed: 0,
    };

    this.cachedPuzzles.forEach((puzzle) => {
      // 按类型统计
      if (stats.byType[puzzle.type] !== undefined) {
        stats.byType[puzzle.type]++;
      }

      // 按来源统计
      const source = puzzle.source || 'manual';
      if (stats.bySource[source] !== undefined) {
        stats.bySource[source]++;
      }

      // 游玩统计
      const playCount = puzzle.playCount || 0;
      stats.totalPlayCount += playCount;
      if (playCount === 0) {
        stats.neverPlayed++;
      }
    });

    return stats;
  }

  /**
   * 增加题目的游玩次数
   * @param {number} id - 题目ID
   * @returns {Promise<void>}
   */
  async incrementPlayCount(id) {
    const puzzle = await this.database.getPuzzle(id);
    if (puzzle) {
      await this.database.updatePuzzle({
        id,
        playCount: (puzzle.playCount || 0) + 1,
      });
      // 更新缓存
      const cached = this.cachedPuzzles.find((p) => p.id === id);
      if (cached) {
        cached.playCount = (cached.playCount || 0) + 1;
      }
    }
  }

  // ==================== 数据导入导出 ====================

  /**
   * 导出题库为JSON
   * @param {string} [type] - 可选的类型过滤
   * @returns {string} JSON字符串
   */
  exportPuzzles(type) {
    let puzzles = [...this.cachedPuzzles];
    if (type && type !== 'all') {
      puzzles = puzzles.filter((p) => p.type === type);
    }

    // 移除内部字段
    const exportData = puzzles.map((p) => ({
      title: p.title,
      surface: p.surface,
      bottom: p.bottom,
      type: p.type,
      keywords: p.keywords || [],
    }));

    return JSON.stringify({
      version: 1,
      exportedAt: new Date().toISOString(),
      count: exportData.length,
      puzzles: exportData,
    }, null, 2);
  }

  /**
   * 从JSON导入题目
   * @param {string} jsonStr - JSON字符串
   * @returns {Promise<Object>} { added: number, skipped: number }
   */
  async importPuzzles(jsonStr) {
    let data;
    try {
      data = JSON.parse(jsonStr);
    } catch (e) {
      throw new Error('JSON格式无效');
    }

    if (!data.puzzles || !Array.isArray(data.puzzles)) {
      throw new Error('数据格式不正确，缺少puzzles字段');
    }

    const existingTitles = new Set(this.cachedPuzzles.map((p) => p.title));
    let added = 0;
    let skipped = 0;

    for (const puzzle of data.puzzles) {
      // 校验必要字段
      if (!puzzle.surface || !puzzle.bottom) {
        skipped++;
        continue;
      }

      // 去重
      if (existingTitles.has(puzzle.title)) {
        skipped++;
        continue;
      }

      try {
        await this.database.addPuzzle({
          title: puzzle.title || '导入题目',
          surface: puzzle.surface,
          bottom: puzzle.bottom,
          type: puzzle.type || 'white',
          keywords: puzzle.keywords || [],
          source: 'manual',
        });
        existingTitles.add(puzzle.title);
        added++;
      } catch (e) {
        skipped++;
        console.warn('[PuzzleLib] 导入题目失败:', e);
      }
    }

    await this.refreshCache();

    const result = { added, skipped, total: this.cachedPuzzles.length };
    this.emit('importComplete', result);
    return result;
  }

  // ==================== 内部方法 ====================

  /**
   * 刷新本地缓存
   * @returns {Promise<void>}
   */
  async refreshCache() {
    this.cachedPuzzles = await this.database.getAllPuzzles();
  }

  /**
   * 校验题目数据
   * @param {Object} puzzle - 题目对象
   * @throws {Error} 校验失败时抛出错误
   * @private
   */
  _validatePuzzle(puzzle) {
    if (!puzzle.title || !puzzle.title.trim()) {
      throw new Error('请输入题目标题');
    }
    if (!puzzle.surface || !puzzle.surface.trim()) {
      throw new Error('请输入汤面（谜题描述）');
    }
    if (!puzzle.bottom || !puzzle.bottom.trim()) {
      throw new Error('请输入汤底（正确答案）');
    }
    if (puzzle.type && !['red', 'white', 'black'].includes(puzzle.type)) {
      throw new Error('题目类型无效，请选择红汤、白汤或黑汤');
    }
  }

  /**
   * 延迟工具函数
   * @param {number} ms - 毫秒数
   * @returns {Promise<void>}
   * @private
   */
  _delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * 导入内置示例题目
   * @returns {Promise<void>}
   * @private
   */
  async _importBuiltinPuzzles() {
    const builtinPuzzles = this._getBuiltinPuzzles();
    const puzzlesToAdd = builtinPuzzles.map((p) => ({
      ...p,
      source: 'builtin',
    }));
    await this.database.batchAddPuzzles(puzzlesToAdd);
    console.log(`[PuzzleLib] 已导入 ${builtinPuzzles.length} 道内置题目`);
  }

  /**
   * 获取内置示例题库
   * @returns {Array} 内置题目列表
   * @private
   */
  _getBuiltinPuzzles() {
    return [
      // ========== 红汤（恐怖悬疑） ==========
      {
        title: '最后的晚餐',
        surface: '一个男人在餐厅点了一份海龟汤，喝了一口后，他走出餐厅，然后自杀了。为什么？',
        bottom: '男人曾经和妻子在海上遇难漂流到荒岛。妻子为了让他活下去，谎称找到了海龟并做成汤给他喝。实际上那是妻子用自己的肉做的汤。妻子最终因失血过多而死。男人获救后，在餐厅喝到了真正的海龟汤，发现味道完全不同，终于明白了妻子的牺牲，悲痛欲绝之下选择了自杀。',
        type: 'red',
        keywords: ['海龟汤', '自杀', '妻子', '荒岛', '牺牲', '肉', '味道'],
      },
      {
        title: '半夜的敲门声',
        surface: '一个人独自住在一栋老房子里。每天半夜12点，他都会听到楼下传来三声敲门声。他从不下去开门。有一天他终于鼓起勇气下楼开了门，然后他就死了。为什么？',
        bottom: '那三声敲门声其实是他楼下邻居在棺材里敲的。邻居是一个被误判死亡的人，每天半夜都会苏醒过来敲棺材盖。当这个人打开门（其实是地下室的门），释放了已经在密闭空间中产生的大量有毒气体，导致他中毒身亡。',
        type: 'red',
        keywords: ['敲门', '半夜', '棺材', '有毒气体', '中毒', '地下室', '死亡'],
      },
      {
        title: '电梯里的女人',
        surface: '一个男人每天乘电梯上班。某天他在电梯里遇到一个女人，女人对他微笑了一下。第二天，男人就搬家了。为什么？',
        bottom: '男人住在一栋闹鬼的废弃公寓里，他是整栋楼唯一的住户。那栋楼的电梯早就坏了，根本不可能有其他人乘坐。他在电梯里遇到的女人是鬼。',
        type: 'red',
        keywords: ['电梯', '鬼', '废弃', '公寓', '唯一', '住户', '闹鬼'],
      },
      {
        title: '照片里的秘密',
        surface: '一个女孩在整理去世祖母的遗物时，发现了一张老照片。照片上有五个人在微笑。女孩看完照片后尖叫着跑出了房间。为什么？',
        bottom: '照片上写着"我们四个人的合影"，但照片里明明有五个人。多出来的那个人没有人认识，而且仔细看，那个人的脚是悬空的——他是一个吊死的鬼魂。',
        type: 'red',
        keywords: ['照片', '五个人', '四个人', '鬼魂', '吊死', '悬空', '多出来'],
      },
      {
        title: '雨夜的出租车',
        surface: '雨夜，一个女人拦了一辆出租车。她上车后告诉司机目的地。到达后，司机回头看了一眼后座，吓得弃车而逃。为什么？',
        bottom: '女人在上车时就已经死了。她是在路边被车撞死的，灵魂拦下了出租车。司机到达目的地回头看时，发现后座是湿的但没有人，座位上只有一滩血水。',
        type: 'red',
        keywords: ['出租车', '雨夜', '灵魂', '死', '血水', '后座', '没有人'],
      },

      // ========== 白汤（日常推理） ==========
      {
        title: '断了的绳子',
        surface: '一个男人被发现死在一间密室里，天花板上挂着一根断了的绳子，地上有一滩水。房间里没有任何家具。他是怎么死的？',
        bottom: '男人是站在一块大冰块上上吊自杀的。他把绳子系在天花板上，站在冰块上把头伸进绳套。随着时间推移，冰块融化成了地上的水，他就被吊死了。绳子后来因为承重断裂，人掉了下来。',
        type: 'white',
        keywords: ['冰块', '融化', '上吊', '水', '密室', '绳子', '天花板'],
      },
      {
        title: '聪明的囚犯',
        surface: '一个囚犯被关在一间没有窗户的牢房里。牢房里只有一面镜子和一张桌子。他成功逃了出去。他是怎么做到的？',
        bottom: '囚犯看着镜子，看到了自己"没有看到的东西"（即背后的墙）。他用桌子把墙砸出一个洞——这是一个文字游戏谜题。实际答案是：他照镜子看到自己，用"saw"（看见/锯子的双关），把桌子锯成两半，两个"半"（half）合在一起变成"whole"（洞），从洞里逃出去。',
        type: 'white',
        keywords: ['镜子', '桌子', '逃跑', '文字游戏', '双关', '洞', '锯'],
      },
      {
        title: '奇怪的死亡',
        surface: '一个人在家里死了。警察到达现场时，发现桌上有一杯水和一条金鱼在地板上。请问发生了什么？',
        bottom: '死者养了一条金鱼，鱼缸放在桌上。一阵风（或地震）把鱼缸吹倒了，鱼缸碎了，金鱼掉在地上。桌上的"一杯水"其实是鱼缸里剩下的水。死者试图去捡金鱼时滑倒，撞到头部死亡。',
        type: 'white',
        keywords: ['金鱼', '鱼缸', '滑倒', '摔倒', '碎', '水', '撞头'],
      },
      {
        title: '沙漠中的男人',
        surface: '一个男人赤身裸体死在沙漠中央，手里紧握着半根火柴。周围没有任何脚印或车辙。他是怎么到那里的？怎么死的？',
        bottom: '男人和几个朋友乘坐热气球飞越沙漠。热气球出了故障开始下降，他们扔掉了所有能扔的东西（包括衣服）来减轻重量，但还是不够。最后他们抽签决定谁跳下去，用的是折断的火柴——抽到短火柴的人要跳下去。这个男人抽到了短的那根。',
        type: 'white',
        keywords: ['热气球', '抽签', '火柴', '跳下', '减重', '故障', '沙漠'],
      },
      {
        title: '音乐盒',
        surface: '一个女人每天都会打开音乐盒听一首曲子。有一天音乐盒坏了，不再发出声音。女人却笑了。为什么？',
        bottom: '女人是聋哑人，她从来都听不到音乐盒的声音。她每天打开音乐盒是为了看里面旋转的小人偶跳舞。音乐盒的发条坏了不能发声，但小人偶还能转动。她笑是因为她的朋友一直以为她喜欢听音乐，今天终于发现音乐盒没声音了，露出了惊讶的表情。',
        type: 'white',
        keywords: ['聋哑', '听不到', '人偶', '旋转', '跳舞', '朋友', '惊讶'],
      },
      {
        title: '双胞胎的谎言',
        surface: '警察审问一对双胞胎兄弟，其中一个犯了罪。哥哥说："是弟弟干的。"弟弟说："我没有干。"已知其中只有一个人说了谎。请问谁是罪犯？',
        bottom: '如果哥哥说谎（弟弟没干），那弟弟说"我没有干"就是真话，两人说法一致，只有一个人说谎成立——但这样就没有罪犯了，矛盾。如果弟弟说谎（弟弟干了），那哥哥说"是弟弟干的"就是真话，一致。所以弟弟是罪犯，弟弟说了谎。',
        type: 'white',
        keywords: ['双胞胎', '说谎', '弟弟', '罪犯', '逻辑', '审问'],
      },

      // ========== 黑汤（黑暗主题） ==========
      {
        title: '生日礼物',
        surface: '一个小女孩在生日那天收到了一个漂亮的洋娃娃。她抱着洋娃娃笑了，然后把家里所有的洋娃娃都扔掉了。为什么？',
        bottom: '小女孩的妈妈每次流产或者孩子夭折后，都会买一个洋娃娃代替那个孩子。家里的每一个洋娃娃都代表一个死去的兄弟姐妹。小女孩收到的"生日礼物"洋娃娃，代表的是她刚刚去世的妹妹。她扔掉所有洋娃娃，是因为她不想再有更多的"兄弟姐妹"死去。',
        type: 'black',
        keywords: ['洋娃娃', '流产', '夭折', '死去', '妹妹', '代替', '兄弟姐妹'],
      },
      {
        title: '最美的烟花',
        surface: '一群人站在山顶上看烟花。所有人都说这是他们见过的最美的烟花。但其中一个人哭了。为什么？',
        bottom: '那不是烟花，而是山脚下那个人的家着火了。远远看去火光冲天，像烟花一样绚烂。那个哭泣的人认出了那是自己家的方向，他的家人还在里面。',
        type: 'black',
        keywords: ['烟花', '着火', '火灾', '家', '家人', '哭', '山脚'],
      },
      {
        title: '完美的手术',
        surface: '一位外科医生完成了一台完美的手术，所有指标正常，手术非常成功。但手术结束后，医生却痛哭流涕。为什么？',
        bottom: '手术台上的病人是医生的仇人——一个杀害了医生全家的凶手。法律判了凶手死刑，但凶手在狱中突发疾病需要紧急手术，而这位医生是唯一能做这台手术的专家。医生的职业道德让他必须救活这个人，然后看着他被执行死刑。手术成功意味着他亲手救活了杀害家人的凶手。',
        type: 'black',
        keywords: ['仇人', '凶手', '死刑', '职业道德', '救活', '杀害', '家人'],
      },
      {
        title: '许愿池',
        surface: '一个小男孩每天都往许愿池里扔一枚硬币。有一天，许愿池被清理了，所有硬币都被捞了出来。小男孩看到后崩溃大哭。为什么？',
        bottom: '小男孩的妈妈得了重病。他每天扔硬币许愿妈妈能好起来。他天真地相信，只要池子里的硬币越来越多，愿望就越有可能实现。硬币被捞走意味着他所有的愿望都被"清除"了，他觉得妈妈再也不会好了。',
        type: 'black',
        keywords: ['许愿', '硬币', '妈妈', '重病', '愿望', '天真', '清除'],
      },
      {
        title: '最后一张全家福',
        surface: '一家四口去照相馆拍了一张全家福。照片洗出来后，爸爸把照片裱起来挂在墙上，然后锁上了家门。从此再也没有人见过这一家人。为什么？',
        bottom: '爸爸负债累累走投无路，决定带着全家一起离开这个世界。他想在最后留下一张全家福作为纪念。拍完照片回家后，他在照片裱好挂上墙之后，打开了煤气，锁上门窗，一家四口在睡梦中离世。',
        type: 'black',
        keywords: ['全家福', '负债', '煤气', '离世', '自杀', '锁门', '走投无路'],
      },
      {
        title: '善良的邻居',
        surface: '一位老奶奶每天都给邻居家的小狗喂食。邻居搬走后，老奶奶在家里哭了三天。她并不是因为想念邻居。为什么？',
        bottom: '老奶奶独居且患有严重的健忘症。她每天给小狗喂食其实是在提醒自己吃饭——只要看到小狗在门口等吃的，她就知道该吃饭了。邻居搬走后，没有小狗提醒她，她经常忘记吃饭。哭了三天是因为她饿了三天却想不起来为什么这么难受。',
        type: 'black',
        keywords: ['健忘症', '独居', '喂食', '提醒', '吃饭', '忘记', '饿'],
      },
    ];
  }

  /**
   * 获取模拟的网络题目池（模拟从网络获取的热门题目）
   * 实际部署时可替换为真实的API调用
   * @returns {Array} 网络题目列表
   * @private
   */
  _getOnlinePuzzlePool() {
    return [
      // 红汤 - 网络热门
      {
        title: '消失的乘客',
        surface: '一辆公交车上有10个乘客。到了某一站，没有人上车也没有人下车，但车上只剩下9个人了。为什么？',
        bottom: '其中一个乘客在车上突发心脏病死亡了。死人不算"乘客"，所以只剩9个活着的乘客。司机没有注意到，继续开车。',
        type: 'red',
        keywords: ['公交车', '心脏病', '死亡', '乘客', '消失'],
      },
      {
        title: '镜子里的房间',
        surface: '一个人走进一个四面都是镜子的房间。他看到了无数个自己。但当他仔细数的时候，发现镜子里的人比应该出现的多了一个。为什么？',
        bottom: '房间里还藏着另一个人，那个人穿着和他一模一样的衣服，模仿他的动作，混在镜像中。那个人是一个跟踪他的杀手。',
        type: 'red',
        keywords: ['镜子', '多一个人', '杀手', '跟踪', '模仿', '伪装'],
      },

      // 白汤 - 网络热门
      {
        title: '三杯水',
        surface: '桌上有三杯水。主人让客人随便喝。客人看了看三杯水，选了中间那杯。主人笑了。为什么？',
        bottom: '三杯水中，左边和右边的杯子里是白开水，中间的杯子里是糖水。主人笑是因为客人碰巧选了最好喝的那杯。其实主人是想测试客人——大多数人在三选一时会选中间的，这是一个心理学现象叫"中间偏好"。',
        type: 'white',
        keywords: ['三杯水', '中间', '糖水', '心理学', '中间偏好', '选择'],
      },
      {
        title: '安静的图书馆',
        surface: '图书馆里所有人都在安静地看书。突然一个人大笑起来，但没有人觉得奇怪。为什么？',
        bottom: '那个人在看一本漫画书/笑话书，而且他戴着耳机——其他人以为他是在听什么搞笑的音频节目。实际上图书馆里有一个"有声阅读区"，在那个区域可以发出声音。',
        type: 'white',
        keywords: ['图书馆', '大笑', '有声阅读区', '耳机', '漫画', '笑话'],
      },
      {
        title: '永远准时的人',
        surface: '有一个人从来不戴手表，家里也没有钟，手机也没有。但他每天都能准时到达公司。他是怎么做到的？',
        bottom: '他住在公司对面，每天看到公司的同事们开始陆续进入大楼时，他就跟着过去。他不需要知道具体时间，只需要观察周围人的行为模式。而且他的生物钟非常准确，每天在固定时间自然醒来。',
        type: 'white',
        keywords: ['准时', '没有手表', '观察', '生物钟', '对面', '同事'],
      },

      // 黑汤 - 网络热门
      {
        title: '妈妈的味道',
        surface: '一个在外漂泊多年的人终于回到家乡，吃到了妈妈做的饭菜。他吃了一口就哭了，说："这不是妈妈的味道。"为什么？',
        bottom: '他的妈妈在他离家后不久就去世了。现在做饭的是他的继母。继母尽力模仿了他妈妈的菜谱，但味道终究不同。他哭是因为他意识到，真正的"妈妈的味道"已经永远消失了，他再也吃不到了。',
        type: 'black',
        keywords: ['妈妈', '去世', '继母', '味道', '消失', '模仿', '菜谱'],
      },
      {
        title: '最长的拥抱',
        surface: '一对情侣在机场拥抱了很久很久，久到周围的人都开始鼓掌。但女孩始终没有松手。为什么？',
        bottom: '男孩是一名军人，即将前往战场。女孩知道这可能是他们最后一次见面。她不松手是因为她知道，一旦松手，她可能再也抱不到他了。周围的人以为是久别重逢的感动场面，其实是生离死别。',
        type: 'black',
        keywords: ['军人', '战场', '最后一次', '生离死别', '机场', '不松手'],
      },
    ];
  }
}

// 导出到全局
window.PuzzleLibrary = PuzzleLibrary;

// ==================== 全局快捷方法（供HTML直接调用） ====================

/**
 * 保存题目表单（添加/编辑页面调用）
 */
PuzzleLibrary.savePuzzle = async function () {
  const puzzleLib = window.App && window.App.puzzleLib;
  if (!puzzleLib) {
    UI.showToast('题库未初始化，请刷新页面', 'error');
    return;
  }

  const editId = document.getElementById('edit-puzzle-id').value;
  const title = document.getElementById('add-puzzle-name').value.trim();
  const type = document.getElementById('add-puzzle-type').value;
  const surface = document.getElementById('add-puzzle-surface').value.trim();
  const bottom = document.getElementById('add-puzzle-answer').value.trim();
  const keywordsRaw = document.getElementById('add-puzzle-keywords').value.trim();
  const originEl = document.getElementById('add-puzzle-source');
  const origin = originEl ? originEl.value.trim() : '';
  const keywords = keywordsRaw ? keywordsRaw.split(',').map((k) => k.trim()).filter(Boolean) : [];

  try {
    if (editId) {
      // 编辑模式
      await puzzleLib.updatePuzzle(parseInt(editId), { title, type, surface, bottom, keywords, origin });
      UI.showToast('题目已更新', 'success');
    } else {
      // 新增模式
      await puzzleLib.addPuzzle({ title, type, surface, bottom, keywords, origin, source: 'manual' });
      UI.showToast('题目已添加', 'success');
    }
    // 保存成功后清空 edit-puzzle-id，确保下次进入添加页面时表单能被正确清空
    document.getElementById('edit-puzzle-id').value = '';
    UI.showPage('page-library');
  } catch (e) {
    console.error('[PuzzleLib] 保存题目失败:', e);
    UI.showToast('保存失败: ' + e.message, 'error');
  }
};

/**
 * 筛选题库列表（供HTML直接调用）
 * @param {string} type - 类型
 */
PuzzleLibrary.filter = function (type) {
  if (typeof UI !== 'undefined') {
    UI.renderLibraryList(type);
  }
};

/**
 * 手动刷新题库（供HTML直接调用）
 */
PuzzleLibrary.fetchOnline = async function () {
  const puzzleLib = window.App && window.App.puzzleLib;
  if (!puzzleLib) {
    UI.showToast('题库未初始化，请刷新页面', 'error');
    return;
  }
  try {
    await puzzleLib.fetchOnlinePuzzles();
  } catch (e) {
    console.error('[PuzzleLib] 获取热门题目失败:', e);
  }
};
