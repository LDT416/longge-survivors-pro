@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动《卖报纸的小饿龙：无尽清算猎人 Pro》本地服务器...
start "" http://127.0.0.1:4180/
node serve.mjs
