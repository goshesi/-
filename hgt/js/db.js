/**
 * 海龟汤游戏 - IndexedDB 数据库管理模块
 * 负责本地数据持久化存储，包括题库管理、游戏记录、玩家数据等
 */

const DB_NAME = 'HaiGuiTangDB';
const DB_VERSION = 1;

// 对象仓库名称常量
const STORES = {
  PUZZLES: 'puzzles',        // 题库
  GAMES: 'games',            // 游戏记录
  SETTINGS: 'settings',      // 用户设置
};

class DatabaseManager {
  constructor() {
    this.db = null;
    this._initPromise = null;
  }

  /**
   * 初始化数据库连接
   * @returns {Promise<IDBDatabase>}
   */
  init() {
    if (this._initPromise) {
      return this._initPromise;
    }

    this._initPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // 创建题库仓库
        if (!db.objectStoreNames.contains(STORES.PUZZLES)) {
          const puzzleStore = db.createObjectStore(STORES.PUZZLES, {
            keyPath: 'id',
            autoIncrement: true,
          });
          puzzleStore.createIndex('type', 'type', { unique: false });           // 按汤类型索引：red/white/black
          puzzleStore.createIndex('createdAt', 'createdAt', { unique: false }); // 按创建时间索引
          puzzleStore.createIndex('source', 'source', { unique: false });       // 按来源索引：manual/online
        }

        // 创建游戏记录仓库
        if (!db.objectStoreNames.contains(STORES.GAMES)) {
          const gameStore = db.createObjectStore(STORES.GAMES, {
            keyPath: 'id',
            autoIncrement: true,
          });
          gameStore.createIndex('puzzleId', 'puzzleId', { unique: false });     // 关联题目
          gameStore.createIndex('playedAt', 'playedAt', { unique: false });     // 游玩时间
          gameStore.createIndex('status', 'status', { unique: false });         // 游戏状态
        }

        // 创建设置仓库
        if (!db.objectStoreNames.contains(STORES.SETTINGS)) {
          db.createObjectStore(STORES.SETTINGS, { keyPath: 'key' });
        }
      };

      request.onsuccess = (event) => {
        this.db = event.target.result;
        console.log('[DB] 数据库初始化成功');
        resolve(this.db);
      };

      request.onerror = (event) => {
        console.error('[DB] 数据库初始化失败:', event.target.error);
        reject(event.target.error);
      };
    });

    return this._initPromise;
  }

  /**
   * 确保数据库已初始化
   */
  async _ensureDB() {
    if (!this.db) {
      await this.init();
    }
    return this.db;
  }

  /**
   * 通用事务操作封装
   * @param {string} storeName - 仓库名称
   * @param {string} mode - 事务模式 'readonly' | 'readwrite'
   * @param {Function} callback - 操作回调，接收 objectStore 参数
   * @returns {Promise<any>}
   */
  async _transaction(storeName, mode, callback) {
    await this._ensureDB();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const result = callback(store);

      if (result && result.onsuccess !== undefined) {
        result.onsuccess = (e) => resolve(e.target.result);
        result.onerror = (e) => reject(e.target.error);
      } else {
        tx.oncomplete = () => resolve(result);
        tx.onerror = (e) => reject(e.target.error);
      }
    });
  }

  // ==================== 题库操作 ====================

  /**
   * 添加题目
   * @param {Object} puzzle - 题目对象
   * @param {string} puzzle.title - 题目标题
   * @param {string} puzzle.surface - 汤面（谜题描述）
   * @param {string} puzzle.bottom - 汤底（正确答案）
   * @param {string} puzzle.type - 类型：red(红汤)/white(白汤)/black(黑汤)
   * @param {string} [puzzle.source='manual'] - 来源：manual(手动)/online(网络)
   * @returns {Promise<number>} 新增题目的ID
   */
  async addPuzzle(puzzle) {
    const data = {
      ...puzzle,
      source: puzzle.source || 'manual',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      playCount: 0,
    };
    return this._transaction(STORES.PUZZLES, 'readwrite', (store) => store.add(data));
  }

  /**
   * 更新题目
   * @param {Object} puzzle - 包含id的题目对象
   * @returns {Promise<number>}
   */
  async updatePuzzle(puzzle) {
    const existing = await this.getPuzzle(puzzle.id);
    if (!existing) {
      throw new Error('题目不存在');
    }
    const data = {
      ...existing,
      ...puzzle,
      updatedAt: Date.now(),
    };
    return this._transaction(STORES.PUZZLES, 'readwrite', (store) => store.put(data));
  }

  /**
   * 删除题目
   * @param {number} id - 题目ID
   * @returns {Promise<void>}
   */
  async deletePuzzle(id) {
    return this._transaction(STORES.PUZZLES, 'readwrite', (store) => store.delete(id));
  }

  /**
   * 获取单个题目
   * @param {number} id - 题目ID
   * @returns {Promise<Object|undefined>}
   */
  async getPuzzle(id) {
    return this._transaction(STORES.PUZZLES, 'readonly', (store) => store.get(id));
  }

  /**
   * 获取所有题目
   * @returns {Promise<Array>}
   */
  async getAllPuzzles() {
    return this._transaction(STORES.PUZZLES, 'readonly', (store) => store.getAll());
  }

  /**
   * 按类型获取题目
   * @param {string} type - 类型：red/white/black
   * @returns {Promise<Array>}
   */
  async getPuzzlesByType(type) {
    await this._ensureDB();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORES.PUZZLES, 'readonly');
      const store = tx.objectStore(STORES.PUZZLES);
      const index = store.index('type');
      const request = index.getAll(type);
      request.onsuccess = (e) => resolve(e.target.result);
      request.onerror = (e) => reject(e.target.error);
    });
  }

  /**
   * 获取题目总数
   * @returns {Promise<number>}
   */
  async getPuzzleCount() {
    return this._transaction(STORES.PUZZLES, 'readonly', (store) => store.count());
  }

  /**
   * 批量添加题目（用于网络导入）
   * @param {Array} puzzles - 题目数组
   * @returns {Promise<void>}
   */
  async batchAddPuzzles(puzzles) {
    await this._ensureDB();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORES.PUZZLES, 'readwrite');
      const store = tx.objectStore(STORES.PUZZLES);

      puzzles.forEach((puzzle) => {
        const data = {
          ...puzzle,
          source: puzzle.source || 'online',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          playCount: 0,
        };
        store.add(data);
      });

      tx.oncomplete = () => resolve();
      tx.onerror = (e) => reject(e.target.error);
    });
  }

  // ==================== 游戏记录操作 ====================

  /**
   * 保存游戏记录
   * @param {Object} game - 游戏记录对象
   * @param {number} game.puzzleId - 关联题目ID
   * @param {string} game.roomId - 房间ID
   * @param {Array} game.players - 玩家列表
   * @param {Array} game.qaHistory - 问答历史
   * @param {string} game.status - 状态：playing/solved/surrendered/ended
   * @returns {Promise<number>}
   */
  async saveGame(game) {
    const data = {
      ...game,
      playedAt: game.playedAt || Date.now(),
      updatedAt: Date.now(),
    };

    if (game.id) {
      return this._transaction(STORES.GAMES, 'readwrite', (store) => store.put(data));
    }
    return this._transaction(STORES.GAMES, 'readwrite', (store) => store.add(data));
  }

  /**
   * 获取游戏记录
   * @param {number} id - 游戏记录ID
   * @returns {Promise<Object|undefined>}
   */
  async getGame(id) {
    return this._transaction(STORES.GAMES, 'readonly', (store) => store.get(id));
  }

  /**
   * 获取所有游戏记录（按时间倒序）
   * @returns {Promise<Array>}
   */
  async getAllGames() {
    const games = await this._transaction(STORES.GAMES, 'readonly', (store) => store.getAll());
    return games.sort((a, b) => b.playedAt - a.playedAt);
  }

  /**
   * 自动清理1个月前的游戏记录
   * @returns {Promise<number>} 清理的记录数
   */
  async cleanExpiredGames() {
    await this._ensureDB();
    const oneMonthAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(STORES.GAMES, 'readwrite');
      const store = tx.objectStore(STORES.GAMES);
      const index = store.index('playedAt');
      const range = IDBKeyRange.upperBound(oneMonthAgo);
      const request = index.openCursor(range);
      let deletedCount = 0;

      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          cursor.delete();
          deletedCount++;
          cursor.continue();
        }
      };

      tx.oncomplete = () => {
        if (deletedCount > 0) {
          console.log(`[DB] 已清理 ${deletedCount} 条过期游戏记录`);
        }
        resolve(deletedCount);
      };
      tx.onerror = (e) => reject(e.target.error);
    });
  }

  // ==================== 设置操作 ====================

  /**
   * 保存设置项
   * @param {string} key - 设置键名
   * @param {any} value - 设置值
   * @returns {Promise<void>}
   */
  async setSetting(key, value) {
    return this._transaction(STORES.SETTINGS, 'readwrite', (store) =>
      store.put({ key, value, updatedAt: Date.now() })
    );
  }

  /**
   * 获取设置项
   * @param {string} key - 设置键名
   * @param {any} [defaultValue=null] - 默认值
   * @returns {Promise<any>}
   */
  async getSetting(key, defaultValue = null) {
    const result = await this._transaction(STORES.SETTINGS, 'readonly', (store) => store.get(key));
    return result ? result.value : defaultValue;
  }

  // ==================== 数据导入导出 ====================

  /**
   * 导出所有数据（用于备份）
   * @returns {Promise<Object>}
   */
  async exportData() {
    const puzzles = await this.getAllPuzzles();
    const games = await this.getAllGames();
    return {
      version: DB_VERSION,
      exportedAt: Date.now(),
      puzzles,
      games,
    };
  }

  /**
   * 导入数据（用于恢复）
   * @param {Object} data - 导出的数据对象
   * @returns {Promise<void>}
   */
  async importData(data) {
    if (data.puzzles && data.puzzles.length > 0) {
      await this.batchAddPuzzles(data.puzzles);
    }
    console.log('[DB] 数据导入完成');
  }

  /**
   * 清空所有数据
   * @returns {Promise<void>}
   */
  async clearAll() {
    await this._ensureDB();
    return new Promise((resolve, reject) => {
      const storeNames = [STORES.PUZZLES, STORES.GAMES, STORES.SETTINGS];
      const tx = this.db.transaction(storeNames, 'readwrite');

      storeNames.forEach((name) => {
        tx.objectStore(name).clear();
      });

      tx.oncomplete = () => {
        console.log('[DB] 所有数据已清空');
        resolve();
      };
      tx.onerror = (e) => reject(e.target.error);
    });
  }
}

// 导出单例
const db = new DatabaseManager();
