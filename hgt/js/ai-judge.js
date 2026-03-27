/**
 * 海龟汤游戏 - AI智能判断模块
 * 基于关键词匹配和语义分析，自动判断玩家提问与汤底的关联性
 * 回答类型：是(yes)、不是(no)、无关(irrelevant)
 */

class AIJudge {
  constructor() {
    // 汤面（谜题描述）
    this.surface = '';
    // 汤底（正确答案）
    this.bottom = '';
    // 预设关键词
    this.keywords = [];
    // 从汤底提取的关键信息
    this.bottomAnalysis = null;
    // 从汤面提取的关键信息
    this.surfaceAnalysis = null;
    // 是否已初始化
    this.initialized = false;

    // 停用词列表（不参与语义匹配的常见词）
    this.stopWords = new Set([
      '的', '了', '在', '是', '我', '有', '和', '就', '不', '人', '都',
      '一', '一个', '上', '也', '很', '到', '说', '要', '去', '你',
      '会', '着', '没有', '看', '好', '自己', '这', '他', '她', '它',
      '们', '那', '被', '从', '把', '让', '用', '对', '为', '什么',
      '怎么', '如何', '吗', '呢', '吧', '啊', '哦', '嗯', '呀',
      '可以', '能', '能不能', '是不是', '有没有', '会不会', '可能',
      '这个', '那个', '这些', '那些', '还', '又', '再', '已经',
      '因为', '所以', '但是', '而且', '或者', '如果', '虽然',
      '请问', '问一下', '想知道', '告诉我',
    ]);

    // 否定词列表
    this.negationWords = new Set([
      '不', '没', '没有', '不是', '不会', '不能', '不可以', '未',
      '非', '无', '别', '莫', '勿', '否', '不曾', '不要',
    ]);

    // 疑问词列表
    this.questionWords = new Set([
      '吗', '呢', '么', '嘛', '是否', '是不是', '有没有', '能不能',
      '会不会', '可不可以', '对不对', '好不好', '行不行',
    ]);

    // 关联词映射（同义词/近义词组）
    this.synonymGroups = [
      ['死', '死亡', '去世', '身亡', '丧命', '遇难', '殒命', '毙命', '过世', '离世', '亡'],
      ['杀', '杀害', '杀死', '谋杀', '凶杀', '弑', '害死', '杀人'],
      ['自杀', '自尽', '轻生', '寻短见', '自我了断'],
      ['男', '男人', '男性', '男子', '男孩', '男生', '先生', '丈夫', '父亲', '爸爸', '儿子', '兄弟', '哥哥', '弟弟'],
      ['女', '女人', '女性', '女子', '女孩', '女生', '太太', '妻子', '母亲', '妈妈', '女儿', '姐妹', '姐姐', '妹妹'],
      ['爱', '爱情', '喜欢', '恋爱', '暗恋', '相爱', '爱慕', '倾心'],
      ['恨', '仇恨', '怨恨', '憎恨', '痛恨', '嫉恨', '记恨'],
      ['钱', '金钱', '财富', '财产', '资产', '金银', '财物', '钞票'],
      ['家', '家庭', '家里', '家中', '住所', '住处', '房子', '房屋', '居所'],
      ['工作', '职业', '职务', '岗位', '上班', '就业', '事业'],
      ['医院', '诊所', '医疗', '看病', '就医', '治疗', '手术'],
      ['学校', '学院', '大学', '中学', '小学', '校园', '教室'],
      ['警察', '警方', '公安', '民警', '刑警', '探员', '侦探'],
      ['动物', '宠物', '猫', '狗', '鸟', '鱼', '兔', '蛇', '虫'],
      ['食物', '吃', '喝', '饮食', '餐', '饭', '菜', '水果', '肉'],
      ['毒', '毒药', '毒物', '中毒', '下毒', '有毒'],
      ['火', '火灾', '着火', '燃烧', '纵火', '起火', '大火'],
      ['水', '河', '湖', '海', '溺水', '淹', '游泳', '洪水'],
      ['车', '汽车', '车辆', '开车', '驾驶', '车祸', '交通'],
      ['刀', '刀子', '匕首', '利器', '凶器', '武器'],
      ['血', '流血', '出血', '血迹', '血液', '鲜血'],
      ['夜', '夜晚', '晚上', '深夜', '半夜', '黑夜', '夜间'],
      ['白天', '日间', '上午', '下午', '中午', '早上', '清晨'],
      ['梦', '做梦', '噩梦', '梦境', '梦中', '梦见'],
      ['秘密', '隐瞒', '隐藏', '藏', '瞒', '暗中', '偷偷'],
      ['欺骗', '骗', '说谎', '谎言', '撒谎', '欺诈', '蒙骗'],
      ['意外', '事故', '偶然', '巧合', '碰巧', '不小心'],
      ['故意', '蓄意', '有意', '刻意', '特意', '存心'],
      ['孤独', '寂寞', '孤单', '独自', '一个人', '独处'],
      ['恐惧', '害怕', '恐怖', '惊恐', '惧怕', '畏惧', '可怕'],
      ['快乐', '开心', '高兴', '幸福', '喜悦', '欢乐', '愉快'],
      ['悲伤', '伤心', '难过', '痛苦', '悲痛', '哀伤', '忧伤'],
      ['生病', '疾病', '患病', '病', '病症', '病情', '生病了'],
      ['时间', '时候', '时刻', '时期', '时光', '年', '月', '日', '天'],
      ['地点', '地方', '位置', '场所', '场地', '处所'],
      ['原因', '理由', '缘由', '缘故', '因素', '动机', '目的'],
    ];

    // 构建同义词查找表
    this.synonymMap = new Map();
    this._buildSynonymMap();
  }

  /**
   * 构建同义词查找映射表
   * @private
   */
  _buildSynonymMap() {
    this.synonymGroups.forEach((group, groupIndex) => {
      group.forEach((word) => {
        this.synonymMap.set(word, groupIndex);
      });
    });
  }

  /**
   * 初始化AI判断器
   * @param {Object} options
   * @param {string} options.surface - 汤面
   * @param {string} options.bottom - 汤底
   * @param {Array} [options.keywords=[]] - 预设关键词
   */
  init({ surface, bottom, keywords = [] }) {
    this.surface = surface || '';
    this.bottom = bottom || '';
    this.keywords = keywords || [];
    this.initialized = true;

    // 分析汤底
    this.bottomAnalysis = this._analyzeText(this.bottom);
    // 分析汤面
    this.surfaceAnalysis = this._analyzeText(this.surface);

    // 将预设关键词合并到汤底分析中
    if (this.keywords.length > 0) {
      this.keywords.forEach((kw) => {
        if (!this.bottomAnalysis.keywords.includes(kw)) {
          this.bottomAnalysis.keywords.push(kw);
        }
      });
    }

    // 提取汤底中的核心事实（肯定陈述和否定陈述）
    this.bottomFacts = this._extractFacts(this.bottom);

    console.log('[AIJudge] 初始化完成', {
      bottomKeywords: this.bottomAnalysis.keywords,
      factCount: this.bottomFacts.length,
    });
  }

  /**
   * 分析文本，提取关键信息
   * @param {string} text - 待分析文本
   * @returns {Object} 分析结果
   * @private
   */
  _analyzeText(text) {
    if (!text) {
      return { keywords: [], segments: [], entities: [], negations: [] };
    }

    // 分词（简单的中文分词：按标点和常见词边界切分）
    const segments = this._segment(text);

    // 提取关键词（去除停用词）
    const keywords = segments.filter((word) => {
      return word.length >= 1 && !this.stopWords.has(word);
    });

    // 提取否定表达
    const negations = this._extractNegations(text);

    // 提取实体（人物、地点、物品等关键名词）
    const entities = this._extractEntities(text);

    return {
      keywords: [...new Set(keywords)],
      segments,
      entities,
      negations,
      originalText: text,
    };
  }

  /**
   * 简单中文分词
   * @param {string} text - 待分词文本
   * @returns {Array<string>} 分词结果
   * @private
   */
  _segment(text) {
    if (!text) return [];

    // 移除标点符号，保留中文、英文、数字
    const cleaned = text.replace(/[，。！？、；：""''（）【】《》\s,.!?;:'"()\[\]{}<>\-_+=~`@#$%^&*|\\\/]/g, ' ');

    const words = [];

    // 尝试按同义词组中的长词优先匹配
    let remaining = cleaned;
    const allKnownWords = [];
    this.synonymGroups.forEach((group) => {
      group.forEach((word) => {
        if (word.length >= 2) {
          allKnownWords.push(word);
        }
      });
    });
    // 按长度降序排列，优先匹配长词
    allKnownWords.sort((a, b) => b.length - a.length);

    // 先提取已知词汇
    allKnownWords.forEach((knownWord) => {
      if (remaining.includes(knownWord)) {
        words.push(knownWord);
        remaining = remaining.split(knownWord).join(' ');
      }
    });

    // 对剩余文本进行简单切分
    const parts = remaining.split(/\s+/).filter(Boolean);
    parts.forEach((part) => {
      if (part.length <= 4) {
        // 短文本直接作为一个词
        if (part.length > 0) words.push(part);
      } else {
        // 长文本按2-3字切分
        for (let i = 0; i < part.length; i += 2) {
          const chunk = part.substring(i, Math.min(i + 2, part.length));
          if (chunk.length > 0) words.push(chunk);
        }
      }
    });

    return words;
  }

  /**
   * 提取否定表达
   * @param {string} text
   * @returns {Array<Object>} 否定表达列表
   * @private
   */
  _extractNegations(text) {
    const negations = [];
    const negWords = Array.from(this.negationWords);

    negWords.forEach((negWord) => {
      let pos = text.indexOf(negWord);
      while (pos !== -1) {
        // 获取否定词后面的内容（最多取6个字符作为被否定的对象）
        const afterNeg = text.substring(pos + negWord.length, pos + negWord.length + 6).trim();
        if (afterNeg) {
          negations.push({
            negWord: negWord,
            target: afterNeg,
            position: pos,
          });
        }
        pos = text.indexOf(negWord, pos + 1);
      }
    });

    return negations;
  }

  /**
   * 提取文本中的实体
   * @param {string} text
   * @returns {Array<string>}
   * @private
   */
  _extractEntities(text) {
    const entities = [];

    // 匹配引号中的内容（通常是重要实体）
    const quoteRegex = /["「『"']([^"」』"']+)["」』"']/g;
    let match;
    while ((match = quoteRegex.exec(text)) !== null) {
      entities.push(match[1]);
    }

    // 匹配数字相关的表达
    const numRegex = /(\d+[个只条件块瓶杯碗盘份张把支根颗粒滴次回遍天年月日时分秒岁楼层米公里])/g;
    while ((match = numRegex.exec(text)) !== null) {
      entities.push(match[1]);
    }

    return entities;
  }

  /**
   * 从汤底中提取事实陈述
   * @param {string} text - 汤底文本
   * @returns {Array<Object>} 事实列表
   * @private
   */
  _extractFacts(text) {
    if (!text) return [];

    const facts = [];

    // 按句子切分
    const sentences = text.split(/[。！？；\n]+/).filter((s) => s.trim());

    sentences.forEach((sentence) => {
      const trimmed = sentence.trim();
      if (!trimmed) return;

      // 判断是否为否定句
      const isNegative = this._containsNegation(trimmed);

      // 提取句子中的关键词
      const keywords = this._segment(trimmed).filter((w) => !this.stopWords.has(w) && w.length >= 1);

      // 获取同义词组索引
      const synonymGroupIds = new Set();
      keywords.forEach((kw) => {
        if (this.synonymMap.has(kw)) {
          synonymGroupIds.add(this.synonymMap.get(kw));
        }
      });

      facts.push({
        text: trimmed,
        isNegative,
        keywords,
        synonymGroupIds: [...synonymGroupIds],
      });
    });

    return facts;
  }

  /**
   * 检查文本是否包含否定表达
   * @param {string} text
   * @returns {boolean}
   * @private
   */
  _containsNegation(text) {
    for (const negWord of this.negationWords) {
      if (text.includes(negWord)) {
        return true;
      }
    }
    return false;
  }

  /**
   * 判断玩家提问
   * @param {string} question - 玩家的问题
   * @returns {Object} { type: 'yes'|'no'|'irrelevant', text: '是'|'不是'|'无关', confidence: number }
   */
  judge(question) {
    if (!this.initialized) {
      console.warn('[AIJudge] 未初始化，返回默认结果');
      return { type: 'irrelevant', text: '无关', confidence: 0 };
    }

    if (!question || !question.trim()) {
      return { type: 'irrelevant', text: '无关', confidence: 0 };
    }

    const trimmedQuestion = question.trim();

    // 分析问题
    const questionAnalysis = this._analyzeText(trimmedQuestion);
    const isQuestionNegative = this._containsNegation(trimmedQuestion);

    // 计算问题与汤底的关联度
    const relevanceResult = this._calculateRelevance(questionAnalysis, isQuestionNegative);

    // 根据关联度和匹配类型决定回答
    return this._determineAnswer(relevanceResult, isQuestionNegative);
  }

  /**
   * 计算问题与汤底的关联度
   * @param {Object} questionAnalysis - 问题分析结果
   * @param {boolean} isQuestionNegative - 问题是否为否定句
   * @returns {Object} 关联度计算结果
   * @private
   */
  _calculateRelevance(questionAnalysis, isQuestionNegative) {
    const qKeywords = questionAnalysis.keywords;
    const bKeywords = this.bottomAnalysis.keywords;

    // 1. 直接关键词匹配
    let directMatches = 0;
    let matchedKeywords = [];
    qKeywords.forEach((qk) => {
      if (bKeywords.some((bk) => bk.includes(qk) || qk.includes(bk))) {
        directMatches++;
        matchedKeywords.push(qk);
      }
    });

    // 2. 同义词匹配
    let synonymMatches = 0;
    let synonymMatchedWords = [];
    qKeywords.forEach((qk) => {
      const qGroupId = this.synonymMap.get(qk);
      if (qGroupId !== undefined) {
        const hasMatch = bKeywords.some((bk) => {
          const bGroupId = this.synonymMap.get(bk);
          return bGroupId !== undefined && bGroupId === qGroupId;
        });
        if (hasMatch && !matchedKeywords.includes(qk)) {
          synonymMatches++;
          synonymMatchedWords.push(qk);
        }
      }
    });

    // 3. 事实匹配（与汤底中的具体事实对比）
    let factMatchScore = 0;
    let matchedFact = null;
    let factIsNegativeMatch = false;

    this.bottomFacts.forEach((fact) => {
      let score = 0;

      // 关键词匹配
      qKeywords.forEach((qk) => {
        if (fact.keywords.some((fk) => fk.includes(qk) || qk.includes(fk))) {
          score += 2;
        }
      });

      // 同义词匹配
      qKeywords.forEach((qk) => {
        const qGroupId = this.synonymMap.get(qk);
        if (qGroupId !== undefined && fact.synonymGroupIds.includes(qGroupId)) {
          score += 1.5;
        }
      });

      if (score > factMatchScore) {
        factMatchScore = score;
        matchedFact = fact;
        factIsNegativeMatch = fact.isNegative;
      }
    });

    // 4. 与汤面的关联度（如果问题只和汤面相关而与汤底无关，可能是无关问题）
    let surfaceOnlyMatch = 0;
    qKeywords.forEach((qk) => {
      const inSurface = this.surfaceAnalysis.keywords.some((sk) => sk.includes(qk) || qk.includes(sk));
      const inBottom = bKeywords.some((bk) => bk.includes(qk) || qk.includes(bk));
      if (inSurface && !inBottom) {
        surfaceOnlyMatch++;
      }
    });

    // 计算总关联度分数
    const totalScore = (directMatches * 3) + (synonymMatches * 2) + factMatchScore;
    const maxPossibleScore = Math.max(qKeywords.length * 3, 1);
    const relevanceRatio = totalScore / maxPossibleScore;

    return {
      directMatches,
      synonymMatches,
      matchedKeywords,
      synonymMatchedWords,
      factMatchScore,
      matchedFact,
      factIsNegativeMatch,
      surfaceOnlyMatch,
      totalScore,
      relevanceRatio,
      questionKeywordCount: qKeywords.length,
    };
  }

  /**
   * 根据关联度结果决定最终回答
   * @param {Object} relevance - 关联度计算结果
   * @param {boolean} isQuestionNegative - 问题是否为否定句
   * @returns {Object} { type, text, confidence }
   * @private
   */
  _determineAnswer(relevance, isQuestionNegative) {
    const {
      directMatches,
      synonymMatches,
      factMatchScore,
      matchedFact,
      factIsNegativeMatch,
      surfaceOnlyMatch,
      totalScore,
      relevanceRatio,
      questionKeywordCount,
    } = relevance;

    // 无有效关键词的问题
    if (questionKeywordCount === 0) {
      return { type: 'irrelevant', text: '无关', confidence: 0.9 };
    }

    // 完全没有匹配
    if (totalScore === 0) {
      // 如果只和汤面相关，给出"无关"
      if (surfaceOnlyMatch > 0) {
        return { type: 'irrelevant', text: '无关', confidence: 0.7 };
      }
      return { type: 'irrelevant', text: '无关', confidence: 0.8 };
    }

    // 有匹配，判断是/不是
    const hasStrongMatch = directMatches >= 2 || (directMatches >= 1 && synonymMatches >= 1);
    const hasModerateMatch = directMatches >= 1 || synonymMatches >= 1;
    const hasFactMatch = factMatchScore >= 2;

    // 高关联度
    if (hasStrongMatch || (hasFactMatch && relevanceRatio > 0.3)) {
      // 检查否定逻辑
      if (matchedFact) {
        // 问题是否定句 + 事实是否定句 = 是（双重否定）
        // 问题是否定句 + 事实是肯定句 = 不是
        // 问题是肯定句 + 事实是否定句 = 不是
        // 问题是肯定句 + 事实是肯定句 = 是
        const negationAlignment = isQuestionNegative === factIsNegativeMatch;

        if (negationAlignment) {
          return { type: 'yes', text: '是', confidence: Math.min(0.9, 0.5 + relevanceRatio * 0.4) };
        } else {
          return { type: 'no', text: '不是', confidence: Math.min(0.85, 0.5 + relevanceRatio * 0.35) };
        }
      }

      // 没有明确的事实匹配，但关键词高度匹配
      if (isQuestionNegative) {
        return { type: 'no', text: '不是', confidence: Math.min(0.7, 0.4 + relevanceRatio * 0.3) };
      }
      return { type: 'yes', text: '是', confidence: Math.min(0.75, 0.4 + relevanceRatio * 0.35) };
    }

    // 中等关联度
    if (hasModerateMatch) {
      if (matchedFact && factMatchScore >= 1.5) {
        const negationAlignment = isQuestionNegative === factIsNegativeMatch;
        if (negationAlignment) {
          return { type: 'yes', text: '是', confidence: Math.min(0.65, 0.3 + relevanceRatio * 0.35) };
        } else {
          return { type: 'no', text: '不是', confidence: Math.min(0.6, 0.3 + relevanceRatio * 0.3) };
        }
      }

      // 只有少量匹配，倾向于给出"是"（鼓励玩家继续探索）
      if (isQuestionNegative) {
        return { type: 'no', text: '不是', confidence: 0.5 };
      }
      return { type: 'yes', text: '是', confidence: 0.5 };
    }

    // 低关联度 - 只有微弱匹配
    if (surfaceOnlyMatch > directMatches + synonymMatches) {
      // 主要和汤面相关，与汤底关系不大
      return { type: 'irrelevant', text: '无关', confidence: 0.6 };
    }

    // 默认：有一点关联但不确定
    return { type: 'irrelevant', text: '无关', confidence: 0.4 };
  }

  /**
   * 获取判断的详细解释（调试用）
   * @param {string} question - 问题
   * @returns {Object} 详细分析结果
   */
  getDetailedAnalysis(question) {
    if (!this.initialized) {
      return { error: '未初始化' };
    }

    const questionAnalysis = this._analyzeText(question);
    const isQuestionNegative = this._containsNegation(question);
    const relevance = this._calculateRelevance(questionAnalysis, isQuestionNegative);
    const answer = this._determineAnswer(relevance, isQuestionNegative);

    return {
      question,
      questionKeywords: questionAnalysis.keywords,
      isQuestionNegative,
      bottomKeywords: this.bottomAnalysis.keywords,
      relevance,
      answer,
    };
  }

  /**
   * 手动添加关键词（增强判断准确性）
   * @param {Array<string>} keywords - 关键词列表
   */
  addKeywords(keywords) {
    if (!Array.isArray(keywords)) return;

    keywords.forEach((kw) => {
      if (kw && !this.bottomAnalysis.keywords.includes(kw)) {
        this.bottomAnalysis.keywords.push(kw);
      }
    });
  }

  /**
   * 添加自定义同义词组
   * @param {Array<string>} group - 同义词组
   */
  addSynonymGroup(group) {
    if (!Array.isArray(group) || group.length < 2) return;

    const groupIndex = this.synonymGroups.length;
    this.synonymGroups.push(group);

    group.forEach((word) => {
      this.synonymMap.set(word, groupIndex);
    });
  }

  /**
   * 重置判断器
   */
  reset() {
    this.surface = '';
    this.bottom = '';
    this.keywords = [];
    this.bottomAnalysis = null;
    this.surfaceAnalysis = null;
    this.bottomFacts = [];
    this.initialized = false;
  }

  /**
   * 获取当前状态信息
   * @returns {Object}
   */
  getStatus() {
    return {
      initialized: this.initialized,
      bottomKeywordCount: this.bottomAnalysis ? this.bottomAnalysis.keywords.length : 0,
      surfaceKeywordCount: this.surfaceAnalysis ? this.surfaceAnalysis.keywords.length : 0,
      factCount: this.bottomFacts ? this.bottomFacts.length : 0,
      synonymGroupCount: this.synonymGroups.length,
    };
  }
}

// 导出到全局
window.AIJudge = AIJudge;
