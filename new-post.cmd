@echo off
setlocal
for /f "tokens=2 delims=:" %%a in ('chcp') do set "_OLDCP=%%a"
set "_OLDCP=%_OLDCP: =%"
chcp 65001 >nul

where node >nul 2>nul
if errorlevel 1 goto :no_node

node "%~dp0scripts\new-post.mjs" %*
set "_RC=%ERRORLEVEL%"
goto :cleanup

:no_node
echo [错误] 未找到 node 命令，请先安装 Node.js 并加入 PATH。
set "_RC=1"
goto :cleanup

:cleanup
if defined _OLDCP chcp %_OLDCP% >nul
endlocal & exit /b %_RC%
