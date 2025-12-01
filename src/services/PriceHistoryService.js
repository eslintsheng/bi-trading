/**
 * 价格历史服务类
 * 按小时记录价格历史，用于分析价格趋势
 */
class PriceHistoryService {
  /**
   * @param {Object} config - 配置对象
   * @param {Object} config.logger - Logger实例
   */
  constructor(config) {
    this.logger = config.logger;
    // symbol -> hourKey -> { price, timestamp }
    this.hourlyHistory = new Map();
  }

  /**
   * 获取当前小时的时间戳（整点）
   * @returns {number} 当前小时的开始时间戳（毫秒）
   */
  getCurrentHourTimestamp() {
    const now = new Date();
    now.setMinutes(0, 0, 0);
    return now.getTime();
  }

  /**
   * 获取小时键（用于存储和检索）
   * @param {number} timestamp - 时间戳
   * @returns {string} 小时键（格式：YYYY-MM-DD-HH）
   */
  getHourKey(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    return `${year}-${month}-${day}-${hour}`;
  }

  /**
   * 记录价格（按小时）
   * @param {string} symbol - 交易对符号
   * @param {number} price - 价格
   * @param {number} timestamp - 时间戳（可选，默认当前时间）
   */
  recordPrice(symbol, price, timestamp = Date.now()) {
    if (!this.hourlyHistory.has(symbol)) {
      this.hourlyHistory.set(symbol, new Map());
    }
    
    const hourKey = this.getHourKey(timestamp);
    const symbolHistory = this.hourlyHistory.get(symbol);
    
    // 每个小时只记录一次价格（使用该小时的平均价格或最新价格）
    if (!symbolHistory.has(hourKey)) {
      symbolHistory.set(hourKey, {
        price: price,
        timestamp: timestamp,
        hourKey: hourKey
      });
    } else {
      // 如果该小时已有记录，更新为最新价格
      const existing = symbolHistory.get(hourKey);
      existing.price = price;
      existing.timestamp = timestamp;
    }
    
    // 清理超过24小时的历史记录（可选，节省内存）
    this.cleanOldHistory(symbol, 24);
  }

  /**
   * 清理旧的历史记录
   * @param {string} symbol - 交易对符号
   * @param {number} keepHours - 保留多少小时的历史（默认24小时）
   */
  cleanOldHistory(symbol, keepHours = 24) {
    const symbolHistory = this.hourlyHistory.get(symbol);
    if (!symbolHistory) return;
    
    const cutoffTime = Date.now() - (keepHours * 60 * 60 * 1000);
    const cutoffHourKey = this.getHourKey(cutoffTime);
    
    for (const [hourKey, data] of symbolHistory.entries()) {
      if (hourKey < cutoffHourKey) {
        symbolHistory.delete(hourKey);
      }
    }
  }

  /**
   * 获取最近N小时的价格历史
   * @param {string} symbol - 交易对符号
   * @param {number} hours - 小时数
   * @returns {Array} 价格历史数组，按时间从旧到新排序
   */
  getRecentHours(symbol, hours) {
    const symbolHistory = this.hourlyHistory.get(symbol);
    if (!symbolHistory || symbolHistory.size === 0) {
      return [];
    }
    
    // 获取所有小时记录，按时间排序
    const allHours = Array.from(symbolHistory.values())
      .sort((a, b) => a.timestamp - b.timestamp);
    
    // 返回最近N小时
    return allHours.slice(-hours);
  }

  /**
   * 检查是否连续N小时上涨
   * @param {string} symbol - 交易对符号
   * @param {number} hours - 需要连续上涨的小时数
   * @returns {boolean} 是否连续上涨
   */
  isConsecutiveUpHours(symbol, hours) {
    const recentHours = this.getRecentHours(symbol, hours);
    
    if (recentHours.length < hours) {
      return false; // 历史数据不足
    }
    
    // 检查是否连续上涨
    for (let i = 1; i < recentHours.length; i++) {
      if (recentHours[i].price <= recentHours[i - 1].price) {
        return false; // 有下跌或持平，不是连续上涨
      }
    }
    
    return true;
  }

  /**
   * 检查是否连续N小时下跌
   * @param {string} symbol - 交易对符号
   * @param {number} hours - 需要连续下跌的小时数
   * @returns {boolean} 是否连续下跌
   */
  isConsecutiveDownHours(symbol, hours) {
    const recentHours = this.getRecentHours(symbol, hours);
    
    if (recentHours.length < hours) {
      return false; // 历史数据不足
    }
    
    // 检查是否连续下跌
    for (let i = 1; i < recentHours.length; i++) {
      if (recentHours[i].price >= recentHours[i - 1].price) {
        return false; // 有上涨或持平，不是连续下跌
      }
    }
    
    return true;
  }

  /**
   * 检查是否有连续下跌后连续上涨的模式
   * 下跌的小时数是未知的，只要在连续下跌后出现连续上涨即可
   * @param {string} symbol - 交易对符号
   * @param {number} upHours - 需要连续上涨的小时数（默认3）
   * @param {number} maxLookbackHours - 最多向前查找多少小时（默认24小时）
   * @param {number} minDownPercent - 最小下跌幅度百分比（默认10%）
   * @returns {Object|null} 如果符合模式，返回模式信息；否则返回null
   */
  hasDownThenUpPattern(symbol, upHours = 3, maxLookbackHours = 24, minDownPercent = 10) {
    // 获取足够多的历史数据
    const recentHours = this.getRecentHours(symbol, maxLookbackHours);
    
    if (recentHours.length < upHours + 1) {
      return null; // 历史数据不足（至少需要upHours+1小时，因为需要至少1小时下跌+upHours上涨）
    }
    
    // 从最新往前查找，找到连续upHours小时上涨的时期
    // 从倒数第upHours小时开始检查（确保有足够的数据）
    for (let upStartIdx = recentHours.length - upHours; upStartIdx >= 1; upStartIdx--) {
      // 检查从upStartIdx开始的连续upHours小时是否上涨
      let isConsecutiveUp = true;
      for (let i = 1; i < upHours; i++) {
        const currentIdx = upStartIdx + i;
        const prevIdx = upStartIdx + i - 1;
        if (recentHours[currentIdx].price <= recentHours[prevIdx].price) {
          isConsecutiveUp = false;
          break;
        }
      }
      
      if (!isConsecutiveUp) {
        continue; // 这upHours小时不是连续上涨，继续往前查找
      }
      
      // 找到了连续upHours小时上涨，检查之前是否有连续下跌
      // 从upStartIdx-1往前查找连续下跌的时期
      let downStartIdx = upStartIdx - 1;
      
      // 往前查找连续下跌（至少1小时）
      for (let i = upStartIdx - 1; i > 0; i--) {
        // 检查i-1到i是否下跌
        if (recentHours[i].price < recentHours[i - 1].price) {
          // 继续下跌，扩展下跌区间
          downStartIdx = i - 1;
        } else {
          // 不再下跌，停止查找
          break;
        }
      }
      
      // 计算下跌的小时数
      const downHours = upStartIdx - downStartIdx;
      
      // 检查是否有至少1小时的连续下跌
      if (downHours >= 1) {
        // 验证下跌区间确实是连续下跌
        let isConsecutiveDown = true;
        for (let i = downStartIdx + 1; i < upStartIdx; i++) {
          if (recentHours[i].price >= recentHours[i - 1].price) {
            isConsecutiveDown = false;
            break;
          }
        }
        
        if (isConsecutiveDown) {
          // 计算下跌幅度
          const downChangePercent = ((recentHours[upStartIdx - 1].price - recentHours[downStartIdx].price) / recentHours[downStartIdx].price) * 100;
          
          // 检查下跌幅度是否超过最小要求（注意：下跌是负数，所以用绝对值比较）
          if (Math.abs(downChangePercent) < minDownPercent) {
            // 下跌幅度不足，继续查找
            continue;
          }
          
          // 找到了"连续下跌后连续上涨"的模式，且下跌幅度满足要求
          const upEndIdx = upStartIdx + upHours - 1;
          return {
            hasPattern: true,
            downHours: downHours,
            upHours: upHours,
            downStartPrice: recentHours[downStartIdx].price,
            downEndPrice: recentHours[upStartIdx - 1].price,
            upStartPrice: recentHours[upStartIdx].price,
            upEndPrice: recentHours[upEndIdx].price,
            downChangePercent: downChangePercent,
            upChangePercent: ((recentHours[upEndIdx].price - recentHours[upStartIdx].price) / recentHours[upStartIdx].price) * 100,
            minDownPercent: minDownPercent
          };
        }
      }
    }
    
    return null; // 没有找到符合条件的模式
  }

  /**
   * 获取价格趋势信息
   * @param {string} symbol - 交易对符号
   * @param {number} hours - 查看多少小时
   * @returns {Object} 趋势信息
   */
  getTrendInfo(symbol, hours) {
    const recentHours = this.getRecentHours(symbol, hours);
    
    if (recentHours.length < 2) {
      return {
        hasEnoughData: false,
        trend: 'unknown',
        changePercent: 0
      };
    }
    
    const firstPrice = recentHours[0].price;
    const lastPrice = recentHours[recentHours.length - 1].price;
    const changePercent = ((lastPrice - firstPrice) / firstPrice) * 100;
    
    let trend = 'unknown';
    if (changePercent > 0.01) {
      trend = 'up';
    } else if (changePercent < -0.01) {
      trend = 'down';
    } else {
      trend = 'flat';
    }
    
    return {
      hasEnoughData: true,
      trend: trend,
      changePercent: changePercent,
      firstPrice: firstPrice,
      lastPrice: lastPrice,
      hours: recentHours.length
    };
  }
}

module.exports = PriceHistoryService;

