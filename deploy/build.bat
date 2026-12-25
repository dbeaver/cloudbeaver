@echo off

rem command line arguments

echo Clone and build Cloudbeaver

IF EXIST drivers rmdir /S /Q drivers
IF EXIST cloudbeaver rmdir /S /Q cloudbeaver
mkdir cloudbeaver
mkdir cloudbeaver\server
mkdir cloudbeaver\conf
mkdir cloudbeaver\workspace
mkdir cloudbeaver\web

echo Pull cloudbeaver platform

cd ..\..

echo Pull dbeaver platform

IF NOT EXIST dbeaver git clone https://github.com/dbeaver/dbeaver.git
IF NOT EXIST dbeaver-common git clone https://github.com/dbeaver/dbeaver-common.git
IF NOT EXIST datadam-api git clone https://github.com/dbeaver/datadam-api.git
SET MVNW=%CD%\dbeaver-common\mvnw.cmd

cd cloudbeaver\deploy

echo Build cloudbeaver server

cd ..\server\product\aggregate
call "%MVNW%" clean verify -Dheadless-platform

cd ..\..\..\deploy

echo Copy server packages

xcopy /E /Q ..\server\product\web-server\target\products\io.cloudbeaver.product\all\all\all\* cloudbeaver\server >NUL
xcopy /H /Y ..\server\product\web-server\target\products\io.cloudbeaver.product\all\all\all\.eclipseproduct cloudbeaver\server\ >NUL || exit /b 1
copy scripts\* cloudbeaver >NUL
mkdir cloudbeaver\samples


copy ..\config\core\* cloudbeaver\conf >NUL
copy ..\config\DefaultConfiguration\GlobalConfiguration\.dbeaver\data-sources.json cloudbeaver\conf\initial-data-sources.conf >NUL

move drivers cloudbeaver >NUL

echo Generate cloudbeaver.conf file
call "%MVNW%" -f ..\apps\config-generator compile exec:java -Dconfig.output="cloudbeaver\conf\cloudbeaver.conf" || goto :error

echo "Build static content"

mkdir .\cloudbeaver\web

cd ..\webapp

call pnpm install --frozen-lockfile
if %ERRORLEVEL% neq 0 exit /b %ERRORLEVEL%
cd .\packages\product-default
call pnpm run bundle

if %ERRORLEVEL% neq 0 (
    echo 'Application build failed'
    exit /b %ERRORLEVEL%
)

cd ..\..\
call pnpm test

if %ERRORLEVEL% neq 0 (
    echo 'Frontend tests failed'
    exit /b %ERRORLEVEL%
)

cd ..\deploy

echo "Copy static content"

xcopy /E /Q ..\webapp\packages\product-default\lib cloudbeaver\web >NUL

echo "Cloudbeaver is ready. Run run-cloudbeaver-server.bat in cloudbeaver folder to start the server."

pause
