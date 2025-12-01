/**
 * PM2 配置文件
 * 用于管理币安稳定币监控系统的进程
 */
module.exports = {
  apps: [{
    name: 'binance-monitor',
    script: './src/index.js',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '500M',
    env: {
      NODE_ENV: 'production'
    },
    // 日志配置
    error_file: './logs/pm2-error.log',
    out_file: './logs/pm2-out.log',
    log_file: './logs/pm2-combined.log',
    time: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    merge_logs: true,
    // 日志保留
    log_type: 'json',
    // 进程管理
    min_uptime: '10s',
    max_restarts: 10,
    restart_delay: 4000,
    // 优雅关闭
    kill_timeout: 5000,
    wait_ready: false,
    listen_timeout: 10000
  }]
};

