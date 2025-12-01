const fs = require('fs');
const path = require('path');

/**
 * 日志工具类
 * 提供日志记录功能，支持按日期分割日志文件
 */
class Logger {
  /**
   * @param {string} logDir - 日志文件存储目录
   */
  constructor(logDir = './logs') {
    this.logDir = logDir;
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
   * 格式化时间戳
   * @returns {string} 格式化的时间字符串
   */
  getTimestamp() {
    const now = new Date();
    return now.toISOString().replace('T', ' ').substring(0, 19);
  }

  /**
   * 写入日志文件
   * @param {string} level - 日志级别
   * @param {string} message - 日志消息
   */
  writeToFile(level, message) {
    const date = new Date().toISOString().split('T')[0];
    const logFile = path.join(this.logDir, `monitor-${date}.log`);
    const logEntry = `[${this.getTimestamp()}] [${level}] ${message}\n`;
    
    fs.appendFileSync(logFile, logEntry, 'utf8');
  }

  /**
   * 记录信息日志
   * @param {string} message - 日志消息
   */
  info(message) {
    const logMessage = `[INFO] ${message}`;
    console.log(logMessage);
    this.writeToFile('INFO', message);
  }

  /**
   * 记录错误日志
   * @param {string} message - 日志消息
   */
  error(message) {
    const logMessage = `[ERROR] ${message}`;
    console.error(logMessage);
    this.writeToFile('ERROR', message);
  }

  /**
   * 记录警告日志
   * @param {string} message - 日志消息
   */
  warn(message) {
    const logMessage = `[WARN] ${message}`;
    console.warn(logMessage);
    this.writeToFile('WARN', message);
  }

  /**
   * 记录报警日志
   * @param {string} message - 报警消息
   */
  alert(message) {
    const logMessage = `[ALERT] ${message}`;
    console.log(logMessage);
    this.writeToFile('ALERT', message);
  }
}

module.exports = Logger;

