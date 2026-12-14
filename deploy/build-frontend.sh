#!/bin/bash
set -Eeuo pipefail

echo "Build static content"

mkdir -p ./cloudbeaver/web

cd ../../cloudbeaver/webapp

pnpm install --frozen-lockfile
pnpm clear

cd common-react
pnpm clear

cd ../common-typescript
pnpm clear

cd ../packages/product-default
pnpm run bundle

if [[ "$?" -ne 0 ]] ; then
  echo 'Application build failed'; exit $rc
fi

cd ../../
pnpm test

if [[ "$?" -ne 0 ]] ; then
  echo 'Frontend tests failed'; exit $rc
fi

cd ../deploy

echo "Copy static content"

cp -rp ../webapp/packages/product-default/lib/* cloudbeaver/web

echo "Cloudbeaver is ready. Run run-cloudbeaver-server.sh in cloudbeaver folder to start the server."
