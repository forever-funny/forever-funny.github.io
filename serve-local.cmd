@echo off
setlocal
for /f "tokens=2 delims=:" %%a in ('chcp') do set "_OLDCP=%%a"
set "_OLDCP=%_OLDCP: =%"
chcp 65001 >nul

cd /d "%~dp0"

where hugo >nul 2>nul
if errorlevel 1 goto :no_hugo

REM Local preview using hugo.local.toml mirror config.
REM Extra arguments are forwarded, e.g.: serve-local.cmd --port 14141
hugo server -D --config hugo.toml,hugo.local.toml %*
set "_RC=%ERRORLEVEL%"
if not "%_RC%"=="0" goto :show_port_hint
goto :cleanup

:no_hugo
echo [错误] 未找到 hugo 命令，请先安装 Hugo Extended 并加入 PATH。
set "_RC=1"
goto :cleanup

:show_port_hint
echo.
echo [提示] 如果默认 1313 端口被系统占用或无权限绑定，可指定其他端口运行：
echo        serve-local.cmd --port 14141
goto :cleanup

:cleanup
if defined _OLDCP chcp %_OLDCP% >nul
endlocal & exit /b %_RC%
