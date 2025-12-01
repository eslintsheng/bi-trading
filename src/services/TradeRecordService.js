const fs = require('fs');
const path = require('path');

/**
 * 交易记录服务类
 * 记录所有交易操作到文件
 */
class TradeRecordService {
  /**
   * @param {Object} config - 配置对象
   * @param {string} config.logDir - 日志目录
   * @param {Object} config.logger - Logger实例
   */
  constructor(config) {
    this.logDir = config.logDir || './logs';
    this.logger = config.logger;
    this.ensureLogDir();
  }

  /**
   * 确保日志目录存在
   */
  ensureLogDir() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  /**
   * 获取交易记录文件路径
   * @returns {string} 文件路径
   */
  getTradeRecordFile() {
    const date = new Date().toISOString().split('T')[0];
    return path.join(this.logDir, `trades-${date}.json`);
  }

  /**
   * 读取交易记录
   * @returns {Array} 交易记录数组
   */
  readRecords() {
    try {
      const filePath = this.getTradeRecordFile();
      if (!fs.existsSync(filePath)) {
        return [];
      }
      
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    } catch (error) {
      this.logger.error(`读取交易记录失败: ${error.message}`);
      return [];
    }
  }

  /**
   * 保存交易记录
   * @param {Object} tradeRecord - 交易记录
   */
  saveRecord(tradeRecord) {
    try {
      const records = this.readRecords();
      const record = {
        ...tradeRecord,
        timestamp: new Date().toISOString(),
        id: Date.now().toString()
      };
      
      records.push(record);
      
      const filePath = this.getTradeRecordFile();
      fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf8');
      
      this.logger.info(`交易记录已保存: ${record.symbol} ${record.side}`);
    } catch (error) {
      this.logger.error(`保存交易记录失败: ${error.message}`);
    }
  }

  /**
   * 获取今日交易统计
   * @returns {Object} 交易统计信息
   */
  getTodayStats() {
    const records = this.readRecords();
    const today = new Date().toISOString().split('T')[0];
    const todayRecords = records.filter(r => r.timestamp?.startsWith(today));
    
    const stats = {
      totalTrades: todayRecords.length,
      buyCount: 0,
      sellCount: 0,
      totalProfit: 0,
      totalRevenue: 0,
      totalCost: 0
    };
    
    todayRecords.forEach(record => {
      if (record.side === 'BUY') {
        stats.buyCount++;
        stats.totalCost += record.amount || 0;
      } else if (record.side === 'SELL') {
        stats.sellCount++;
        stats.totalRevenue += record.revenue || 0;
        stats.totalProfit += record.profit || 0;
      }
    });
    
    return stats;
  }
}

module.exports = TradeRecordService;

