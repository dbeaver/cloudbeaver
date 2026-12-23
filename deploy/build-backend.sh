#!/bin/bash
set -Eeo pipefail
set +u

echo "Clone and build Cloudbeaver"

rm -rf ./drivers
rm -rf ./cloudbeaver
mkdir ./cloudbeaver
mkdir ./cloudbeaver/server
mkdir ./cloudbeaver/conf
mkdir ./cloudbeaver/workspace

echo "Pull cloudbeaver platform"

cd ../..

echo "Pull dbeaver platform"
[ ! -d dbeaver ] && git clone --depth 1 https://github.com/dbeaver/dbeaver.git
[ ! -d dbeaver-common ] && git clone --depth 1 https://github.com/dbeaver/dbeaver-common.git
[ ! -d datadam-api ] && git clone --depth 1 https://github.com/dbeaver/datadam-api.git
MVNW="$PWD/dbeaver-common/mvnw"


cd cloudbeaver/deploy

echo "Build CloudBeaver server"

cd ../server/product/aggregate
if "$MVNW" clean verify $MAVEN_COMMON_OPTS -Dheadless-platform; then
  :
else
  rc=$?
  echo 'Could not perform package'
  exit "$rc"
fi
cd ../../../deploy

echo "Generate cloudbeaver.conf file"
"$MVNW" -f ../apps/config-generator compile exec:java -Dconfig.output="cloudbeaver/conf/cloudbeaver.conf"

echo "Copy server packages"

cp -rp ../server/product/web-server/target/products/io.cloudbeaver.product/all/all/all/* ./cloudbeaver/server
cp -p ../../dbeaver/tools/jdbc-guard/target/jdbc-guard.jar ./cloudbeaver/server/
cp -p ./scripts/* ./cloudbeaver
mkdir cloudbeaver/samples

cp -rp  ../config/core/* cloudbeaver/conf
cp -rp ../config/GlobalConfiguration/.dbeaver/data-sources.json cloudbeaver/conf/initial-data-sources.conf
mv drivers cloudbeaver

echo "End of backend build"
