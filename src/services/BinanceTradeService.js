const https = require('https');
const crypto = require('crypto');
const querystring = require('querystring');

/**
 * 币安交易服务类
 * 提供币安API的签名、下单、查询等功能
 */
class BinanceTradeService {
  /**
   * @param {Object} config - 配置对象
   * @param {string} config.apiKey - 币安API Key
   * @param {string} config.secretKey - 币安Secret Key
   * @param {Object} config.logger - Logger实例
   * @param {boolean} config.testnet - 是否使用测试网（默认false）
   */
  constructor(config) {
    this.apiKey = config.apiKey;
    this.secretKey = config.secretKey;
    this.logger = config.logger;
    this.testnet = config.testnet || false;
    this.baseUrl = this.testnet 
      ? 'https://testnet.binance.vision' 
      : 'https://api.binance.com';
    
    if (!this.apiKey || !this.secretKey) {
      throw new Error('API Key和Secret Key不能为空');
    }
  }

  /**
   * 生成签名
   * @param {Object} params - 请求参数
   * @returns {string} 签名字符串
   */
  generateSignature(params) {
    const queryString = querystring.stringify(params);
    return crypto
      .createHmac('sha256', this.secretKey)
      .update(queryString)
      .digest('hex');
  }

  /**
   * 发送签名请求
   * @param {string} endpoint - API端点
   * @param {string} method - HTTP方法（GET/POST/DELETE）
   * @param {Object} params - 请求参数
   * @returns {Promise<Object>} API响应
   */
  signedRequest(endpoint, method = 'GET', params = {}) {
    return new Promise((resolve, reject) => {
      // 添加时间戳
      params.timestamp = Date.now();
      
      // 生成签名
      const signature = this.generateSignature(params);
      params.signature = signature;
      
      const queryString = querystring.stringify(params);
      const url = `${this.baseUrl}${endpoint}?${queryString}`;
      
      const options = {
        method: method,
        headers: {
          'X-MBX-APIKEY': this.apiKey,
          'Content-Type': 'application/json'
        }
      };
      
      const req = https.request(url, options, (res) => {
        let data = '';
        
        res.on('data', (chunk) => {
          data += chunk;
        });
        
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            
            if (res.statusCode !== 200) {
              reject(new Error(`API错误: ${result.msg || JSON.stringify(result)}`));
              return;
            }
            
            resolve(result);
          } catch (error) {
            reject(new Error(`解析响应失败: ${error.message}`));
          }
        });
      });
      
      req.on('error', (error) => {
        reject(new Error(`请求失败: ${error.message}`));
      });
      
      req.end();
    });
  }

  /**
   * 获取账户信息
   * @returns {Promise<Object>} 账户信息
   */
  async getAccountInfo() {
    try {
      const result = await this.signedRequest('/api/v3/account');
      return result;
    } catch (error) {
      this.logger.error(`获取账户信息失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 获取账户余额
   * @param {string} asset - 资产符号（如USDT, USDC等）
   * @returns {Promise<number>} 可用余额
   */
  async getBalance(asset) {
    try {
      const account = await this.getAccountInfo();
      const balance = account.balances.find(b => b.asset === asset);
      return balance ? parseFloat(balance.free) : 0;
    } catch (error) {
      this.logger.error(`获取${asset}余额失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 下单（市价单）
   * @param {Object} orderParams - 订单参数
   * @param {string} orderParams.symbol - 交易对符号
   * @param {string} orderParams.side - 买卖方向（BUY/SELL）
   * @param {string} orderParams.type - 订单类型（MARKET）
   * @param {string} orderParams.quantity - 数量（买入时）或quoteOrderQty（买入时用金额）
   * @param {string} orderParams.quoteOrderQty - 买入金额（可选，用于买入）
   * @returns {Promise<Object>} 订单结果
   */
  async placeMarketOrder(orderParams) {
    const { symbol, side, quantity, quoteOrderQty } = orderParams;
    
    if (!symbol || !side) {
      throw new Error('交易对和买卖方向不能为空');
    }
    
    const params = {
      symbol: symbol.toUpperCase(),
      side: side.toUpperCase(),
      type: 'MARKET'
    };
    
    // 买入时使用quoteOrderQty（金额），卖出时使用quantity（数量）
    if (side.toUpperCase() === 'BUY') {
      if (quoteOrderQty) {
        params.quoteOrderQty = quoteOrderQty;
      } else if (quantity) {
        params.quantity = quantity;
      } else {
        throw new Error('买入订单需要提供quantity或quoteOrderQty');
      }
    } else {
      if (!quantity) {
        throw new Error('卖出订单需要提供quantity');
      }
      params.quantity = quantity;
    }
    
    try {
      this.logger.info(`下单: ${symbol} ${side} ${quantity || quoteOrderQty}`);
      const result = await this.signedRequest('/api/v3/order', 'POST', params);
      this.logger.info(`订单成功: ${JSON.stringify(result)}`);
      return result;
    } catch (error) {
      this.logger.error(`下单失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 买入（市价单）
   * @param {string} symbol - 交易对符号
   * @param {number} amount - 买入金额（USDT）
   * @returns {Promise<Object>} 订单结果
   */
  async buy(symbol, amount) {
    return this.placeMarketOrder({
      symbol,
      side: 'BUY',
      quoteOrderQty: amount.toString()
    });
  }

  /**
   * 卖出（市价单）
   * @param {string} symbol - 交易对符号
   * @param {number} quantity - 卖出数量
   * @returns {Promise<Object>} 订单结果
   */
  async sell(symbol, quantity) {
    return this.placeMarketOrder({
      symbol,
      side: 'SELL',
      quantity: quantity.toString()
    });
  }

  /**
   * 查询订单状态
   * @param {string} symbol - 交易对符号
   * @param {number} orderId - 订单ID
   * @returns {Promise<Object>} 订单信息
   */
  async getOrder(symbol, orderId) {
    try {
      const result = await this.signedRequest('/api/v3/order', 'GET', {
        symbol: symbol.toUpperCase(),
        orderId: orderId
      });
      return result;
    } catch (error) {
      this.logger.error(`查询订单失败: ${error.message}`);
      throw error;
    }
  }

  /**
   * 获取交易对信息
   * @param {string} symbol - 交易对符号
   * @returns {Promise<Object>} 交易对信息
   */
  async getSymbolInfo(symbol) {
    return new Promise((resolve, reject) => {
      const url = `${this.baseUrl}/api/v3/exchangeInfo?symbol=${symbol.toUpperCase()}`;
      
      https.get(url, (res) => {
        let data = '';
        
        res.on('data', (chunk) => {
          data += chunk;
        });
        
        res.on('end', () => {
          try {
            const result = JSON.parse(data);
            const symbolInfo = result.symbols.find(s => s.symbol === symbol.toUpperCase());
            resolve(symbolInfo);
          } catch (error) {
            reject(new Error(`解析交易对信息失败: ${error.message}`));
          }
        });
      }).on('error', (error) => {
        reject(new Error(`获取交易对信息失败: ${error.message}`));
      });
    });
  }

  /**
   * 获取最小交易数量
   * @param {string} symbol - 交易对符号
   * @returns {Promise<Object>} 最小交易数量信息
   */
  async getMinTradeInfo(symbol) {
    try {
      const symbolInfo = await this.getSymbolInfo(symbol);
      if (!symbolInfo) {
        throw new Error(`未找到交易对信息: ${symbol}`);
      }
      
      const lotSizeFilter = symbolInfo.filters.find(f => f.filterType === 'LOT_SIZE');
      const minNotionalFilter = symbolInfo.filters.find(f => f.filterType === 'MIN_NOTIONAL');
      
      return {
        minQty: parseFloat(lotSizeFilter?.minQty || 0),
        stepSize: parseFloat(lotSizeFilter?.stepSize || 0),
        minNotional: parseFloat(minNotionalFilter?.minNotional || 0)
      };
    } catch (error) {
      this.logger.error(`获取最小交易数量失败: ${error.message}`);
      throw error;
    }
  }
}

module.exports = BinanceTradeService;

