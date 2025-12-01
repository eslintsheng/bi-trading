const WebSocket = require('ws');

/**
 * WebSocket服务类
 * 管理币安WebSocket连接和消息处理
 */
class WebSocketService {
  /**
   * @param {string} symbol - 交易对符号
   * @param {Object} config - 配置对象
   * @param {Object} config.logger - Logger实例
   * @param {Function} config.onMessage - 消息处理回调函数
   * @param {Function} config.onError - 错误处理回调函数
   * @param {Function} config.onClose - 关闭处理回调函数
   * @param {Function} config.onOpen - 连接成功回调函数
   */
  constructor(symbol, config) {
    this.symbol = symbol;
    this.logger = config.logger;
    this.onMessage = config.onMessage;
    this.onError = config.onError;
    this.onClose = config.onClose;
    this.onOpen = config.onOpen;
    this.ws = null;
    this.reconnectDelay = config.reconnectDelay || 5000;
    this.isReconnecting = false;
  }

  /**
   * 启动WebSocket连接
   */
  connect() {
    const stream = `${this.symbol.toLowerCase()}@ticker`;
    const wsUrl = `wss://stream.binance.com:9443/ws/${stream}`;
    
    this.logger.info(`正在连接 ${this.symbol} 的WebSocket...`);
    
    this.ws = new WebSocket(wsUrl);
    
    this.ws.on('open', () => {
      this.logger.info(`${this.symbol} WebSocket连接成功`);
      this.isReconnecting = false;
      if (this.onOpen) {
        this.onOpen(this.symbol);
      }
    });
    
    this.ws.on('message', (data) => {
      try {
        const ticker = JSON.parse(data.toString());
        if (this.onMessage) {
          this.onMessage(this.symbol, ticker);
        }
      } catch (error) {
        this.logger.error(`解析 ${this.symbol} 数据失败: ${error.message}`);
        if (this.onError) {
          this.onError(this.symbol, error);
        }
      }
    });
    
    this.ws.on('error', (error) => {
      this.logger.error(`${this.symbol} WebSocket错误: ${error.message}`);
      if (this.onError) {
        this.onError(this.symbol, error);
      }
    });
    
    this.ws.on('close', () => {
      this.logger.warn(`${this.symbol} WebSocket连接关闭`);
      if (this.onClose) {
        this.onClose(this.symbol);
      }
    });
  }

  /**
   * 重新连接WebSocket
   */
  reconnect() {
    if (this.isReconnecting) {
      return;
    }
    
    this.isReconnecting = true;
    this.logger.warn(`${this.symbol} WebSocket将在 ${this.reconnectDelay / 1000} 秒后重连...`);
    
    setTimeout(() => {
      this.connect();
    }, this.reconnectDelay);
  }

  /**
   * 关闭WebSocket连接
   */
  close() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * 检查连接状态
   * @returns {boolean} 是否已连接
   */
  isConnected() {
    return this.ws && this.ws.readyState === WebSocket.OPEN;
  }
}

module.exports = WebSocketService;

