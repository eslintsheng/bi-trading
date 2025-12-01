const https = require('https');

/**
 * 币安API服务类
 * 提供与币安交易所API交互的功能
 */
class BinanceAPI {
  /**
   * @param {Object} logger - Logger实例
   */
  constructor(logger) {
    this.logger = logger;
    // 测试网 https://testnet.binance.vision
    // 正式网 https://api.binance.com
    this.baseUrl = 'https://testnet.binance.vision';
  }

  /**
   * 获取当前价格（通过REST API）
   * @param {string} symbol - 交易对符号，如 'USDCUSDT'
   * @returns {Promise<number>} 当前价格
   * @throws {Error} 当获取价格失败时抛出错误
   */
  getCurrentPrice(symbol) {
    return new Promise((resolve, reject) => {
      const url = `${this.baseUrl}/api/v3/ticker/price?symbol=${symbol}`;
      
      https.get(url, (res) => {
        let data = '';
        
        res.on('data', (chunk) => {
          data += chunk;
        });
        
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            if (result.price) {
              resolve(parseFloat(result.price));
            } else {
              reject(new Error('未获取到价格数据'));
            }
          } catch (error) {
            reject(new Error(`解析价格数据失败: ${error.message}`));
          }
        });
      }).on('error', (error) => {
        reject(new Error(`网络请求失败: ${error.message}`));
      });
    });
  }

  /**
   * 批量获取多个交易对的当前价格
   * @param {string[]} symbols - 交易对符号数组
   * @returns {Promise<Map<string, number>>} 交易对和价格的映射
   */
  async getMultiplePrices(symbols) {
    const priceMap = new Map();
    
    for (const symbol of symbols) {
      try {
        const price = await this.getCurrentPrice(symbol);
        priceMap.set(symbol, price);
      } catch (error) {
        this.logger.error(`获取 ${symbol} 价格失败: ${error.message}`);
      }
    }
    
    return priceMap;
  }
}

module.exports = BinanceAPI;

