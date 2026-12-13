module.exports = {
  apps: [
    {
      name: 'erasmusa-api',
      cwd: 'C:\\erasmusa\\api\\apps\\api',
      script: 'dist\\main.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: '4000',
        TRUST_PROXY: 'true',
      },
    },
  ],
};
